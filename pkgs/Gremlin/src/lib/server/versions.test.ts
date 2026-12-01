import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import { isHttpError } from '@sveltejs/kit'
import { putRepresentation } from '#lib/server/edits.js'
import { versionsAt, versionsOf } from '#lib/server/versions.js'
import {
  attach, mount, seedTree, seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

const { statics: __ } = gremlin.process
type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let a: string
let b: string
let aRoot: Id
let bRoot: Id
let spots: Map<string, Id>
const svg = { type: 'image/svg+xml', size: 1 }
const times = ['2026-11-01T00:00:00.000Z', '2026-11-02T00:00:00.000Z', '2026-11-03T00:00:00.000Z']

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  ;[a, b] = [testAccount().address.toLowerCase(), testAccount().address.toLowerCase()]
  ;({ root: aRoot } = await seedUser(source, { address: a }))
  ;({ root: bRoot } = await seedUser(source, { address: b }))
  spots = await seedTree(source, {
    root: aRoot, tree: { image: { hat: {} }, '帽子 🎩': { été: {} } },
  })
})

afterEach(async () => {
  await rollback()
})

const publish = (content: Id) => (
  source.V(content).outE('IS').property('published', '["p"]').toList()
)
const put = (spot: Id, cid: string, now = times[0], size = 1) => (
  putRepresentation({ source, spot, ...svg, size, cid, now })
)
/** A Content at `image/hat` with versions `cids`, all but the last published. */
const chain = async (cids: Array<string>) => {
  const hat = spots.get('image/hat')!
  let content: Id | undefined
  for(const [n, cid] of cids.entries()) {
    content = await put(hat, cid, times[n], n + 1)
    if(n < cids.length - 1) await publish(content)
  }
  return content!
}
const shape = (rows: Awaited<ReturnType<typeof versionsOf>>) => (
  rows.map(({ cid, current, published }) => ({ cid, current, published }))
)

describe('versionsOf (FR-013)', () => {
  it('gives one row for one version', async () => {
    const content = await chain(['bafyV1'])
    expect(await versionsOf({ source, content })).toEqual([{
      cid: 'bafyV1', size: 1, createdAt: times[0], current: true, published: false, authors: [a],
    }])
  })

  it('marks a published lone version published', async () => {
    const content = await chain(['bafyV1'])
    await publish(content)
    expect(shape(await versionsOf({ source, content })))
    .toEqual([{ cid: 'bafyV1', current: true, published: true }])
  })

  it('gives a chain newest first, only the newest current', async () => {
    const content = await chain(['bafyV1', 'bafyV2', 'bafyV3'])
    const rows = await versionsOf({ source, content })
    expect(shape(rows)).toEqual([
      { cid: 'bafyV3', current: true, published: false },
      { cid: 'bafyV2', current: false, published: true },
      { cid: 'bafyV1', current: false, published: true },
    ])
    expect(rows.map(({ size, createdAt }) => [size, createdAt]))
    .toEqual([[3, times[2]], [2, times[1]], [1, times[0]]])
  })

  it('gives one row for an unpublished version that’s been overwritten', async () => {
    const hat = spots.get('image/hat')!
    const content = await put(hat, 'bafyV1')
    await put(hat, 'bafyV1b', times[1])
    expect(shape(await versionsOf({ source, content })))
    .toEqual([{ cid: 'bafyV1b', current: true, published: false }])
  })

  it('gives a proxy its target’s versions, by its target’s author', async () => {
    const target = await chain(['bafyV1', 'bafyV2'])
    const bHat = (await seedTree(source, { root: bRoot, tree: { hat: {} } })).get('hat')!
    const { content: proxy } = await attach(source, { to: bHat, type: svg.type, mounts: target })
    const rows = await versionsOf({ source, content: proxy })
    expect(shape(rows).map(({ cid }) => cid)).toEqual(['bafyV2', 'bafyV1'])
    expect(rows.every(({ authors }) => authors.length === 1 && authors[0] === a)).toBe(true)
  })

  it('throws on a branch, two Blobs naming the same previous', async () => {
    const content = await chain(['bafyV1', 'bafyV2'])
    const [old, newest] = await Promise.all(['bafyV1', 'bafyV2'].map(async (cid) => (
      (await source.V(content).out('IS').has('cid', cid).id().next()).value as Id
    )))
    await (
      source.V(content).as('c')
      .addV('Blob').property('cid', 'bafyFork').property('size', 1).as('fork')
      .addE('IS').from_('c').property('uuid', '00000000-0000-7000-8000-000000000000')
      .select('fork').addE('PREVIOUS').to(__.V(old))
      .select('fork').addE('PREVIOUS').from_(__.V(newest))
      .toList()
    )
    await expect(versionsOf({ source, content })).rejects.toThrow(/branch/i)
  })

  it('throws on Blobs the chain doesn’t reach', async () => {
    const content = await chain(['bafyV1', 'bafyV2'])
    const stray = async (cid: string, uuid: string) => (
      (await (
        source.V(content).as('c')
        .addV('Blob').property('cid', cid).property('size', 1).as('blob')
        .addE('IS').from_('c').property('uuid', uuid)
        .select('blob').id()
        .next()
      )).value as Id
    )
    const one = await stray('bafyStray1', '00000000-0000-7000-8000-000000000001')
    const two = await stray('bafyStray2', '00000000-0000-7000-8000-000000000002')
    await source.V(one).addE('PREVIOUS').to(__.V(two)).toList()
    await source.V(two).addE('PREVIOUS').to(__.V(one)).toList()
    await expect(versionsOf({ source, content })).rejects.toThrow(/reach/i)
  })

  it('throws on a Content with no current Blob', async () => {
    const content = await chain(['bafyV1'])
    const [only] = await source.V(content).out('IS').id().toList()
    await source.V(only).addE('PREVIOUS').to(__.V(only)).toList()
    await expect(versionsOf({ source, content })).rejects.toThrow(/current/i)
  })
})

describe('versionsAt (FR-016)', () => {
  const uuidOf = async (content: Id) => (
    (await source.V(content).values('uuid').next()).value as string
  )

  it('finds a Content by uuid at a path', async () => {
    const content = await chain(['bafyV1', 'bafyV2'])
    const rows = await versionsAt({
      source, from: source.V(aRoot), path: ['image', 'hat'], content: await uuidOf(content),
    })
    expect(rows.map(({ cid }) => cid)).toEqual(['bafyV2', 'bafyV1'])
  })

  it('finds a Content under a Unicode path', async () => {
    const content = await put(spots.get('帽子 🎩/été')!, 'bafyU')
    const rows = await versionsAt({
      source, from: source.V(aRoot), path: ['帽子 🎩', 'été'], content: await uuidOf(content),
    })
    expect(rows.map(({ cid }) => cid)).toEqual(['bafyU'])
  })

  it('finds a Content at the root path, ignoring empty segments', async () => {
    const content = await put(aRoot, 'bafyRoot')
    const uuid = await uuidOf(content)
    for(const path of [[], ['']]) {
      expect((await versionsAt({ source, from: source.V(aRoot), path, content: uuid })).map(({ cid }) => cid))
      .toEqual(['bafyRoot'])
    }
  })

  it('finds a Content seen only through a mounted layer', async () => {
    const content = await chain(['bafyV1'])
    await mount(source, { from: bRoot, to: aRoot })
    const rows = await versionsAt({
      source, from: source.V(bRoot), path: ['image', 'hat'], content: await uuidOf(content),
    })
    expect(rows.map(({ cid, authors }) => [cid, authors])).toEqual([['bafyV1', [a]]])
  })

  it.each([
    ['an unknown uuid', async () => 'no-such-uuid'],
    ['a uuid held elsewhere', async () => uuidOf(await put(spots.get('帽子 🎩/été')!, 'bafyElse'))],
  ])('gives a 404 for %s', async (_, uuid) => {
    await chain(['bafyV1'])
    const content = await uuid()
    const err = await versionsAt({ source, from: source.V(aRoot), path: ['image', 'hat'], content })
    .catch((thrown: unknown) => thrown)
    expect(isHttpError(err, 404)).toBe(true)
  })
})
