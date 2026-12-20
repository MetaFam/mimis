import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as dagCBOR from '@ipld/dag-cbor'
import { v7 as uuidV7 } from 'uuid'
import { hexToBytes } from 'viem'
import { CID } from 'multiformats/cid'
import { build } from '#lib/mst.js'
import {
  cidFor, encodeContent, encodeSpot, encodeUpdate, typedDataFor, type Signed,
} from '#lib/updates.js'
import { publishedAt } from '#lib/server/published.js'
import { recordUpdate } from '#lib/server/received.js'
import { memoryBlocks, testAccount, transaction } from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let blocks: ReturnType<typeof memoryBlocks>
let ticks = 0
const now = new Date().toISOString()
const tick = () => new Date(Date.parse(now) + ++ticks * 1000).toISOString()

beforeEach(() => {
  ;({ source, rollback } = transaction())
  blocks = memoryBlocks()
})

afterEach(async () => {
  await rollback()
})

const put = async (links: Array<{ bytes: Uint8Array, cid: CID }>) => {
  for(const { bytes } of links) await blocks.put(bytes)
  return links.at(-1)!.cid
}
const file = async (n: string) => cidFor(dagCBOR.encode({ file: n }))

/**
 * Records `count` Updates from a device of `account`’s: the first
 * publishes `files` files under `path`, & each later one a new version
 * of one of them, as another site would send them.
 */
async function chain(
  { account, path, files, count }:
  { account: ReturnType<typeof testAccount>, path: Array<string>, files: number, count: number },
) {
  const author = account.address.toLowerCase()
  const device = uuidV7()
  const held = await Promise.all(Array.from({ length: files }, async (_, i) => {
    const content = { uuid: uuidV7(), blob: uuidV7(), version: undefined as CID | undefined }
    content.version = await put(await encodeContent({
      uuid: content.uuid,
      blobs: [{ uuid: content.blob, cid: await file(`${device} ${i}`), size: 1, type: 'text/plain' }],
    }))
    const spot = { uuid: uuidV7(), version: undefined as CID | undefined }
    spot.version = await put(await encodeSpot({
      uuid: spot.uuid, contents: [{ uuid: content.uuid, type: 'text/plain', target: content.version }],
    }))
    return { name: `f${String(i).padStart(4, '0')}`, content, spot }
  }))
  let target = await put(await encodeSpot({
    uuid: uuidV7(),
    contains: held.map(({ name, spot }) => ({ uuid: uuidV7(), path: name, target: spot.version! })),
  }))
  for(const name of path.slice(1).toReversed()) {
    target = await put(await encodeSpot({ uuid: uuidV7(), contains: [{ uuid: uuidV7(), path: name, target }] }))
  }
  const root = uuidV7()
  const rootVersion = await put(await encodeSpot({
    uuid: root, root: true, contains: [{ uuid: uuidV7(), path: path[0], target }],
  }))

  let previous: CID | undefined
  for(let sequence = 1; sequence <= count; sequence++) {
    let index: Array<[string, CID]>
    if(sequence === 1) {
      index = [[root, rootVersion]]
    } else {
      const { content, spot } = held[sequence % files]
      const blob = uuidV7()
      content.version = await put(await encodeContent({
        uuid: content.uuid,
        previous: content.version,
        blobs: [{ uuid: blob, cid: await file(`${device} ${sequence}`), size: 1, type: 'text/plain', previous: content.blob }],
      }))
      content.blob = blob
      spot.version = await put(await encodeSpot({
        uuid: spot.uuid,
        previous: spot.version,
        contents: [{ uuid: content.uuid, type: 'text/plain', target: content.version }],
      }))
      index = [[spot.uuid, spot.version]]
    }
    const fields: Signed = {
      author, device, sequence, spots: await build(index, blocks), ...(previous ? { previous } : {}),
    }
    const at = tick()
    const { bytes } = await encodeUpdate({
      ...fields, signature: hexToBytes(await account.signTypedData(typedDataFor(fields))), createdAt: at,
    })
    previous = await blocks.put(bytes)
    await recordUpdate({ source, blocks, cid: previous.toString(), now: at, via: 'record' })
  }
  return { author, device }
}

const timed = async <T>(read: () => Promise<T>) => {
  const started = performance.now()
  const result = await read()
  return { result, seconds: (performance.now() - started) / 1000 }
}

describe('reading a published folder (SC-006)', () => {
  it('lists 1,000 children at depth 3, from 50 Updates, in under 3 s cold & 0.5 s warm', { timeout: 300_000 }, async () => {
    const path = ['a', 'b', 'c']
    const { author, device } = await chain({ account: testAccount(), path, files: 1_000, count: 50 })
    const read = () => publishedAt({ source, blocks, author, device, path })
    const cold = await timed(read)
    const warm = await timed(read)
    console.info({ 'SC-006': { cold: cold.seconds, warm: warm.seconds } })
    expect(cold.result).toHaveProperty('children')
    expect((cold.result as { children: Array<unknown> }).children).toHaveLength(1_000)
    expect(cold.seconds).toBeLessThan(3)
    expect(warm.seconds).toBeLessThan(0.5)
  })
})

describe('reading a conglomeration (SC-008)', () => {
  it('lists 10 devices’ 100-file folders, from 10 Updates each, in under 3 s cold', { timeout: 300_000 }, async () => {
    const account = testAccount()
    let author = ''
    for(let i = 0; i < 10; i++) {
      ;({ author } = await chain({ account, path: ['docs'], files: 100, count: 10 }))
    }
    const { result, seconds } = await timed(() => publishedAt({ source, blocks, author, path: ['docs'] }))
    console.info({ 'SC-008': { seconds } })
    expect(result).toHaveProperty('conglomeration', true)
    const { devices, children } = result as { devices: Array<unknown>, children: Array<{ contents: Array<unknown> }> }
    expect(devices).toHaveLength(10)
    expect(children).toHaveLength(100)
    expect(children.every(({ contents }) => contents.length === 10)).toBe(true)
    expect(seconds).toBeLessThan(3)
  })
})
