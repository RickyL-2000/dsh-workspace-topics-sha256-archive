import assert from 'node:assert/strict'
import test from 'node:test'
import { API_PATH, createDshAdapter, createTopicHandler } from '../src/host.mjs'

const text = text => ({ type: 'text', text })

test('uses validated workspace headers and keeps independent and forked sessions', () => {
  const headers = [
    { id: 'human' },
    { id: 'agent-created', origin: 'root', parentSessionId: 'human' },
    { id: 'fork', origin: 'root', forkedFrom: 'human' },
    { id: 'agent-child', origin: 'subagent' },
    { id: 'side-conversation', origin: 'side' },
    { id: 'archived' },
  ]
  const adapter = createDshAdapter({
    workspaceRegistry: {
      get: id => id === 'project' ? { getSessionHeaders: () => headers } : undefined,
      archivedSessionIds: ['archived'],
    },
  }, {})

  assert.deepEqual(adapter.getMembers('project'), [
    { id: 'human' }, { id: 'agent-created' }, { id: 'fork' },
  ])
  assert.equal(adapter.getMembers('missing'), undefined)
})

test('reads all conversational text from a DSH observation and disposes its lease', async () => {
  const signal = new AbortController().signal
  let leaseDisposals = 0
  const adapter = createDshAdapter({
    sessionQuery: {
      async observeSession(id, options) {
        assert.equal(id, 'forked-session')
        assert.deepEqual(options, { signal, projectionMode: 'none' })
        return {
          events: [
            { type: 'user/message', data: { source: { kind: 'human' }, content: [text('Inspect load curves.')] } },
            { type: 'user/message', data: { source: { kind: 'schedule' }, content: [text('Refresh the forecast.')] } },
            { type: 'user/message', data: { source: { kind: 'webhook' }, content: [text('Review the new meter data.')] } },
            { type: 'developer/message', data: { message: { content: [text('Private configuration')] } } },
            { type: 'tool/result', data: { message: { content: [text('Raw tool output')] } } },
            { type: 'user/message', data: { content: [text('  '), { type: 'image' }] } },
            { type: 'assistant/message', data: { message: { content: [
              { type: 'reasoning', text: 'Private reasoning' }, text('Found the evening peak.'), text('Updated the chart.'),
            ] } } },
          ],
          [Symbol.dispose]() { leaseDisposals++ },
        }
      },
    },
  }, {})

  assert.deepEqual(await adapter.readTranscript('forked-session', signal), [
    { role: 'user', text: 'Inspect load curves.' },
    { role: 'user', text: 'Refresh the forecast.' },
    { role: 'user', text: 'Review the new meter data.' },
    { role: 'assistant', text: 'Found the evening peak.\nUpdated the chart.' },
  ])
  assert.equal(leaseDisposals, 1)
})

test('an aborted observation still releases a late lease', async () => {
  const cancellation = new AbortController()
  let leaseDisposals = 0
  const adapter = createDshAdapter({
    sessionQuery: {
      async observeSession() {
        cancellation.abort()
        return { events: [], [Symbol.dispose]() { leaseDisposals++ } }
      },
    },
  }, {})

  await assert.rejects(adapter.readTranscript('session', cancellation.signal), { name: 'AbortError' })
  assert.equal(leaseDisposals, 1)
})

test('selects a configured provider/model pair and makes one auxiliary request', async () => {
  const signal = new AbortController().signal
  const request = { system: 'Group by topic', input: 'Synthetic conversations', maxTokens: 123, signal }
  const chunks = [
    { type: 'block-end', index: 0, block: { type: 'reasoning', text: 'Synthetic reasoning' } },
    { type: 'block-end', index: 1, block: text('{"groups":[]}') },
    { type: 'finish', reason: { kind: 'stop' } },
  ]
  let prepared = 0
  let streamed = 0
  const adapter = createDshAdapter({
    llm: {
      listProviders: () => [{ id: 'account/one', name: 'Team provider' }, { id: 'unavailable', name: 'Unavailable' }],
      async listModels(provider) {
        if (provider === 'unavailable') throw new Error('Provider unavailable')
        return [{ id: 'team/model', name: 'Topic model' }]
      },
      async prepareCall(config, passedSignal) {
        prepared++
        assert.deepEqual(config, { provider: 'account/one', model: 'team/model', maxTokens: 123 })
        assert.equal(passedSignal, signal)
        return {
          config,
          async *stream(options) {
            streamed++
            assert.equal(options.system, request.system)
            assert.equal(options.signal, signal)
            assert.deepEqual(options.messages.map(({ role, content }) => ({ role, content })), [
              { role: 'user', content: [text(request.input)] },
            ])
            assert.equal(options.maxTokens, 123)
            assert.equal(options.tools, undefined)
            assert.equal(options.sessionId, undefined)
            yield* chunks
          },
        }
      },
    },
  }, {
    createUserMessage: input => ({ role: 'user', ...input }),
    BlockAssembler: class {
      collected = []
      push(chunk) {
        if (chunk.type === 'block-end') this.collected.push(chunk.block)
        if (chunk.type === 'finish') this.finish = chunk.reason
      }
      blocks() { return this.collected }
    },
  })

  const [model, ...others] = await adapter.listModels()
  assert.equal(others.length, 0)
  assert.match(model.label, /Team provider.*Topic model/)
  assert.equal(await adapter.infer(model.id, request), '{"groups":[]}')
  assert.equal(prepared, 1)
  assert.equal(streamed, 1)

  chunks.at(-1).reason = { kind: 'max-tokens' }
  await assert.rejects(adapter.infer(model.id, request), /did not complete/i)
})

const url = 'http://local.test' + API_PATH
const jsonRequest = body => new Request(url, {
  method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(body),
})

test('the exact Fetch handler forwards operations and leaves responses uncached', async () => {
  const command = { op: 'assign', workspaceId: 'project', sessionId: 'session', groupId: null }
  const state = { workspaces: [{ workspaceId: 'project', enabled: true }], models: [] }
  const calls = []
  const handler = createTopicHandler({
    async dispatch(body) {
      calls.push(body)
      if (body.op !== 'assign') throw new Error('Unknown operation.')
      return state
    },
  })

  const response = await handler(jsonRequest(command))
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), { ok: true, value: state })
  const unknown = await handler(jsonRequest({ op: 'unknown' }))
  assert.equal(unknown.status, 400)
  assert.deepEqual(await unknown.json(), { ok: false, error: 'Unknown operation.' })
  assert.deepEqual(calls, [command, { op: 'unknown' }])
})

test('the exact Fetch handler rejects invalid bodies before dispatch', async () => {
  let dispatches = 0
  const handler = createTopicHandler({ dispatch() { dispatches++ } })
  const headers = { 'content-type': 'application/json' }
  const cases = [
    [new Request(url), 405],
    [new Request(url, { method: 'POST', body: '{}' }), 415],
    [new Request(url, { method: 'POST', headers, body: '{' }), 400],
    [jsonRequest(['not an object']), 400],
    [jsonRequest({ op: 'getState', oversizedValue: '会'.repeat(6_000) }), 413],
  ]

  for (const [request, status] of cases) {
    const response = await handler(request)
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    const body = await response.json()
    assert.equal(body.ok, false)
    assert.match(body.error, /\S/)
  }
  assert.equal(dispatches, 0)
})
