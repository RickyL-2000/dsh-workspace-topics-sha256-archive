export const API_PATH = '/api/dsh-workspace-topics'

const MAX_REQUEST_BYTES = 16 * 1024

function textOf(content) {
  if (!Array.isArray(content)) return ''
  return content.filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text).join('\n').trim()
}

export function createDshAdapter(ctx, { createUserMessage, BlockAssembler }) {
  return {
    getMembers(workspaceId) {
      const workspace = ctx.workspaceRegistry.get(workspaceId)
      if (!workspace) return undefined
      const archived = new Set(ctx.workspaceRegistry.archivedSessionIds)
      return workspace.getSessionHeaders().filter(header => (
        header.origin !== 'subagent' && header.origin !== 'side' && !archived.has(header.id)
      )).map(({ id }) => ({ id }))
    },

    async listModels() {
      const providers = ctx.llm.listProviders()
      const catalogs = await Promise.allSettled(providers.map(provider => ctx.llm.listModels(provider.id)))
      return catalogs.flatMap((catalog, index) => {
        if (catalog.status !== 'fulfilled') return []
        const provider = providers[index]
        return catalog.value.map(model => ({
          id: JSON.stringify([provider.id, model.id]),
          label: provider.name + ' · ' + model.name,
        }))
      })
    },

    async readTranscript(id, signal = new AbortController().signal) {
      const observation = await ctx.sessionQuery.observeSession(id, { signal, projectionMode: 'none' })
      try {
        signal.throwIfAborted()
        return observation.events.flatMap(event => {
          let role, content
          if (event.type === 'user/message') {
            role = 'user'
            content = event.data.content
          } else if (event.type === 'assistant/message') {
            role = 'assistant'
            content = event.data.message.content
          } else {
            return []
          }
          const text = textOf(content)
          return text ? [{ role, text }] : []
        })
      } finally {
        observation[Symbol.dispose]()
      }
    },

    async infer(routeId, { system, input, maxTokens, signal }) {
      const [provider, model] = JSON.parse(routeId)
      const call = await ctx.llm.prepareCall({ provider, model, maxTokens }, signal)
      const messages = [createUserMessage({
        content: [{ type: 'text', text: input }],
        source: { kind: 'dsh-workspace-topics' },
      })]
      const assembler = new BlockAssembler()
      for await (const chunk of call.stream({
        ...call.config,
        messages,
        system,
        purpose: 'workspace-topics',
        signal,
      })) {
        signal.throwIfAborted()
        assembler.push(chunk)
      }
      signal.throwIfAborted()
      if (assembler.finish?.kind !== 'stop') throw new Error('Model did not complete classification.')
      return textOf(assembler.blocks())
    },
  }
}

class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function parseBody(request) {
  if (request.method !== 'POST') throw new RequestError(405, 'Expected POST.')
  const mediaType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (mediaType !== 'application/json') throw new RequestError(415, 'Expected JSON.')
  const reader = request.body?.getReader()
  if (!reader) throw new RequestError(400, 'Expected a JSON object.')
  const pieces = []
  let total = 0
  try {
    while (true) {
      request.signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > MAX_REQUEST_BYTES) {
        void reader.cancel().catch(() => {})
        throw new RequestError(413, 'Request is too large.')
      }
      pieces.push(value)
    }
  } finally {
    reader.releaseLock()
  }
  try {
    const value = JSON.parse(Buffer.concat(pieces, total).toString('utf8'))
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch {
    throw new RequestError(400, 'Expected a JSON object.')
  }
}

export function createTopicHandler(service) {
  // Connection admits owner Peers before dispatching an exact Fetch route.
  return async request => {
    const headers = { 'cache-control': 'no-store' }
    try {
      const body = await parseBody(request)
      const value = await service.dispatch(body)
      return Response.json({ ok: true, value }, { headers })
    } catch (error) {
      const status = error instanceof RequestError ? error.status : 400
      if (status === 405) headers.allow = 'POST'
      const message = error instanceof Error && !error.code ? error.message : 'Workspace topics request failed.'
      return Response.json({ ok: false, error: message }, { status, headers })
    }
  }
}
