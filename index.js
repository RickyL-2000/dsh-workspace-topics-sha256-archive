import { BlockAssembler, createUserMessage } from '@deepseek-ai/dsh-llm'
import { API_PATH, createDshAdapter, createTopicHandler } from './src/host.mjs'
import { createTopicsService, openTopicStore } from './src/service.mjs'

export const name = 'workspace-topics'
export const inject = ['connection', 'llm', 'sessionQuery', 'workspaceRegistry']

export async function apply(ctx, config) {
  const store = await openTopicStore(config.stateFile)
  const adapter = createDshAdapter(ctx, { BlockAssembler, createUserMessage })
  const service = createTopicsService(adapter, store)

  let timer
  const changedWorkspaces = new Set()
  let scanAll = false

  ctx.effect(() => async () => {
    clearTimeout(timer)
    await service.close()
  }, 'workspace-topics: stop scans')
  ctx.on('domain/changed', change => {
    if (change.domain !== 'workspace') return
    if (change.table === 'workspaces') changedWorkspaces.add(change.key)
    else scanAll = true

    // Workspace updates its cached entity after the domain notification.
    timer ??= setTimeout(() => {
      timer = undefined
      if (scanAll) service.onMembersChanged()
      else for (const id of changedWorkspaces) service.onMembersChanged(id)
      changedWorkspaces.clear()
      scanAll = false
    }, 20)
  })
  ctx.on('session/event', (session, event) => {
    if (event.type === 'turn/end' && event.data.reason.kind === 'completed') {
      service.onCompletedTurn(session.id)
    }
  })
  ctx.effect(() => ctx.connection.fetch.register({
    path: API_PATH,
    methods: ['POST'],
    requestBody: 'streaming',
    fetch: createTopicHandler(service),
  }), 'workspace-topics: owner API')
  service.onMembersChanged()
}
