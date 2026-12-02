import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import { createTopicsService, openTopicStore } from '../src/service.mjs'

const modelId = 'synthetic-model'
const workspaceId = 'synthetic-workspace'
const fetchState = service => service.dispatch({ op: 'getState', includeModels: false })
const run = (service, op, data = {}) => service.dispatch({ op, workspaceId, ...data })

function fixture() {
  const members = new Map([[workspaceId, [{ id: 'history' }, { id: 'blank' }]], ['other', [{ id: 'private' }]]])
  const transcripts = new Map([
    ['history', [
      { role: 'user', text: 'Set up a local weather automation' },
      { role: 'assistant', text: 'Later in the session we covered retries and delivery.' },
    ]],
    ['blank', []],
  ])
  const requests = []
  const reads = []
  const adapter = {
    getMembers: id => members.get(id),
    listModels: async () => [{ id: modelId, label: 'Synthetic model' }],
    readTranscript: async id => {
      reads.push(id)
      if (!transcripts.has(id)) throw new Error('Unexpected transcript read')
      return transcripts.get(id)
    },
    async infer(id, { input }) {
      assert.equal(id, modelId)
      const request = JSON.parse(input)
      requests.push(request)
      const rebalanced = request.mode === 'rebalance'
      return JSON.stringify({
        groups: [{ id: 'fixture', label: rebalanced ? 'Automations' : 'Weather' }],
        assignments: request.sessions.filter(({ id: sessionId }) => !Object.hasOwn(request.manualAssignments, sessionId))
          .map(({ id: sessionId }) => ({
            sessionId, groupId: rebalanced ? 'fixture' : request.existingGroups[0]?.id ?? 'fixture', confidence: 0.9,
          })),
      })
    },
  }
  return { adapter, members, requests, transcripts, reads }
}

async function untilIdle(service) {
  for (let i = 0; i < 200; i += 1) {
    const state = await fetchState(service)
    if (state.workspaces.every(workspace => !workspace.running)) return state.workspaces[0]
    await delay(5)
  }
  assert.fail('Classification did not reach idle')
}

test('initial, successful-turn, late membership, tenth-session rebalance, and durable disable/enable', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-topics-test-'))
  const path = join(directory, 'topics.json')
  const { adapter, members, requests, transcripts, reads } = fixture()
  let service = createTopicsService(adapter, await openTopicStore(path))
  t.after(async () => {
    await service.close()
    await rm(directory, { recursive: true, force: true })
  })
  await fetchState(service)
  assert.deepEqual(reads, [])

  await run(service, 'setEnabled', { enabled: true, modelId })
  let state = await untilIdle(service)
  assert.equal(state.error, null)
  assert.deepEqual(requests.map(request => request.mode), ['initial'])
  assert.equal(requests[0].sessions[0].messages.length, 2)
  const weather = state.assignments.history
  assert.equal(state.assignments.blank, undefined)

  await run(service, 'assign', { sessionId: 'history', groupId: null })
  transcripts.set('blank', [{ role: 'user', text: 'Scheduled weather report for local delivery' }])
  service.onCompletedTurn('blank')
  service.onCompletedTurn('blank')
  state = await untilIdle(service)
  assert.equal(state.assignments.blank, weather)
  assert.equal(requests.length, 2)

  // They already contain text before joining this workspace.
  for (let i = 2; i <= 10; i += 1) {
    const id = 'attached-' + i
    transcripts.set(id, [{ role: 'user', text: 'Webhook-triggered weather report and retry' }])
    members.get(workspaceId).push({ id })
    service.onMembersChanged(workspaceId)
    state = await untilIdle(service)
  }
  assert.equal(state.error, null)
  assert.equal(requests.at(-1).mode, 'rebalance')
  assert.equal(requests.at(-1).sessions.length, 11)
  assert.equal(state.canUndo, true)
  assert.equal(state.assignments.history, null)
  assert.notEqual(state.assignments.blank, weather)

  await run(service, 'undo')
  state = await untilIdle(service)
  assert.equal(state.canUndo, false)
  assert.equal(state.assignments.history, null)
  assert.equal(state.assignments.blank, weather)

  await run(service, 'setEnabled', { enabled: false })
  assert.equal((await untilIdle(service)).enabled, false)
  assert.equal(reads.includes('private'), false)
  assert.equal((await readFile(path, 'utf8')).includes('Webhook-triggered'), false)
  await service.close()

  const requestCount = requests.length
  service = createTopicsService(adapter, await openTopicStore(path))
  await run(service, 'setEnabled', { enabled: true })
  state = await untilIdle(service)
  assert.equal(state.enabled, true)
  assert.equal(requests.length, requestCount)
  assert.equal(state.assignments.blank, weather)
})

test('rejects a late model response after grouping is disabled', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'dsh-topics-test-'))
  const { adapter } = fixture()
  const pending = Promise.withResolvers()
  const started = Promise.withResolvers()
  adapter.infer = async () => {
    started.resolve()
    return pending.promise
  }
  const service = createTopicsService(adapter, await openTopicStore(join(directory, 'topics.json')))
  t.after(async () => {
    pending.resolve('{}')
    await service.close()
    await rm(directory, { recursive: true, force: true })
  })
  await run(service, 'setEnabled', { enabled: true, modelId })
  await started.promise
  await run(service, 'setEnabled', { enabled: false })
  pending.resolve(JSON.stringify({ groups: [{ id: 'auto', label: 'Hidden' }], assignments: [] }))
  const state = await untilIdle(service)
  assert.equal(state.enabled, false)
  assert.equal(state.groups.length, 0)
  assert.equal(state.error, null)
})
