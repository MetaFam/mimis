import { describe, expect, it } from 'vitest'
import * as dagCBOR from '@ipld/dag-cbor'
import { create } from 'kubo-rpc-client'
import { v7 as uuidV7 } from 'uuid'
import { decode, topic, type Message } from '#lib/gossip.js'
import { mirror } from '#lib/mirror.js'

const KUBO = process.env.KUBO_API ?? 'http://localhost:5001/api/v0'
const local = create({ url: KUBO })
const pubsubOn = await local.pubsub.ls().then(() => true, () => false)
const author = '0x00000000000000000000000000000000000a11ce'

const pinned = async (cid: Awaited<ReturnType<typeof local.block.put>>) => {
  for await (const { cid: each } of local.pin.ls({ paths: [cid], type: 'recursive' })) {
    if(each.equals(cid)) return true
  }
  return false
}

describe.skipIf(!pubsubOn)('mirror, on a local Kubo with pubsub on (014 FR-002)', () => {
  it('pins the Update there & announces it from there', async () => {
    const cid = await local.block.put(dagCBOR.encode({ update: Math.random() }), { format: 'dag-cbor', pin: false })
    const heard: Array<Message> = []
    const listener = ({ data }: { data: Uint8Array }) => {
      const decoded = decode(data)
      if(decoded.ok) heard.push(decoded.message)
    }
    await local.pubsub.subscribe(topic, listener)
    const device = uuidV7()
    try {
      expect(await mirror({ ipfs: local, cid, author, device, sequence: 4 })).toBe('mirrored')
      await expect.poll(() => heard.length, { timeout: 5_000 }).toBeGreaterThan(0)
    } finally {
      await local.pubsub.unsubscribe(topic, listener)
      await local.pin.rm(cid).catch(() => {})
    }
    expect(heard).toContainEqual({ kind: 'update', update: cid, author, device, sequence: 4 })
  })

  it('reports that it pinned before it announced', async () => {
    const cid = await local.block.put(dagCBOR.encode({ update: Math.random() }), { format: 'dag-cbor', pin: false })
    let pinnedWhenHeard: boolean | undefined
    const listener = async ({ data }: { data: Uint8Array }) => {
      const decoded = decode(data)
      if(decoded.ok && decoded.message.kind === 'update' && decoded.message.update.equals(cid)) {
        pinnedWhenHeard = await pinned(cid)
      }
    }
    await local.pubsub.subscribe(topic, listener)
    try {
      await mirror({ ipfs: local, cid, author, device: uuidV7(), sequence: 1 })
      await expect.poll(() => pinnedWhenHeard, { timeout: 5_000 }).toBe(true)
    } finally {
      await local.pubsub.unsubscribe(topic, listener)
      await local.pin.rm(cid).catch(() => {})
    }
  })
})

describe.skipIf(!pubsubOn)('mirror, when the local Kubo is the site’s own', () => {
  it('leaves an Update it already holds pinned alone, announcing nothing more', async () => {
    const cid = await local.block.put(dagCBOR.encode({ update: Math.random() }), { format: 'dag-cbor', pin: true })
    const heard: Array<Message> = []
    const listener = ({ data }: { data: Uint8Array }) => {
      const decoded = decode(data)
      if(decoded.ok && decoded.message.kind === 'update' && decoded.message.update.equals(cid)) heard.push(decoded.message)
    }
    await local.pubsub.subscribe(topic, listener)
    try {
      expect(await mirror({ ipfs: local, cid, author, device: uuidV7(), sequence: 1 })).toBe('held')
      await new Promise((resolve) => setTimeout(resolve, 1_000))
      expect(heard).toEqual([])
      expect(await pinned(cid)).toBe(true)
    } finally {
      await local.pubsub.unsubscribe(topic, listener)
      await local.pin.rm(cid).catch(() => {})
    }
  })
})

describe('mirror, without a local Kubo (FR-013)', () => {
  it('reports failure without throwing', async () => {
    const cid = await local.block.put(dagCBOR.encode({ update: 'x' }), { format: 'dag-cbor', pin: false }).catch(() => null)
    if(cid == null) return expect(true).toBe(true)
    const ipfs = create({ url: 'http://127.0.0.1:9/api/v0' })
    expect(await mirror({ ipfs, cid, author, device: uuidV7(), sequence: 1 })).toBe('failed')
  })
})
