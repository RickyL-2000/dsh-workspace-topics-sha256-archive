import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

const port = Number(process.argv[2] ?? 17874)
const model = 'topic-model'

function topicOf(messages) {
  const text = messages.map(message => message.text ?? message.content ?? '').join(' ')
  if (/solar|battery|grid|inverter/i.test(text)) return 'Energy systems'
  if (/itinerary|train|museum|hotel/i.test(text)) return 'Travel planning'
  return null
}

function classify(input) {
  const counts = new Map()
  const sessionTopics = input.sessions.map(session => ({ id: session.id, topic: topicOf(session.messages) }))
  for (const { topic } of sessionTopics) counts.set(topic, (counts.get(topic) ?? 0) + 1)
  const groups = new Map(input.existingGroups.map(group => [group.label, group]))
  if (input.mode !== 'incremental') {
    for (const [topic, count] of counts) {
      if (topic !== null && count >= 2 && !groups.has(topic)) {
        groups.set(topic, { id: topic.toLowerCase().replace(' ', '-'), label: topic })
      }
    }
  }
  return {
    groups: [...groups.values()],
    assignments: sessionTopics.map(({ id, topic }) => {
      const groupId = groups.get(topic)?.id ?? null
      return { sessionId: id, groupId, confidence: groupId === null ? 0.4 : 0.98 }
    }),
  }
}

const server = createServer(async (request, response) => {
  if (request.method === 'GET' && request.url === '/v1/models') {
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ object: 'list', data: [{ id: model, object: 'model' }] }))
    return
  }
  if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
    response.writeHead(404).end()
    return
  }
  try {
    const pieces = []
    for await (const chunk of request) pieces.push(chunk)
    const body = JSON.parse(Buffer.concat(pieces).toString())
    const user = body.messages.findLast(message => message.role === 'user')
    const userText = typeof user?.content === 'string' ? user.content : user?.content?.map(part => part.text ?? '').join(' ')
    const system = body.messages.filter(message => message.role === 'system' || message.role === 'developer')
      .map(message => message.content).join('\n')
    let content = 'Synthetic assistant response with enough detail to complete the demonstration turn.'
    let purpose = 'conversation'
    if (system.includes('Group each supplied whole conversation')) {
      const input = JSON.parse(userText)
      content = JSON.stringify(classify(input))
      purpose = `classify:${input.mode}:${input.sessions.length}`
    } else if (/title/i.test(system) && system.length < 4_000) {
      content = userText?.match(/solar|battery|grid|inverter|itinerary|train|museum|hotel/i)?.[0] ?? 'Synthetic session'
      purpose = 'title'
    }
    process.stdout.write(purpose + '\n')
    const result = { id: 'chatcmpl-' + randomUUID(), created: Math.floor(Date.now() / 1000), model }
    if (body.stream === false) {
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ ...result, object: 'chat.completion', choices: [
        { index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' },
      ] }))
      return
    }
    response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
    for (const [delta, finish_reason] of [[{ role: 'assistant' }, null], [{ content }, null], [{}, 'stop']]) {
      response.write(`data: ${JSON.stringify({ ...result, object: 'chat.completion.chunk', choices: [{ index: 0, delta, finish_reason }] })}\n\n`)
    }
    response.end('data: [DONE]\n\n')
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    response.writeHead(400).end()
  }
})

server.listen(port, '127.0.0.1', () => {
  process.stdout.write(`Synthetic model listening at http://127.0.0.1:${port}/v1\n`)
})
