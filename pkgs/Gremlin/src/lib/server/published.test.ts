import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import * as dagCBOR from '@ipld/dag-cbor'
import { v7 as uuidV7 } from 'uuid'
import { hexToBytes } from 'viem'
import { CID } from 'multiformats/cid'
import { build } from '#lib/mst.js'
import {
  cidFor, encodeContent, encodeSpot, encodeUpdate, typedDataFor, type Signed,
} from '#lib/updates.js'
import { proxy, putRepresentation } from '#lib/server/edits.js'
import { commit, prepare } from '#lib/server/publish.js'
import { recordUpdate } from '#lib/server/received.js'
import {
  deviceOf, headOf, publishedAt, publishedVersionsAt, type Conglomeration, type PublishedListing,
} from '#lib/server/published.js'
import { stageSpots } from '#lib/server/staging.js'
import {
  memoryBlocks, mount, mountLink, seedTree, seedUser, signUpdate, testAccount,
  transaction, type Id,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']
type Blocks = ReturnType<typeof memoryBlocks>
type User = { account: ReturnType<typeof testAccount>, address: string, root: Id }

let source: Source
let rollback: () => Promise<void>
let blocks: Blocks
let A: User
let ticks = 0
const now = new Date().toISOString()
/**
 * A later time for each publish, so Updates have an order by
 * `createdAt`, & a Device a received Update makes is newer than the
 * one `prepare()` signs with.
 */
const tick = () => new Date(Date.parse(now) + ++ticks * 1000).toISOString()

const file = async (n: string) => (await cidFor(dagCBOR.encode({ file: n }))).toString()
const user = async (): Promise<User> => {
  const account = testAccount()
  const address = account.address.toLowerCase()
  return { account, address, ...await seedUser(source, { address }) }
}
const publishAs = async ({ account, address }: User, ...staged: Array<Id>) => {
  if(staged.length === 0) await stageSpots({ source, address, all: true })
  else await stageSpots({ source, address, ids: staged, staged: true })
  const at = tick()
  const ready = await prepare({ source, blocks, address, now: at })
  if(ready.nothing) throw new Error('Nothing was prepared.')
  const signature = await signUpdate(account, {
    ...ready.typedData,
    message: { ...ready.typedData.message, sequence: BigInt(ready.typedData.message.sequence) },
  })
  return CID.parse((await commit({ source, blocks, address, plan: ready.plan, signature, now: at })).cid)
}
/** The user’s Devices, oldest first: the first is the one `prepare()` signs with. */
const devicesOf = async ({ address }: User) => (
  await source.V().has('User', 'address', address).out('USES')
  .order().by('createdAt').values('uuid').toList()
) as Array<string>
/** A Device older than the user’s others, so `prepare()` signs with it next. */
const newDevice = async ({ address }: User) => {
  const uuid = uuidV7()
  await (
    source.V().has('User', 'address', address).as('user')
    .addV('Device').property('uuid', uuid).property('createdAt', '2000-01-01T00:00:00.000Z')
    .addE('USES').from_('user')
    .toList()
  )
  return uuid
}
/** A published tree: a string is a file, a Spot holding one text Content. */
type Published = { [name: string]: Published | string }
const put = async (links: Array<{ bytes: Uint8Array, cid: CID }>) => {
  for(const { bytes } of links) await blocks.put(bytes)
  return links.at(-1)!.cid
}
const encodeTree = async (uuid: string, tree: Published, root = false): Promise<CID> => {
  const contains = []
  for(const [path, sub] of Object.entries(tree)) {
    const child = uuidV7()
    let target: CID
    if(typeof sub === 'string') {
      const content = uuidV7()
      const held = await put(await encodeContent({
        uuid: content, blobs: [{ uuid: uuidV7(), cid: CID.parse(sub), size: 1, type: 'text/plain' }],
      }))
      target = await put(await encodeSpot({ uuid: child, contents: [{ uuid: content, type: 'text/plain', target: held }] }))
    } else {
      target = await encodeTree(child, sub)
    }
    contains.push({ uuid: uuidV7(), path, target })
  }
  return put(await encodeSpot({ uuid, ...(root ? { root: true as const } : {}), contains }))
}
/** Records `tree` as the first Update from another of `user`’s devices, as another site would send it. */
const fromDevice = async ({ account, address }: User, device: string, tree: Published) => {
  const root = uuidV7()
  const fields: Signed = {
    author: address, device, sequence: 1, spots: await build([[root, await encodeTree(root, tree, true)]], blocks),
  }
  const at = tick()
  const { bytes } = await encodeUpdate({
    ...fields, signature: hexToBytes(await account.signTypedData(typedDataFor(fields))), createdAt: at,
  })
  const cid = await blocks.put(bytes)
  await recordUpdate({ source, blocks, cid: cid.toString(), now: at, via: 'record' })
  return cid
}
const uuidOf = async (id: Id) => (await source.V(id).values('uuid').next()).value as string
const read = (args: { author: string, device?: string, path: Array<string> }) => (
  publishedAt({ source, blocks, ...args })
)
const listed = async (args: Parameters<typeof read>[0]) => {
  const result = await read(args)
  if('missing' in result || 'conglomeration' in result) {
    throw new Error(`Expected a listing, got ${JSON.stringify(result)}.`)
  }
  return result
}
const cids = ({ contents }: Pick<PublishedListing, 'contents'>) => contents.map(({ cid }) => cid)
const named = <T extends { name: string }>(children: Array<T>, name: string) => (
  children.find((child) => child.name === name)!
)

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  blocks = memoryBlocks()
  A = await user()
})

afterEach(async () => {
  await rollback()
})

describe('headOf (R4)', () => {
  it('gives the latest of a device’s published Updates', { timeout: 60_000 }, async () => {
    const ids = await seedTree(source, { root: A.root, tree: { docs: { 'a.txt': { file: await file('a') } } } })
    let last = await publishAs(A)
    for(const n of ['b', 'c']) {
      await putRepresentation({ source, spot: ids.get('docs/a')!, type: 'text/plain', cid: await file(n), size: 1, now })
      last = await publishAs(A, ids.get('docs/a')!)
    }
    const [device] = await devicesOf(A)
    expect(await headOf({ source, author: A.address, device })).toEqual(last)
  })

  it('doesn’t need the Device’s own `head`, which received Updates never set', { timeout: 60_000 }, async () => {
    await seedTree(source, { root: A.root, tree: { docs: {} } })
    const published = await publishAs(A)
    await source.V().has('User', 'address', A.address).out('USES').properties('head').drop().toList()
    const [device] = await devicesOf(A)
    expect(await headOf({ source, author: A.address, device })).toEqual(published)
  })

  it('keeps two Devices apart, & gives nothing for one with no Updates', { timeout: 60_000 }, async () => {
    await seedTree(source, { root: A.root, tree: { docs: {} } })
    const first = await publishAs(A)
    const [older] = await devicesOf(A)
    const other = await newDevice(A)
    expect(await headOf({ source, author: A.address, device: other })).toBeUndefined()
    await seedTree(source, { root: A.root, tree: { more: {} } })
    const second = await publishAs(A)
    expect(await headOf({ source, author: A.address, device: older })).toEqual(first)
    expect(await headOf({ source, author: A.address, device: other })).toEqual(second)
  })
})

describe('publishedAt (FR-010–FR-018, R10)', () => {
  let ids: Map<string, Id>
  let device: string
  beforeEach(async () => {
    ids = await seedTree(source, {
      root: A.root,
      tree: { docs: { notes: { 'todo.txt': { file: await file('todo') } }, 'readme.txt': { file: await file('readme') } } },
    })
    await publishAs(A)
    ;[device] = await devicesOf(A)
  }, 60_000)

  it('lists a published folder', { timeout: 60_000 }, async () => {
    const listing = await listed({ author: A.address, device, path: ['docs'] })
    expect(listing.head).toBe((await headOf({ source, author: A.address, device }))!.toString())
    expect(listing.layers).toEqual([await uuidOf(ids.get('docs')!)])
    expect(listing.own).toBeNull()
    expect(listing.contents).toEqual([])
    expect(listing.children.map(({ name }) => name)).toEqual(['notes', 'readme'])
    expect(named(listing.children, 'notes')).toMatchObject({ container: true, childCount: 1, contents: [] })
    expect(named(listing.children, 'readme')).toMatchObject({ container: false, childCount: 0 })
    expect(cids(named(listing.children, 'readme'))).toEqual([await file('readme')])
    expect(listing.mounts).toEqual([])
    expect(listing.unresolved).toEqual([])
  })

  it('lists a file’s own Contents at its path', { timeout: 60_000 }, async () => {
    const listing = await listed({ author: A.address, device, path: ['docs', 'readme'] })
    expect(listing.contents).toEqual([expect.objectContaining({
      type: 'text/plain', cid: await file('readme'), size: 1, versions: 1,
      spot: await uuidOf(ids.get('docs/readme')!),
    })])
    expect(listing.children).toEqual([])
  })

  it('reads an uppercase author as its lowercase self', async () => {
    const upper = `0x${A.address.slice(2).toUpperCase()}`
    expect(await read({ author: upper, device, path: ['docs'] }))
    .toEqual(await read({ author: A.address, device, path: ['docs'] }))
  })

  it('reports an address that never published', async () => {
    expect(await read({ author: testAccount().address.toLowerCase(), device, path: [] }))
    .toEqual({ missing: 'author' })
  })

  it('reports a Device of the author’s with nothing published', async () => {
    const other = await newDevice(A)
    expect(await read({ author: A.address, device: other, path: [] })).toEqual({ missing: 'updates' })
  })

  it.each([
    [['docs', 'nope'], ['docs']],
    [['nope'], []],
    [['docs', 'notes', 'todo', 'deeper'], ['docs', 'notes', 'todo']],
  ])('reports %j missing, with the nearest folder %j', async (path, nearest) => {
    expect(await read({ author: A.address, device, path })).toEqual({ missing: 'path', nearest })
  })

  it('shows what was published, not what’s been changed since (FR-011)', { timeout: 60_000 }, async () => {
    const at = { author: A.address, device, path: ['docs', 'readme'] }
    await putRepresentation({ source, spot: ids.get('docs/readme')!, type: 'text/plain', cid: await file('draft'), size: 1, now })
    expect(cids(await listed(at))).toEqual([await file('readme')])
    await publishAs(A, ids.get('docs/readme')!)
    expect(cids(await listed(at))).toEqual([await file('draft')])
    expect((await listed(at)).contents[0].versions).toBe(2)
  })

  it('lists two representations in rank order', { timeout: 60_000 }, async () => {
    await putRepresentation({
      source, spot: ids.get('docs/readme')!, type: 'text/markdown', cid: await file('md'), size: 1, now, alternative: true,
    })
    await publishAs(A, ids.get('docs/readme')!)
    const { contents } = await listed({ author: A.address, device, path: ['docs', 'readme'] })
    expect(contents.map(({ type }) => type)).toEqual(['text/plain', 'text/markdown'])
  })

  it('lists mounts of other trees without merging them in (FR-018)', { timeout: 60_000 }, async () => {
    const B = await user()
    const theirs = await seedTree(source, { root: B.root, tree: { pics: { 'cat.png': { file: await file('cat') } } } })
    await publishAs(B)
    await mount(source, { from: ids.get('docs')!, to: B.root, order: 1 })
    const link = (await source.V(B.root).outE('CONTAINS').values('uuid').next()).value as string
    await mountLink(source, {
      from: ids.get('docs')!, to: theirs.get('pics')!, uuid: link, path: 'kittens', parent: await uuidOf(B.root),
    })
    await publishAs(A, ids.get('docs')!)
    const listing = await listed({ author: A.address, device, path: ['docs'] })
    expect(listing.mounts).toEqual(expect.arrayContaining([
      { target: await uuidOf(B.root), creator: B.address },
      { name: 'kittens', target: await uuidOf(theirs.get('pics')!), creator: B.address },
    ]))
    expect(listing.mounts).toHaveLength(2)
    expect(listing.children.map(({ name }) => name)).toEqual(['notes', 'readme'])
  })

  it('shows a proxy’s target once its creator has published, & lists it unresolved before', { timeout: 60_000 }, async () => {
    const B = await user()
    const theirs = await seedTree(source, { root: B.root, tree: { 'cat.png': { file: await file('cat') } } })
    const made = await proxy({ source, spot: ids.get('docs/readme')!, target: theirs.get('cat.png')!, now })
    await publishAs(A, ids.get('docs/readme')!)
    const at = { author: A.address, device, path: ['docs', 'readme'] }
    const before = await listed(at)
    expect(before.contents.map(({ uuid }) => uuid)).not.toContain(made.uuid)
    expect(before.unresolved).toEqual([{
      uuid: made.uuid, type: 'image/png', target: await uuidOf(theirs.get('cat.png')!), creator: B.address,
    }])
    await publishAs(B)
    const after = await listed(at)
    expect(after.contents.find(({ uuid }) => uuid === made.uuid)?.cid).toBe(await file('cat'))
    expect(after.unresolved).toEqual([])
  })
})

describe('publishedAt from a uuid (017 R6)', () => {
  let ids: Map<string, Id>
  let device: string
  let guide: string
  beforeEach(async () => {
    ids = await seedTree(source, {
      root: A.root,
      tree: { docs: { guide: { 'intro.txt': { file: await file('intro') } } } },
    })
    await publishAs(A)
    ;[device] = await devicesOf(A)
    guide = await uuidOf(ids.get('docs/guide')!)
  }, 60_000)

  it('lists what the full path lists, with or without a device', { timeout: 60_000 }, async () => {
    for(const at of [{ author: A.address }, { author: A.address, device }]) {
      expect(await publishedAt({ source, blocks, ...at, path: ['intro'], from: guide }))
      .toEqual(await read({ ...at, path: ['docs', 'guide', 'intro'] }))
    }
  })

  it('lists the Spot itself for an empty path', { timeout: 60_000 }, async () => {
    expect(await publishedAt({ source, blocks, author: A.address, device, path: [], from: guide }))
    .toEqual(await read({ author: A.address, device, path: ['docs', 'guide'] }))
  })

  it('finds a republished Spot by the index', { timeout: 60_000 }, async () => {
    await putRepresentation({ source, spot: ids.get('docs/guide/intro')!, type: 'text/plain', cid: await file('2'), size: 1, now })
    await publishAs(A, ids.get('docs/guide/intro')!)
    const from = await uuidOf(ids.get('docs/guide/intro')!)
    const listing = await publishedAt({ source, blocks, author: A.address, device, path: [], from })
    expect(listing).toEqual(await read({ author: A.address, device, path: ['docs', 'guide', 'intro'] }))
    expect(cids(listing as PublishedListing)).toEqual([await file('2')])
  })

  it('reports a uuid the tree hasn’t got', async () => {
    const from = uuidV7()
    expect(await publishedAt({ source, blocks, author: A.address, device, path: [], from }))
    .toEqual({ missing: 'spot' })
    expect(await publishedAt({ source, blocks, author: A.address, path: [], from }))
    .toEqual({ missing: 'spot' })
  })

  it('gives the versions it gives by full path', { timeout: 60_000 }, async () => {
    const { contents: [content] } = await listed({ author: A.address, device, path: ['docs', 'guide', 'intro'] })
    const at = { source, blocks, author: A.address, device, content: content.uuid }
    const versions = await publishedVersionsAt({ ...at, path: ['intro'], from: guide })
    expect(versions).toEqual(await publishedVersionsAt({ ...at, path: ['docs', 'guide', 'intro'] }))
    expect(versions).toHaveLength(1)
  })
})

describe('publishedVersionsAt (R7)', () => {
  it('gives a file’s published versions, newest first', { timeout: 60_000 }, async () => {
    const ids = await seedTree(source, { root: A.root, tree: { 'a.txt': { file: await file('1') } } })
    await publishAs(A)
    for(const n of ['2', '3']) {
      await putRepresentation({ source, spot: ids.get('a')!, type: 'text/plain', cid: await file(n), size: 1, now })
      await publishAs(A, ids.get('a')!)
    }
    const [device] = await devicesOf(A)
    const { contents: [content] } = await listed({ author: A.address, device, path: ['a'] })
    const at = { source, blocks, author: A.address, device }
    const versions = await publishedVersionsAt({ ...at, path: ['a'], content: content.uuid })
    expect(versions.map(({ cid }) => cid)).toEqual(await Promise.all(['3', '2', '1'].map(file)))
    expect(versions.map(({ current }) => current)).toEqual([true, false, false])
    expect(versions.every(({ published, authors }) => published && authors[0] === A.address)).toBe(true)
    expect(await publishedVersionsAt({ ...at, path: ['a'], content: uuidV7() })).toEqual([])
    expect(await publishedVersionsAt({ ...at, path: ['nope'], content: content.uuid })).toEqual([])
    expect(await publishedVersionsAt({ ...at, device: uuidV7(), path: ['a'], content: content.uuid })).toEqual([])
  })
})

describe('deviceOf (R9)', () => {
  it('gives the signing Device, & whether it has published', { timeout: 60_000 }, async () => {
    const [device] = await devicesOf(A)
    expect(await deviceOf({ source, address: A.address })).toEqual({ device, published: false })
    await seedTree(source, { root: A.root, tree: { docs: {} } })
    await publishAs(A)
    expect(await deviceOf({ source, address: A.address })).toEqual({ device, published: true })
  })
})

describe('a conglomeration (US6, FR-020–FR-022, R13)', () => {
  let ids: Map<string, Id>
  let first: string
  let second: string
  beforeEach(async () => {
    ids = await seedTree(source, {
      root: A.root,
      tree: { docs: { 'a.txt': { file: await file('a') }, 'same.txt': { file: await file('same-1') }, shared: {} } },
    })
    await publishAs(A)
    ;[first] = await devicesOf(A)
    second = uuidV7()
    await fromDevice(A, second, {
      docs: { a: await file('a'), b: await file('b'), notes: { c: await file('c') }, same: await file('same-2'), shared: {} },
    })
  }, 120_000)

  const conglomeration = async (args: { device?: string, path: Array<string> }) => {
    const result = await read({ author: A.address, ...args })
    if(!('conglomeration' in result)) throw new Error(`Expected a conglomeration, got ${JSON.stringify(result)}.`)
    return result as Conglomeration
  }
  const devicesWith = (child: Conglomeration['children'][number]) => child.contents.map(({ device }) => device)

  it('lists every device’s files, each with its device, newest device first', { timeout: 60_000 }, async () => {
    const result = await conglomeration({ path: ['docs'] })
    expect(result.devices.map(({ device }) => device)).toEqual([second, first])
    for(const { device, head, at } of result.devices) {
      expect((await headOf({ source, author: A.address, device }))!.toString()).toBe(head)
      expect(Date.parse(at)).toBeGreaterThan(Date.parse(now))
    }
    expect(result).not.toHaveProperty('unknown')
    expect(devicesWith(named(result.children, 'a'))).toEqual([second, first])
    expect(devicesWith(named(result.children, 'b'))).toEqual([second])
    expect(named(result.children, 'b').contents.map(({ cid }) => cid)).toEqual([await file('b')])
  })

  it('lists a folder once, naming the devices that have it (US6-3)', { timeout: 60_000 }, async () => {
    const { children } = await conglomeration({ path: ['docs'] })
    expect(children.map(({ name }) => name)).toEqual(['a', 'b', 'notes', 'same', 'shared'])
    expect(named(children, 'notes').devices).toEqual([second])
    expect(named(children, 'shared').devices).toEqual([second, first])
  })

  it('lists a same-named file once per device', { timeout: 60_000 }, async () => {
    const same = named((await conglomeration({ path: ['docs'] })).children, 'same')
    expect(same.contents.map(({ device, cid }) => [device, cid])).toEqual([
      [second, await file('same-2')], [first, await file('same-1')],
    ])
    const { contents } = await conglomeration({ path: ['docs', 'same'] })
    expect(contents.map(({ device }) => device)).toEqual([second, first])
  })

  it('gives the same for a device the author doesn’t have, naming it', { timeout: 60_000 }, async () => {
    const stranger = uuidV7()
    const { unknown, ...rest } = await conglomeration({ device: stranger, path: ['docs'] })
    expect(unknown).toBe(stranger)
    expect(rest).toEqual(await conglomeration({ path: ['docs'] }))
  })

  it('reports a path no device has, with the nearest any has', async () => {
    expect(await read({ author: A.address, path: ['docs', 'notes', 'nope'] }))
    .toEqual({ missing: 'path', nearest: ['docs', 'notes'] })
  })

  it('reports a device of the author’s with no Updates as such, not as a conglomeration', async () => {
    const third = await newDevice(A)
    expect(await read({ author: A.address, device: third, path: ['docs'] })).toEqual({ missing: 'updates' })
  })

  it('reports an author with no published device', async () => {
    const B = await user()
    expect(await read({ author: B.address, path: [] })).toEqual({ missing: 'updates' })
  })

  it('lists a mount with its device', { timeout: 60_000 }, async () => {
    const B = await user()
    await seedTree(source, { root: B.root, tree: { pics: {} } })
    await publishAs(B)
    await mount(source, { from: ids.get('docs')!, to: B.root, order: 1 })
    await publishAs(A, ids.get('docs')!)
    const { mounts } = await conglomeration({ path: ['docs'] })
    expect(mounts).toEqual([{ target: await uuidOf(B.root), creator: B.address, device: first }])
  })
})

describe('errors from published reads (Constitution III)', () => {
  let device: string
  beforeEach(async () => {
    await seedTree(source, { root: A.root, tree: { docs: { 'a.txt': { file: await file('a') } } } })
    await publishAs(A)
    ;[device] = await devicesOf(A)
  }, 60_000)

  const timingOut = () => ({
    get: async (cid: CID): Promise<Uint8Array> => {
      throw Object.assign(new Error(`Block ${cid} timed out.`), { name: 'TimeoutError' })
    },
  })

  it('rejects with 504 when a block can’t be fetched', async () => {
    await expect(publishedAt({ source, blocks: timingOut(), author: A.address, device, path: ['docs'] }))
    .rejects.toMatchObject({ status: 504, body: { message: expect.stringMatching(/^Fetching block \S+ failed: /) } })
  })

  it('rejects a conglomeration with 504 when a device’s block can’t be fetched', async () => {
    await expect(publishedAt({ source, blocks: timingOut(), author: A.address, path: ['docs'] }))
    .rejects.toMatchObject({ status: 504 })
  })

  it('rejects with 500 when the device’s head is by someone else', { timeout: 60_000 }, async () => {
    const B = await user()
    await seedTree(source, { root: B.root, tree: { docs: {} } })
    const theirs = await publishAs(B)
    await (
      source.V().has('User', 'address', A.address).out('USES').has('Device', 'uuid', device)
      .out('COMMITS').out('SPANS').property('cid', theirs.toString())
      .toList()
    )
    const message = `Update ${theirs} is by ${B.address}, not ${A.address}.`
    await expect(publishedAt({ source, blocks, author: A.address, device, path: ['docs'] }))
    .rejects.toMatchObject({ status: 500, body: { message } })
    await expect(publishedAt({ source, blocks, author: A.address, path: ['docs'] }))
    .rejects.toMatchObject({ status: 500, body: { message } })
    await expect(publishedVersionsAt({ source, blocks, author: A.address, device, path: ['docs', 'a'], content: uuidV7() }))
    .rejects.toMatchObject({ status: 500, body: { message } })
  })
})
