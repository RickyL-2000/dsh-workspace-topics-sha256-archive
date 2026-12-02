import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'

const [launchUrlFile, action = 'initial'] = process.argv.slice(2)
if (!launchUrlFile || !['initial', 'enable', 'verify-initial', 'incremental', 'late-attach', 'cadence', 'state'].includes(action)) {
  throw new Error('Usage: node seed.mjs <isolated DSH launch URL file> [initial|enable|verify-initial|incremental|late-attach|cadence|state]')
}
const boot = new URL((await readFile(launchUrlFile, 'utf8')).trim())
if (boot.protocol !== 'http:' || boot.hostname !== '127.0.0.1' || !boot.port || !boot.searchParams.has('token')) {
  throw new Error('The fixture requires a tokenized loopback URL for the isolated DSH Web Host.')
}
const login = await fetch(boot, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })
const cookie = login.headers.getSetCookie().filter(value => !value.includes('Max-Age=0'))
  .map(value => value.split(';', 1)[0]).join('; ')
if (login.status !== 303 || !cookie) throw new Error(`Isolated DSH token exchange returned HTTP ${login.status}.`)

async function post(path, body) {
  const response = await fetch(new URL(path, boot), {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`${path} returned HTTP ${response.status}: ${await response.text()}`)
  return response.json()
}

async function remote(method, request, parameter = 'request') {
  const rpcId = randomUUID()
  const envelope = await post('api/' + method, { type: 'client-request', rpcId, method, payload: { args: { [parameter]: request } } })
  if (envelope.rpcId !== rpcId || !envelope.result.ok) {
    throw new Error(`${method}: ${JSON.stringify(envelope.result?.error ?? 'invalid response')}`)
  }
  return envelope.result.value
}

async function waitForTurn(sessionId) {
  for (let tries = 0; tries < 75; ++tries) {
    const page = await remote('session/events', { address: { kind: 'session', sessionId }, maxMessages: 8 })
    const end = page.records.findLast(record => record.event.type === 'turn/end')?.event.data.reason
    if (end?.kind === 'completed') return
    if (end) throw new Error(`Synthetic turn ${sessionId} ended ${JSON.stringify(end)}`)
    await sleep(200)
  }
  throw new Error(`Synthetic turn ${sessionId} did not complete.`)
}

async function createSession(location, title, prompt) {
  const { sessionId } = await remote('session/create', location)
  await remote('session/selectModel', { sessionId, provider: 'topic-fixture', model: 'topic-model' })
  await remote('session/rename', { sessionId, title })
  await remote('session/prompt', { sessionId, requestId: randomUUID(), mode: 'queue', content: [{ type: 'text', text: prompt }] })
  await waitForTurn(sessionId)
  return { sessionId, title }
}

async function topics(op, data = {}) {
  const result = await post('api/dsh-workspace-topics', { op, ...data })
  assert.equal(result.ok, true, result.error)
  return result.value
}

async function waitForTopics(workspaceId, ready) {
  for (let tries = 0; tries < 75; ++tries) {
    const result = await topics('getState', { includeModels: false })
    const workspace = result.workspaces.find(entry => entry.workspaceId === workspaceId)
    if (workspace?.error) throw new Error(workspace.error)
    if (workspace?.enabled && !workspace.running && ready(workspace)) return workspace
    await sleep(200)
  }
  throw new Error('Topic classification did not settle.')
}

function labelOf(workspace, sessionId) {
  return workspace.groups.find(group => group.id === workspace.assignments[sessionId])?.label ?? null
}

function memberNamed(items, title) {
  return items.find(item => item.projections?.values?.title === title)
}

const fixtureWorkspace = fileURLToPath(new URL('./Synthetic AgentHub', import.meta.url))
const otherWorkspace = fileURLToPath(new URL('./Synthetic Other Workspace', import.meta.url))
if (action === 'state') {
  console.log(JSON.stringify(await post('api/dsh-workspace-topics', { op: 'getState' }), null, 2))
} else {
  await mkdir(fixtureWorkspace, { recursive: true })
  const { workspace } = await remote('workspace/create', { path: fixtureWorkspace })
  const { workspaceId } = workspace
  const location = { workspaceId }
  const sessions = []
  if (action === 'initial') {
    await mkdir(otherWorkspace, { recursive: true })
    const other = (await remote('workspace/create', { path: otherWorkspace })).workspace
    sessions.push(await createSession({ workspaceId: other.workspaceId }, 'Other workspace conversation', 'Outline an itinerary for a synthetic visit to a railway museum.'))
    sessions.push(await createSession(location, 'Solar sizing', 'Compare solar panel sizing for a small conventional laboratory facility.'))
    sessions.push(await createSession(location, 'Battery dispatch', 'Review battery charging and dispatch under a synthetic grid scenario.'))
    sessions.push(await createSession(location, 'Museum itinerary', 'Plan a museum itinerary for a three-day synthetic visit.'))
    sessions.push(await createSession(location, 'Train and hotel', 'Adjust the itinerary when the train arrives after the hotel check-in desk closes.'))
    sessions.push(await createSession(location, 'Single unrelated conversation', 'Compare indoor orchid growing media for an unrelated fictional experiment.'))
    const fork = await remote('session/fork', { sessionId: sessions[1].sessionId })
    await remote('session/rename', { sessionId: fork.sessionId, title: 'Solar sizing fork' })
    await waitForTurn(fork.sessionId)
    sessions.push({ sessionId: fork.sessionId, title: 'Solar sizing fork' })
  } else if (action === 'enable') {
    await topics('setEnabled', { workspaceId, enabled: true, modelId: JSON.stringify(['topic-fixture', 'topic-model']) })
    const classified = await waitForTopics(workspaceId, entry => entry.groups.length > 0)
    console.log(JSON.stringify({ enabled: classified.enabled, groups: classified.groups.map(group => group.label) }, null, 2))
    process.exit(0)
  } else if (action === 'verify-initial') {
    const expected = new Map([
      ['Solar sizing', 'Energy systems'], ['Battery dispatch', 'Energy systems'], ['Solar sizing fork', 'Energy systems'],
      ['Museum itinerary', 'Travel planning'], ['Train and hotel', 'Travel planning'], ['Single unrelated conversation', null],
    ])
    const { items } = await remote('session/list', {}, '_request')
    const result = await waitForTopics(workspaceId, entry => Object.keys(entry.assignments).length >= expected.size)
    for (const [title, label] of expected) {
      const item = memberNamed(items, title)
      assert.ok(item, title)
      assert.ok(Object.hasOwn(result.assignments, item.sessionId), title)
      assert.equal(labelOf(result, item.sessionId), label, title)
      sessions.push({ title, label })
    }
    const other = memberNamed(items, 'Other workspace conversation')
    assert.ok(other)
    assert.ok(!Object.hasOwn(result.assignments, other.sessionId))
  } else if (action === 'incremental') {
    const session = await createSession(location, 'Incremental inverter review', 'Compare inverter settings at the new synthetic solar facility.')
    const result = await waitForTopics(workspaceId, entry => Object.hasOwn(entry.assignments, session.sessionId))
    assert.equal(labelOf(result, session.sessionId), 'Energy systems')
    sessions.push({ title: session.title, label: 'Energy systems' })
  } else if (action === 'late-attach') {
    const session = await createSession({ cwd: fixtureWorkspace }, 'Late-attached museum project', 'Draft a museum itinerary for an already completed synthetic task.')
    const before = await waitForTopics(workspaceId, () => true)
    assert.ok(!Object.hasOwn(before.assignments, session.sessionId))
    const result = await post('api/workspace-topics-member-fixture', { workspaceId, sessionId: session.sessionId })
    assert.equal(result.ok, true)
    const after = await waitForTopics(workspaceId, entry => Object.hasOwn(entry.assignments, session.sessionId))
    assert.equal(labelOf(after, session.sessionId), 'Travel planning')
    sessions.push({ title: session.title, label: 'Travel planning' })
  } else if (action === 'cadence') {
    const { items } = await remote('session/list', {}, '_request')
    const original = memberNamed(items, 'Solar sizing')
    assert.ok(original)
    const before = await waitForTopics(workspaceId, () => true)
    const travel = before.groups.find(group => group.label === 'Travel planning')
    assert.ok(travel)
    await topics('assign', { workspaceId, sessionId: original.sessionId, groupId: travel.id })
    let rebalanced
    let last
    while (!rebalanced && sessions.length < 10) {
      last = await createSession(location, `Cadence battery ${sessions.length + 1}`, 'Examine a battery energy storage model under a synthetic grid scenario.')
      const next = await waitForTopics(workspaceId, entry => Object.hasOwn(entry.assignments, last.sessionId))
      sessions.push({ title: last.title, label: labelOf(next, last.sessionId) })
      if (next.canUndo) rebalanced = next
    }
    assert.ok(rebalanced, 'Ten new classified members must trigger rebalance.')
    assert.equal(labelOf(rebalanced, original.sessionId), 'Travel planning', 'Manual assignment survives rebalance.')
    await topics('undo', { workspaceId })
    const restored = await waitForTopics(workspaceId, entry => !entry.canUndo)
    assert.equal(labelOf(restored, original.sessionId), 'Travel planning', 'Manual assignment survives undo.')
    assert.equal(labelOf(restored, last.sessionId), null, 'Undo restores the final session to its pre-rebalance position.')
  }
  console.log(JSON.stringify({ workspaceId, sessions }, null, 2))
}
