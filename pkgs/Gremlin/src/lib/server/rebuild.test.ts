import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import * as dagCBOR from '@ipld/dag-cbor'
import { v7 as uuidV7 } from 'uuid'
import { hexToBytes } from 'viem'
import { CID } from 'multiformats/cid'
import { build, get, list } from '#lib/mst.js'
import {
  cidFor, encodeContent, encodeSpot, encodeUpdate, typedDataFor, type Signed,
} from '#lib/updates.js'
import { arrange, proxy, putRepresentation, retire } from '#lib/server/edits.js'
import { edgeId } from '#lib/server/janusgraph.js'
import { relinkContent, relinkSpot } from '#lib/server/moves.js'
import { commit, prepare } from '#lib/server/publish.js'
import { publishedReader, rebuild, type Folded, type Tree } from '#lib/server/rebuild.js'
import { renameSpot } from '#lib/server/renames.js'
import { stageSpots } from '#lib/server/staging.js'
import {
  attach, memoryBlocks, mount, reachable, seedTree, seedUser, seedWide, signUpdate,
  snapshot, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

const { statics: __ } = gremlin.process
type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let account: ReturnType<typeof testAccount>
let address: string
let root: Id
const now = '2026-11-21T00:00:00.000Z'

const file = async (n: string) => (
  (await cidFor(dagCBOR.encode({ file: n }))).toString()
)
type Blocks = ReturnType<typeof memoryBlocks>

/** A signed Update over `spots`, stored, & its CID. */
const signed = async (
  blocks: Blocks,
  { spots, by = account, ...rest }:
  { spots: CID, by?: ReturnType<typeof testAccount> } & Partial<Signed>,
) => {
  const fields: Signed = {
    author: by.address.toLowerCase(), device: uuidV7(), sequence: 1, spots, ...rest,
  }
  const { bytes } = await encodeUpdate({
    ...fields,
    signature: hexToBytes(await by.signTypedData(typedDataFor(fields))),
    createdAt: now,
  })
  return blocks.put(bytes)
}

/** An Update whose marked root holds `holding`, written as given. */
const holdingUpdate = async (blocks: Blocks, holding: Record<string, unknown>) => {
  const uuid = uuidV7()
  const version = await blocks.put(dagCBOR.encode({ uuid, root: true, contents: [holding] }))
  return signed(blocks, { spots: await build([[uuid, version]], blocks) })
}

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  account = testAccount()
  address = account.address.toLowerCase()
  ;({ root } = await seedUser(source, { address }))
})

afterEach(async () => {
  await rollback()
})

describe('rebuild (SC-007)', () => {
  it('rebuilds the published tree from IPFS alone, after every Update', { timeout: 600_000 }, async () => {
    const blocks = memoryBlocks()
    let head: CID
    const publish = async (...staged: Array<Id>) => {
      if(staged.length === 0) await stageSpots({ source, address, all: true })
      else await stageSpots({ source, address, ids: staged, staged: true })
      const ready = await prepare({ source, blocks, address, now })
      if(ready.nothing) throw new Error('Nothing was prepared.')
      const signature = await signUpdate(account, {
        ...ready.typedData,
        message: { ...ready.typedData.message, sequence: BigInt(ready.typedData.message.sequence) },
      })
      head = CID.parse((await commit({ source, blocks, address, plan: ready.plan, signature, now })).cid)
    }
    const rebuilt = () => rebuild({ head, blocks })
    const linkOf = async (from: Id, to: Id) => (
      edgeId((await source.V(from).outE('CONTAINS').where(__.inV().hasId(to)).id().next()).value)
    )

    const ids = await seedTree(source, {
      root,
      tree: {
        icon: { hat: { 'top.svg': { file: await file('top') } } },
        a: { s: {} },
        b: {},
        wide: {},
      },
    })
    const names = Array.from({ length: 10_000 }, (_, i) => `child-${String(i).padStart(5, '0')}`)
    await seedWide(source, { under: ids.get('wide')!, names })
    await publish()
    expect(Object.keys((await rebuilt()).children.wide.children)).toHaveLength(10_000)
    expect(await rebuilt()).toEqual(await snapshot({ source, root }))

    await seedTree(source, { root: ids.get('icon/hat')!, tree: { 'fedora.svg': { file: await file('fedora') } } })
    await publish(ids.get('icon/hat')!)
    expect(await rebuilt()).toEqual(await snapshot({ source, root }))

    await relinkSpot({ source, what: ids.get('a/s')!, from: ids.get('a')!, to: ids.get('b')!, now, uuid: uuidV7() })
    await putRepresentation({
      source, spot: ids.get('icon/hat/top')!, type: 'image/svg+xml', cid: await file('top v1.5'), size: 5, now,
    })
    await publish()
    expect(await rebuilt()).toEqual(await snapshot({ source, root }))

    const fedora = (await source.V(ids.get('icon/hat')!).outE('CONTAINS').has('path', 'fedora').inV().id().next()).value as Id
    await retire({ source, edge: edgeId((await source.V(fedora).outE('AS').id().next()).value), now })
    await retire({ source, edge: await linkOf(ids.get('b')!, ids.get('a/s')!), now })
    await source.E(await linkOf(root, ids.get('a')!)).property('path', 'α').toList()
    await putRepresentation({
      source, spot: ids.get('icon/hat/top')!, type: 'image/svg+xml', cid: await file('top v2'), size: 7, now,
    })
    await mount(source, { from: ids.get('a')!, to: ids.get('b')!, order: 1 })
    await publish()
    const fourth = await rebuilt()
    expect(fourth).toEqual(await snapshot({ source, root }))
    expect(fourth.children.α.mounts).toHaveLength(1)
    expect(fourth.children.b.children).toEqual({})
    expect(fourth.children.icon.children.hat.children.fedora.contents).toEqual([])
    expect(fourth.children.icon.children.hat.children.top.contents[0].blobs).toHaveLength(3)

    const x = await seedTree(source, { root: ids.get('a')!, tree: { x: {} } })
    const staged = await snapshot({ source, root })
    await seedTree(source, { root: ids.get('b')!, tree: { y: {} } })
    await publish(x.get('x')!)
    expect(await rebuilt()).toEqual(staged)

    await publish()
    expect(await rebuilt()).toEqual(await snapshot({ source, root }))
  })

  it('rebuilds alternatives, their ranks, versions, & proxies (FR-024)', { timeout: 120_000 }, async () => {
    const blocks = memoryBlocks()
    let head: CID
    const publish = async () => {
      await stageSpots({ source, address, all: true })
      const ready = await prepare({ source, blocks, address, now })
      if(ready.nothing) throw new Error('Nothing was prepared.')
      const signature = await signUpdate(account, {
        ...ready.typedData,
        message: { ...ready.typedData.message, sequence: BigInt(ready.typedData.message.sequence) },
      })
      head = CID.parse((await commit({ source, blocks, address, plan: ready.plan, signature, now })).cid)
    }
    const rebuilt = () => rebuild({ head, blocks })
    const ids = await seedTree(source, { root, tree: { hat: {} } })
    const hat = ids.get('hat')!
    const hatUuid = (await source.V(hat).values('uuid').next()).value as string
    const put = (cid: string, alternative = true) => putRepresentation({
      source, spot: hat, type: 'image/svg+xml', cid, size: cid.length, now, alternative,
    })
    const alternatives = []
    for(const name of ['a', 'b', 'c', 'd']) alternatives.push(await put(await file(name)))
    const uuids = await Promise.all(alternatives.map(async (id) => (
      (await source.V(id).values('uuid').next()).value as string
    )))
    const order = async () => (await rebuilt()).children.hat.contents.map(({ uuid }) => uuid)

    await publish()
    expect(await rebuilt()).toEqual(await snapshot({ source, root }))
    expect(await order()).toEqual(uuids)

    await put(await file('a v2'), false)
    await publish()
    const versioned = await rebuilt()
    expect(versioned).toEqual(await snapshot({ source, root }))
    const [best] = versioned.children.hat.contents
    expect(best.blobs).toHaveLength(2)
    const older = best.blobs.find(({ previous }) => previous == null)!
    const v2 = best.blobs.find(({ previous }) => previous != null)!
    expect(v2).toEqual(expect.objectContaining({ cid: await file('a v2'), previous: older.uuid }))

    await put(await file('a v3'), false)
    await publish()
    const twice = await rebuilt()
    expect(twice).toEqual(await snapshot({ source, root }))
    expect(twice.children.hat.contents[0].blobs).toHaveLength(3)
    expect(twice.children.hat.contents[0].blobs).toContainEqual(expect.objectContaining({ cid: await file('a v3'), previous: v2.uuid }))

    const cids = new Map(await Promise.all(alternatives.map(async (id, i) => (
      [uuids[i], (await source.V(id).values('cid').next()).value as string] as const
    ))))
    await arrange({ source, spot: hat, order: [uuids[3], uuids[0], uuids[1], uuids[2]] })
    await publish()
    expect(await rebuilt()).toEqual(await snapshot({ source, root }))
    expect(await order()).toEqual([uuids[3], uuids[0], uuids[1], uuids[2]])
    const update = dagCBOR.decode(await blocks.get(head!)) as { spots: CID }
    const [[, hatVersion]] = (await list(update.spots, blocks)).filter(([uuid]) => (
      uuid === hatUuid
    ))
    const { contents } = dagCBOR.decode(await blocks.get(hatVersion)) as { contents: Array<{ uuid: string, target: CID }> }
    expect(contents.map(({ uuid }) => uuid).sort()).toEqual([uuids[0], uuids[3]].sort())
    for(const { uuid, target } of contents) expect(target.toString()).toBe(cids.get(uuid))

    const other = testAccount().address.toLowerCase()
    const { root: theirs } = await seedUser(source, { address: other })
    const { content: target } = await attach(source, { to: theirs, type: 'image/svg+xml', cid: await file('theirs') })
    await attach(source, { to: hat, type: 'image/svg+xml', mounts: target })
    const { content: own } = await attach(source, { to: hat, type: 'image/svg+xml', mounts: alternatives[1] })
    await publish()
    const proxied = await rebuilt()
    expect(proxied).toEqual(await snapshot({ source, root }))
    const uuidOf = async (id: Id) => (await source.V(id).values('uuid').next()).value as string
    const [theirProxy, ownProxy] = proxied.children.hat.contents.slice(-2)
    expect(theirProxy).toEqual(expect.objectContaining({
      blobs: [],
      mounts: [{ target: await uuidOf(target), spot: await uuidOf(theirs), creator: other }],
    }))
    expect(theirProxy).not.toHaveProperty('shows')
    expect(ownProxy.uuid).toBe(await uuidOf(own))
    expect(ownProxy.shows).toEqual(proxied.children.hat.contents.find(({ uuid }) => uuid === uuids[1])!.blobs)
    expect(ownProxy.shows).toHaveLength(1)
  })

  it('throws on a missing block', async () => {
    const head = await cidFor(dagCBOR.encode({ missing: true }))
    await expect(rebuild({ head, blocks: memoryBlocks() }))
    .rejects.toThrow(`Block ${head} not found.`)
  })

  it('throws on a first Update whose root isn’t marked', async () => {
    const blocks = memoryBlocks()
    const uuid = uuidV7()
    const [version] = await encodeSpot({ uuid })
    await blocks.put(version.bytes)
    const head = await signed(blocks, { spots: await build([[uuid, version.cid]], blocks) })
    await expect(rebuild({ head, blocks })).rejects.toThrow(`No root in Update ${head}.`)
  })

  it('folds a Content chain through its holding entry (FR-032)', async () => {
    const blocks = memoryBlocks()
    const cid = CID.parse(await file('x'))
    const blobs = Array.from({ length: 12_000 }, () => (
      { uuid: uuidV7(), cid, size: 1, type: 'text/plain' }
    ))
    const content = uuidV7()
    const links = await encodeContent({ uuid: content, blobs })
    expect(links).toHaveLength(2)
    for(const { bytes } of links) await blocks.put(bytes)
    const head = await holdingUpdate(blocks, { uuid: content, type: 'text/plain', target: links[1].cid })
    const [held] = (await rebuild({ head, blocks })).contents
    expect(held.uuid).toBe(content)
    expect(held.blobs.map(({ uuid }) => uuid)).toEqual(blobs.map(({ uuid }) => uuid).sort())
  })

  it('throws on a holding whose target is another Content', async () => {
    const blocks = memoryBlocks()
    const [held, other] = [uuidV7(), uuidV7()]
    const [version] = await encodeContent({ uuid: other })
    const target = await blocks.put(version.bytes)
    const head = await holdingUpdate(blocks, { uuid: held, type: 'text/plain', target })
    await expect(rebuild({ head, blocks }))
    .rejects.toThrow(`Content version ${target} is ${other}, not ${held}.`)
  })

  it('throws on a holding with no target', async () => {
    const blocks = memoryBlocks()
    const held = uuidV7()
    const head = await holdingUpdate(blocks, { uuid: held, type: 'text/plain' })
    await expect(rebuild({ head, blocks })).rejects.toThrow(`Content ${held} has no target.`)
  })

  describe('a chain mixing', () => {
    const chained = async (second: { by?: ReturnType<typeof testAccount>, device?: string }) => {
      const blocks = memoryBlocks()
      const uuid = uuidV7()
      const [version] = await encodeSpot({ uuid, root: true })
      await blocks.put(version.bytes)
      const spots = await build([[uuid, version.cid]], blocks)
      const device = uuidV7()
      const first = await signed(blocks, { spots, device })
      const head = await signed(blocks, {
        spots, device, sequence: 2, previous: first, ...second,
      })
      return { blocks, first, head, device }
    }

    it('authors throws', async () => {
      const other = testAccount()
      const { blocks, first, head } = await chained({ by: other })
      await expect(rebuild({ head, blocks })).rejects.toThrow(
        `Update ${first} is by ${address}, not ${other.address.toLowerCase()}.`
      )
    })

    it('Devices throws', async () => {
      const device = uuidV7()
      const { blocks, first, head, device: was } = await chained({ device })
      await expect(rebuild({ head, blocks }))
      .rejects.toThrow(`Update ${first} is from Device ${was}, not ${device}.`)
    })
  })
})

describe('rebuilding renames (FR-021)', () => {
  it('rebuilds own renames & mounted links as the graph holds them', { timeout: 120_000 }, async () => {
    const blocks = memoryBlocks()
    let head: CID
    const publish = async () => {
      await stageSpots({ source, address, all: true })
      const ready = await prepare({ source, blocks, address, now })
      if(ready.nothing) throw new Error('Nothing was prepared.')
      const signature = await signUpdate(account, {
        ...ready.typedData,
        message: { ...ready.typedData.message, sequence: BigInt(ready.typedData.message.sequence) },
      })
      head = CID.parse((await commit({ source, blocks, address, plan: ready.plan, signature, now })).cid)
    }
    const rename = (from: string, to: string) => (
      renameSpot({ source, address, path: ['image'], from, to, now })
    )
    const S = '0x5555555555555555555555555555555555555555'
    await seedTree(source, { root, tree: { image: { hat: {} } } })
    const { root: sRoot } = await seedUser(source, { address: S })
    const theirs = await seedTree(source, { root: sRoot, tree: { image: { hatz: {} } } })
    await mount(source, { from: root, to: sRoot })
    await publish()

    await rename('hat', 'cap')
    await rename('hatz', 'hats')
    await publish()
    const rebuilt = await rebuild({ head: head!, blocks })
    expect(rebuilt).toEqual(await snapshot({ source, root }))
    expect(rebuilt.children.image.linked).toEqual([{
      uuid: (await source.V(theirs.get('image')!).outE('CONTAINS').values('uuid').next()).value,
      path: 'hats',
      target: (await source.V(theirs.get('image/hatz')!).values('uuid').next()).value,
      creator: S,
    }])

    await rename('hats', 'caps')
    await publish()
    expect(await rebuild({ head: head!, blocks })).toEqual(await snapshot({ source, root }))
    expect((await rebuild({ head: head!, blocks })).children.image.linked.map(({ path }) => path))
    .toEqual(['caps'])
  })
})

describe('resolving proxies (FR-009, FR-015)', () => {
  type User = { account: ReturnType<typeof testAccount>, address: string, root: Id }
  let blocks: Blocks
  let A: User
  let B: User
  const user = async (): Promise<User> => {
    const account = testAccount()
    const address = account.address.toLowerCase()
    return { account, address, ...await seedUser(source, { address }) }
  }
  // Every user publishes to one store, as they would to IPFS.
  const publishAs = async ({ account, address }: User, ...staged: Array<Id>) => {
    if(staged.length === 0) await stageSpots({ source, address, all: true })
    else await stageSpots({ source, address, ids: staged, staged: true })
    const ready = await prepare({ source, blocks, address, now })
    if(ready.nothing) throw new Error('Nothing was prepared.')
    const signature = await signUpdate(account, {
      ...ready.typedData,
      message: { ...ready.typedData.message, sequence: BigInt(ready.typedData.message.sequence) },
    })
    return CID.parse((await commit({ source, blocks, address, plan: ready.plan, signature, now })).cid)
  }
  const recording = () => {
    const read = new Set<string>()
    return {
      read,
      blocks: { get: (cid: CID) => { read.add(cid.toString()); return blocks.get(cid) } },
    }
  }
  const uuidOf = async (id: Id) => (await source.V(id).values('uuid').next()).value as string
  const known = () => [B.address]
  /** B’s `icon/top`, holding `top.svg`, which A’s `hat` proxies. */
  const proxied = async () => {
    const theirs = await seedTree(source, { root: B.root, tree: { icon: { 'top.svg': { file: await file('v1') } }, other: {} } })
    const mine = await seedTree(source, { root: A.root, tree: { hat: {} } })
    const made = await proxy({ source, spot: mine.get('hat')!, target: theirs.get('icon/top.svg')!, now })
    return { theirs, mine, proxy: made, b: await publishAs(B), a: await publishAs(A) }
  }
  const shownBy = async (head: CID, heads = new Map<string, CID>()) => (
    (await rebuild({ head, blocks, heads })).children.hat.contents[0].shows
  )

  beforeEach(async () => {
    blocks = memoryBlocks()
    A = { account, address, root }
    B = await user()
  })

  it('shows a target’s new version without republishing (US3-3)', { timeout: 120_000 }, async () => {
    const { theirs, a, b } = await proxied()
    const first = await rebuild({ head: a, blocks, heads: new Map([[B.address, b]]) })
    expect(first).toEqual(await snapshot({ source, root: A.root, known: known() }))
    expect(first.children.hat.contents[0].shows).toEqual([expect.objectContaining({ cid: await file('v1') })])

    await putRepresentation({
      source, spot: theirs.get('icon/top')!, type: 'image/svg+xml', cid: await file('v2'), size: 2, now,
    })
    const b2 = await publishAs(B, theirs.get('icon/top')!)
    const rebuilt = await rebuild({ head: a, blocks, heads: new Map([[B.address, b2]]) })
    expect(rebuilt).toEqual(await snapshot({ source, root: A.root, known: known() }))
    expect(rebuilt.children.hat.contents[0].shows!.map(({ cid }) => cid).sort())
    .toEqual([await file('v1'), await file('v2')].sort())
    expect((await source.V().has('User', 'address', A.address).out('USES').values('head').next()).value)
    .toBe(a.toString())
  })

  it('loads only the lookup’s blocks (US3-4)', { timeout: 600_000 }, async () => {
    const names = Array.from({ length: 200 }, (_, i) => `f${String(i).padStart(3, '0')}`)
    const files = Object.fromEntries(await Promise.all(names.map(async (name) => (
      [`${name}.svg`, { file: await file(name) }] as const
    ))))
    const theirs = await seedTree(source, { root: B.root, tree: { wide: files } })
    const mine = await seedTree(source, { root: A.root, tree: { hat: {} } })
    await proxy({ source, spot: mine.get('hat')!, target: theirs.get('wide/f100.svg')!, now })
    await publishAs(B)
    const a = await publishAs(A)
    for(const name of names) {
      await putRepresentation({
        source, spot: theirs.get(`wide/${name}`)!, type: 'image/svg+xml', cid: await file(`${name} v2`), size: 2, now,
      })
    }
    const b2 = await publishAs(B)

    const { read, blocks: recorder } = recording()
    const rebuilt = await rebuild({ head: a, blocks: recorder, heads: new Map([[B.address, b2]]) })
    expect(rebuilt.children.hat.contents[0].shows).toHaveLength(2)

    const versionsFrom = async (from: CID) => {
      const found = []
      for(let at: CID | undefined = from; at;) {
        found.push(at.toString())
        at = (dagCBOR.decode(await blocks.get(at)) as { previous?: CID }).previous
      }
      return found
    }
    const update = dagCBOR.decode(await blocks.get(b2)) as { spots: CID }
    const path = recording()
    const spot = (await get(update.spots, await uuidOf(theirs.get('wide/f100')!), path.blocks))!
    const [{ target }] = (dagCBOR.decode(await blocks.get(spot)) as { contents: Array<{ target: CID }> }).contents
    const expected = [
      ...await versionsFrom(b2), ...path.read, ...await versionsFrom(spot), ...await versionsFrom(target),
    ]
    const own = await reachable(blocks, a)
    expect([...read].filter((cid) => !own.has(cid)).sort()).toEqual([...new Set(expected)].sort())

    const index = recording()
    expect(await list(update.spots, index.blocks)).toHaveLength(200)
    expect(path.read.size).toBeLessThan(index.read.size)
  })

  it('searches when the holding Spot is stale (US3-5)', { timeout: 120_000 }, async () => {
    const { theirs, a } = await proxied()
    await relinkContent({
      source, what: theirs.get('icon/top.svg')!, from: theirs.get('icon/top')!, to: theirs.get('other')!, now,
    })
    const b2 = await publishAs(B)
    const [shown] = (await rebuild({ head: a, blocks, heads: new Map([[B.address, b2]]) })).children.hat.contents
    expect(shown.mounts).toEqual([expect.objectContaining({ spot: await uuidOf(theirs.get('icon/top')!) })])
    expect(shown.shows).toEqual([expect.objectContaining({ cid: await file('v1') })])
  })

  it('follows a proxy of a proxy', { timeout: 120_000 }, async () => {
    const { a, b, proxy: theirs } = await proxied()
    const C = await user()
    const mine = await seedTree(source, { root: C.root, tree: { cap: {} } })
    await proxy({ source, spot: mine.get('cap')!, target: theirs.id, now })
    const c = await publishAs(C)
    const rebuilt = await rebuild({ head: c, blocks, heads: new Map([[A.address, a], [B.address, b]]) })
    expect(rebuilt).toEqual(await snapshot({ source, root: C.root, known: [A.address, B.address] }))
    expect(rebuilt.children.cap.contents[0].shows).toEqual([expect.objectContaining({ cid: await file('v1') })])
  })

  it('leaves a cycle unresolved', async () => {
    const mine = await seedTree(source, { root: A.root, tree: { hat: { 'x.svg': { file: await file('x') } } } })
    const hat = mine.get('hat')!
    const one = await proxy({ source, spot: hat, target: mine.get('hat/x.svg')!, now })
    const two = await proxy({ source, spot: hat, target: one.id, now })
    await source.V(one.id).outE('MOUNT').drop().toList()
    await source.V(one.id).addE('MOUNT').to(__.V(two.id)).property('createdAt', now).toList()
    const rebuilt = await rebuild({ head: await publishAs(A), blocks })
    expect(rebuilt).toEqual(await snapshot({ source, root: A.root }))
    const proxies = rebuilt.children.hat.contents.filter(({ mounts }) => mounts.length > 0)
    expect(proxies).toHaveLength(2)
    for(const each of proxies) expect(each).not.toHaveProperty('shows')
  })

  it('leaves a proxy unresolved without its creator’s head, reading only its own tree', { timeout: 120_000 }, async () => {
    const { a } = await proxied()
    const { read, blocks: recorder } = recording()
    const rebuilt = await rebuild({ head: a, blocks: recorder })
    expect(rebuilt).toEqual(await snapshot({ source, root: A.root }))
    expect(rebuilt.children.hat.contents[0]).not.toHaveProperty('shows')
    const own = await reachable(blocks, a)
    expect([...read].filter((cid) => !own.has(cid))).toEqual([])
  })

  it('leaves a proxy unresolved when its target is gone', { timeout: 120_000 }, async () => {
    const { theirs, a } = await proxied()
    const holding = edgeId((await source.V(theirs.get('icon/top')!).outE('AS').id().next()).value)
    await retire({ source, edge: holding, now })
    const b2 = await publishAs(B, theirs.get('icon/top')!)
    expect(await shownBy(a, new Map([[B.address, b2]]))).toBeUndefined()
  })

  it('throws on a creator’s head by someone else', { timeout: 120_000 }, async () => {
    const { a } = await proxied()
    await expect(rebuild({ head: a, blocks, heads: new Map([[B.address, a]]) }))
    .rejects.toThrow(`Update ${a} is by ${A.address}, not ${B.address}.`)
  })

  it('searches for a target whose proxy names no holding Spot', async () => {
    const other = testAccount()
    const [target, held] = [uuidV7(), uuidV7()]
    const blob = { uuid: uuidV7(), cid: CID.parse(await file('x')), size: 1, type: 'text/plain' }
    const [version] = await encodeContent({ uuid: target, blobs: [blob] })
    const spot = uuidV7()
    const [theirs] = await encodeSpot({
      uuid: spot, root: true, contents: [{ uuid: target, type: 'text/plain', target: await blocks.put(version.bytes) }],
    })
    await blocks.put(theirs.bytes)
    const b = await signed(blocks, { spots: await build([[spot, theirs.cid]], blocks), by: other })
    const [proxy] = await encodeContent({ uuid: held, mounts: [{ target, creator: other.address.toLowerCase() }] })
    const a = await holdingUpdate(blocks, { uuid: held, type: 'text/plain', target: await blocks.put(proxy.bytes) })
    const [shown] = (await rebuild({ head: a, blocks, heads: new Map([[other.address.toLowerCase(), b]]) })).contents
    expect(shown.shows).toEqual([{ uuid: blob.uuid, cid: blob.cid.toString(), size: 1 }])
  })

  it('throws on a proxy of two targets', async () => {
    const uuid = uuidV7()
    const [version] = await encodeContent({ uuid, mounts: [{ target: uuidV7() }, { target: uuidV7() }] })
    const target = await blocks.put(version.bytes)
    const head = await holdingUpdate(blocks, { uuid, type: 'text/plain', target })
    await expect(rebuild({ head, blocks })).rejects.toThrow(`Content ${uuid} mounts 2 targets.`)
  })
})

describe('publishedReader (R5)', () => {
  let blocks: Blocks
  const publish = async () => {
    await stageSpots({ source, address, all: true })
    const ready = await prepare({ source, blocks, address, now })
    if(ready.nothing) throw new Error('Nothing was prepared.')
    const signature = await signUpdate(account, {
      ...ready.typedData,
      message: { ...ready.typedData.message, sequence: BigInt(ready.typedData.message.sequence) },
    })
    return CID.parse((await commit({ source, blocks, address, plan: ready.plan, signature, now })).cid)
  }
  const recording = () => {
    const read: Array<string> = []
    return {
      read,
      blocks: { get: (cid: CID) => { read.push(cid.toString()); return blocks.get(cid) } },
    }
  }
  const node = ({ contents, mounts, linked }: Tree | Folded) => ({ contents, mounts, linked })
  const spotsAt = async (reader: ReturnType<typeof publishedReader>, path: Array<string>) => {
    const found = await reader.at(path)
    if('missing' in found) throw new Error(`${path.join('/')} is missing at ${found.missing}.`)
    return found.spots
  }

  beforeEach(() => {
    blocks = memoryBlocks()
  })

  it('reads the Spots on a path, & their children, as rebuild() does', { timeout: 120_000 }, async () => {
    await seedTree(source, {
      root,
      tree: { icon: { hat: { 'top.svg': { file: await file('top') }, 'cap.svg': { file: await file('cap') } } }, a: { s: {} } },
    })
    const head = await publish()
    const rebuilt = await rebuild({ head, blocks })
    const reader = publishedReader({ head, blocks })
    const [top, icon, hat] = await spotsAt(reader, ['icon', 'hat'])
    expect(node(top)).toEqual(node(rebuilt))
    expect(node(icon)).toEqual(node(rebuilt.children.icon))
    expect(node(hat)).toEqual(node(rebuilt.children.icon.children.hat))
    expect(top.contains.map(({ path }) => path).sort()).toEqual(Object.keys(rebuilt.children).sort())
    for(const entry of hat.contains) {
      expect(node(await reader.childOf(entry))).toEqual(node(rebuilt.children.icon.children.hat.children[entry.path]))
    }
    expect(await spotsAt(reader, [])).toEqual([top])
  })

  it.each([[['nope'], 0], [['icon', 'nope'], 1], [['icon', 'hat', 'top', 'deeper'], 3]])(
    'gives where %j leaves the tree',
    { timeout: 60_000 },
    async (path, missing) => {
      await seedTree(source, { root, tree: { icon: { hat: { 'top.svg': { file: await file('top') } } } } })
      expect(await publishedReader({ head: await publish(), blocks }).at(path)).toEqual({ missing })
    },
  )

  it('reads nothing again for a path it has read', { timeout: 60_000 }, async () => {
    await seedTree(source, { root, tree: { icon: { hat: { 'top.svg': { file: await file('top') } } } } })
    const head = await publish()
    const { read, blocks: recorder } = recording()
    const reader = publishedReader({ head, blocks: recorder })
    await reader.at(['icon', 'hat'])
    const first = read.length
    await reader.at(['icon', 'hat'])
    expect(read).toHaveLength(first)
  })

  it('lists each Update’s index once, for every reader of its chain', { timeout: 120_000 }, async () => {
    await seedTree(source, { root, tree: { icon: {} } })
    const first = await publish()
    await seedTree(source, { root, tree: { more: {} } })
    const second = await publish()
    await publishedReader({ head: first, blocks }).at(['icon'])
    const { read, blocks: recorder } = recording()
    await publishedReader({ head: second, blocks: recorder }).at(['icon'])
    const { spots } = dagCBOR.decode(await blocks.get(first)) as { spots: CID }
    expect(read).not.toContain(spots.toString())
  })

  it('folds only the path & its children, never deeper', { timeout: 60_000 }, async () => {
    await seedTree(source, { root, tree: { a: { b: { c: { 'd.txt': { file: await file('d') } } } } } })
    const head = await publish()
    const { read, blocks: recorder } = recording()
    const reader = publishedReader({ head, blocks: recorder })
    const [, a] = await spotsAt(reader, ['a'])
    for(const entry of a.contains) await reader.childOf(entry)
    const [, , b] = await spotsAt(publishedReader({ head, blocks }), ['a', 'b'])
    expect(b.contains).toHaveLength(1)
    expect(read).not.toContain(b.contains[0].target.toString())
  })
})
