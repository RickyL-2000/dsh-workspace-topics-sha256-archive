import { fileURLToPath } from 'node:url'

export const name = 'workspace-topics-member-fixture'
export const inject = ['connection', 'workspaceRegistry']

export function apply(ctx) {
  const fixturePath = fileURLToPath(new URL('./Synthetic AgentHub', import.meta.url))
  ctx.effect(() => ctx.connection.fetch.register({
    path: '/api/workspace-topics-member-fixture',
    methods: ['POST'],
    requestBody: 'buffered',
    async fetch(request) {
      const { workspaceId, sessionId } = await request.json()
      const workspace = ctx.workspaceRegistry.get(workspaceId)
      if (workspace?.path !== fixturePath || typeof sessionId !== 'string') return Response.json({ ok: false }, { status: 400 })
      await workspace.attachSession(sessionId)
      return Response.json({ ok: true })
    },
  }))
}
