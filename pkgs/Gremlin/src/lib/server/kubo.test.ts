import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { kuboClient } from '#lib/server/kubo.js'

let close = () => {}
afterEach(() => close())

const listen = async () => {
  const seen: Array<IncomingHttpHeaders> = []
  const server = createServer((req, res) => {
    seen.push(req.headers)
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ Strings: [] }))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  close = () => server.close()
  const { port } = server.address() as AddressInfo
  return { url: `http://127.0.0.1:${port}/api/v0`, seen }
}

describe('kuboClient', () => {
  it('sends basic auth when given a username', async () => {
    const { url, seen } = await listen()
    await kuboClient({ url, username: 'mïmis', password: 'p:w' }).pubsub.ls()
    const expected = `Basic ${Buffer.from('mïmis:p:w').toString('base64')}`
    expect(seen[0].authorization).toBe(expected)
  })

  it('sends no auth without a username', async () => {
    const { url, seen } = await listen()
    await kuboClient({ url }).pubsub.ls()
    expect(seen[0].authorization).toBeUndefined()
  })
})
