import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as dagCBOR from '@ipld/dag-cbor'
import { v7 as uuidV7 } from 'uuid'
import { hexToBytes } from 'viem'
import { CID } from 'multiformats/cid'
import { encode } from '#lib/gossip.js'
import { build } from '#lib/mst.js'
import {
  cidFor, encodeContent, encodeSpot, encodeUpdate, typedDataFor, type Signed,
} from '#lib/updates.js'
import { headOf, publishedAt } from '#lib/server/published.js'
import {
  memoryBlocks, seedTree, seedUser, snapshot, testAccount, transaction, type Id,
} from '#lib/server/testing.js'
import { collector } from './collect.ts'

type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let blocks: ReturnType<typeof memoryBlocks>
let fetches: Array<string>
let author: ReturnType<typeof testAccount>
let device: string
let local: Id
const now = '2026-12-20T00:00:00.000Z'

const address = () => author.address.toLowerCase()

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  const store = memoryBlocks()
  fetches = []
  blocks = { ...store, get: (cid: CID) => { fetches.push(cid.toString()); return store.get(cid) } }
  author = testAccount()
  device = uuidV7()
  ;({ root: local } = await seedUser(source, { address: testAccount().address.toLowerCase() }))
  await seedTree(source, { root: local, tree: { mine: { 'a.txt': { file: (await cidFor(dagCBOR.encode({ a: 1 }))).toString() } } } })
})

afterEach(async () => {
  await rollback()
})

/** Publishes a root holding `docs/a.txt` as `sequence` from `device`, by its Update’s CID. */
const publish = async (sequence = 1) => {
  const put = async (links: Array<{ bytes: Uint8Array, cid: CID }>) => {
    for(const { bytes } of links) await blocks.put(bytes)
    return links.at(-1)!.cid
  }
  const content = uuidV7()
  const held = await put(await encodeContent({
    uuid: content,
    blobs: [{ uuid: uuidV7(), cid: await cidFor(dagCBOR.encode({ a: sequence })), size: 1, type: 'text/plain' }],
  }))
  const file = await put(await encodeSpot({ uuid: uuidV7(), contents: [{ uuid: content, type: 'text/plain', target: held }] }))
  const docs = await put(await encodeSpot({ uuid: uuidV7(), contains: [{ uuid: uuidV7(), path: 'a.txt', target: file }] }))
  const root = uuidV7()
  const top = await put(await encodeSpot({ uuid: root, root: true, contains: [{ uuid: uuidV7(), path: 'docs', target: docs }] }))
  const fields: Signed = {
    author: address(),
    device,
    sequence,
    spots: await build([[root, top]], blocks),
    ...(sequence > 1 ? { previous: await cidFor(dagCBOR.encode({ prior: sequence - 1 })) } : {}),
  }
  const { bytes } = await encodeUpdate({
    ...fields,
    signature: hexToBytes(await author.signTypedData(typedDataFor(fields))),
    createdAt: now,
  })
  return blocks.put(bytes)
}

const announce = (update: CID, hints: { author?: string, device?: string, sequence?: number } = {}) => encode({
  kind: 'update', update, author: address(), device, sequence: 1, ...hints,
})

const collect = () => collector({ transact: (work) => work(source), blocks, now: () => now })

const recorded = async () => (
  (await (
    source.V().has('User', 'address', address())
    .out('USES').has('Device', 'uuid', device)
    .out('COMMITS').out('SPANS').hasLabel('Update')
    .valueMap('cid', 'sequence', 'source')
    .toList()
  )).map((row) => Object.fromEntries(
    [...(row as Map<string, Array<unknown>>)].map(([key, [value]]) => [key, value])
  ))
)

describe('collector', () => {
  it('records an announced Update under its signed author & device (US1-1, FR-005)', async () => {
    const cid = await publish()
    expect(await collect()(announce(cid)))
    .toEqual({ recorded: true, author: address(), device, sequence: 1 })
    expect(await recorded()).toEqual([{ cid: cid.toString(), sequence: 1, source: 'gossip' }])
  })

  it('files by the signature, never by the hints (US3-2, FR-006)', async () => {
    const cid = await publish()
    const other = testAccount().address.toLowerCase()
    await collect()(announce(cid, { author: other, device: uuidV7(), sequence: 9 }))
    expect(await recorded()).toEqual([expect.objectContaining({ cid: cid.toString(), sequence: 1 })])
    expect((await source.V().has('User', 'address', other).toList()).length).toBe(0)
  })

  it('doesn’t fetch an Update it has already recorded (US2-4, FR-007)', async () => {
    const cid = await publish()
    const collecting = collect()
    await collecting(announce(cid))
    fetches = []
    expect(await collecting(announce(cid))).toEqual({ skipped: 'it’s already recorded' })
    expect(fetches).toEqual([])
    expect(await recorded()).toHaveLength(1)
  })

  it('fetches & records an Update announced many times at once only once (SC-004)', async () => {
    const cid = await publish()
    const collecting = collect()
    const outcomes = await Promise.all(Array.from({ length: 5 }, () => collecting(announce(cid))))
    expect(outcomes.filter((outcome) => 'recorded' in outcome)).toHaveLength(1)
    expect(fetches.filter((each) => each === cid.toString())).toHaveLength(1)
    expect(await recorded()).toHaveLength(1)
  })

  it('keeps the newest sequence the device’s latest when an older one arrives late (US2-5, FR-011)', async () => {
    const fifth = await publish(5)
    const fourth = await publish(4)
    const collecting = collect()
    await collecting(announce(fifth, { sequence: 5 }))
    await collecting(announce(fourth, { sequence: 4 }))
    expect((await recorded()).map(({ sequence }) => sequence).sort()).toEqual([4, 5])
    expect((await headOf({ source, author: address(), device }))?.toString()).toBe(fifth.toString())
  })

  it('makes the tree readable through the published view (US1, FR-010)', async () => {
    await collect()(announce(await publish()))
    const listing = await publishedAt({ source, blocks, author: address(), device, path: ['docs'] })
    expect(listing).toMatchObject({ children: [expect.objectContaining({ name: 'a.txt' })] })
  })

  it('changes no working tree & pins nothing (US1-3, FR-010, FR-018)', async () => {
    const before = await snapshot({ source, root: local })
    await collect()(announce(await publish()))
    expect(await snapshot({ source, root: local })).toEqual(before)
    expect(blocks.pins.size).toBe(0)
  })

  it('drops an announcement that isn’t a message, naming why (US3-4)', async () => {
    expect(await collect()(new TextEncoder().encode('hola'))).toEqual({ dropped: 'it isn’t DAG-CBOR' })
  })

  it('drops an Update nobody serves, & tries it again when announced again (US3-3, FR-008)', async () => {
    const missing = await cidFor(dagCBOR.encode({ nowhere: true }))
    const collecting = collect()
    expect(await collecting(announce(missing))).toMatchObject({ dropped: expect.stringMatching(/fetch/i) })
    expect(await collecting(announce(missing))).toMatchObject({ dropped: expect.stringMatching(/fetch/i) })
    expect(fetches.filter((each) => each === missing.toString())).toHaveLength(2)
  })
})
