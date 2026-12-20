import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as dagCBOR from '@ipld/dag-cbor'
import { v7 as uuidV7 } from 'uuid'
import { decode, topic, type Message } from '#lib/gossip.js'
import { cidFor } from '#lib/updates.js'
import { announce } from '#lib/server/announce.js'
import { kuboClient } from '#lib/server/kubo.js'
import { testAccount, transaction } from '#lib/server/testing.js'

const KUBO = process.env.KUBO_API ?? 'http://localhost:5001/api/v0'
const pubsubOn = await kuboClient({ url: KUBO }).pubsub.ls().then(() => true, () => false)

type Source = ReturnType<typeof transaction>['source']
let source: Source
let rollback: () => Promise<void>
const now = '2026-12-20T00:00:00.000Z'

beforeEach(() => {
  ;({ source, rollback } = transaction())
})
afterEach(async () => {
  await rollback()
})

const anUpdate = async () => {
  const cid = await cidFor(dagCBOR.encode({ update: Math.random() }))
  await source.addV('Update').property('cid', cid.toString()).toList()
  return {
    cid, author: testAccount().address.toLowerCase(), device: uuidV7(), sequence: 2,
  }
}
const announcement = async (cid: string) => (
  (await source.V().has('Update', 'cid', cid).valueMap('announcedAt', 'announcedTo').next()).value as Map<string, Array<unknown>>
)

describe.skipIf(!pubsubOn)('announce, with pubsub on', () => {
  it('publishes an update message & records when & to how many (FR-002, US4-2)', async () => {
    const ipfs = kuboClient({ url: KUBO })
    const update = await anUpdate()
    const heard: Array<Message> = []
    const listener = (message: { data: Uint8Array }) => {
      const decoded = decode(message.data)
      if(decoded.ok) heard.push(decoded.message)
    }
    await ipfs.pubsub.subscribe(topic, listener)
    try {
      expect(await announce({ ipfs, source, ...update, now })).toBe(true)
      await expect.poll(() => heard.length, { timeout: 5_000 }).toBeGreaterThan(0)
    } finally {
      await ipfs.pubsub.unsubscribe(topic, listener)
    }
    expect(heard).toContainEqual({ kind: 'update', update: update.cid, author: update.author, device: update.device, sequence: 2 })
    const recorded = await announcement(update.cid.toString())
    expect(recorded.get('announcedAt')).toEqual([now])
    expect(recorded.get('announcedTo')).toEqual([expect.any(Number)])
  })
})

describe('announce, with Kubo out of reach (FR-002, FR-013, SC-005)', () => {
  it('reports failure without throwing & records nothing', async () => {
    const update = await anUpdate()
    const ipfs = kuboClient({ url: 'http://127.0.0.1:9/api/v0' })
    expect(await announce({ ipfs, source, ...update, now })).toBe(false)
    expect((await announcement(update.cid.toString())).size).toBe(0)
  })

  it('gives up on a Kubo that never answers within its timeout', async () => {
    const server = createServer(() => {})
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    try {
      const { port } = server.address() as AddressInfo
      const ipfs = kuboClient({ url: `http://127.0.0.1:${port}/api/v0` })
      const started = Date.now()
      expect(await announce({ ipfs, source, ...await anUpdate(), now, timeout: 300 })).toBe(false)
      expect(Date.now() - started).toBeLessThan(1_500)
    } finally {
      server.closeAllConnections()
      server.close()
    }
  })
})
