import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import { putRepresentation } from '#lib/server/edits.js'
import {
  compareKeys, layerRows, listingAt as listed, overlay, resolveSpots, stack,
  type Key,
  type Content,
} from '#lib/server/listing.js'
import {
  addSpot, attach, link, mount, mountLink, seed, seedTree, seedUser,
  transaction, type FileTree, type Id,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

const { statics: __ } = gremlin.process

let source: Source
let rollback: () => Promise<void>
let ids: Map<string, Id>
let other: Id
let y: Id

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  ids = await seed(source, { x: {} })
  other = await addSpot(source)
  y = await addSpot(source)
  await link(source, { from: other, to: y, name: 'y' })
  await mount(source, { from: ids.get('x')!, to: other })
})

afterEach(async () => {
  await rollback()
})

const root = () => source.V(ids.get('')!)

describe('listingAt', () => {
  it('lists a mounted layer’s children under the mounting Spot', async () => {
    const listing = await listed({ source, from: root(), path: ['x'] })
    expect(listing.layers).toEqual([ids.get('x'), other])
    expect(listing.contents).toEqual([])
    expect(listing.children).toEqual([{
      name: 'y',
      ids: [y],
      parents: [other],
      contents: [],
      container: false,
      childCount: 0,
    }])
  })
})

describe('the user’s own Spot (012 R2)', () => {
  it('is the Spot at a path in the user’s own tree', async () => {
    expect((await listed({ source, from: root(), path: ['x'] })).own).toBe(ids.get('x'))
  })

  it('is the root at the empty path', async () => {
    expect((await listed({ source, from: root(), path: [] })).own).toBe(ids.get(''))
  })

  it('stays the user’s Spot when a mounted layer’s Content ranks first', async () => {
    await attach(source, { to: other, type: 'image/png', cid: 'bafyTheirs' })
    const listing = await listed({ source, from: root(), path: ['x'] })
    expect(listing.contents.map(({ spot }) => spot)).toEqual([other])
    expect(listing.own).toBe(ids.get('x'))
  })

  it('is null where the path reaches only a mounted layer', async () => {
    expect((await listed({ source, from: root(), path: ['x', 'y'] })).own).toBeNull()
  })
})

/** Every child’s count is how many entries its own listing shows (SC-001). */
const agrees = async (from: Id, path: Array<string>) => {
  const { children } = await listed({ source, from: source.V(from), path })
  for(const { name, childCount } of children) {
    const below = await listed({ source, from: source.V(from), path: [...path, name] })
    expect({ name, childCount }).toEqual({ name, childCount: below.children.length })
  }
  return Object.fromEntries(children.map(({ name, childCount }) => [name, childCount]))
}

describe('child counts (US1)', () => {
  it('counts each listed Spot’s direct children, & 0 for none', async () => {
    const tree = await seed(source, { a: { docs: { x: { deep: {} }, y: {}, z: {} }, hat: {} } })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 3, hat: 0 })
  })

  it('counts 0 for a Spot holding only Contents (FR-004)', async () => {
    const tree = await seed(source, { a: { hat: {} } })
    await attach(source, { to: tree.get('a/hat')!, type: 'image/png', cid: 'bafyHat' })
    const { children: [hat] } = await listed({ source, from: source.V(tree.get('')!), path: ['a'] })
    expect(hat.contents).toHaveLength(1)
    expect(hat.childCount).toBe(0)
  })

  it('counts a link mount as one child, moved or not', async () => {
    const tree = await seed(source, { a: { docs: {} }, p: {}, q: { m: {} } })
    const uuid = (await source.V(tree.get('q')!).outE('CONTAINS').values('uuid').next()).value as string
    const parent = (await source.V(tree.get('p')!).values('uuid').next()).value as string
    await mountLink(source, {
      from: tree.get('a/docs')!, to: tree.get('q/m')!, uuid, path: 'm', parent,
    })
    const { children: [docs] } = await listed({ source, from: source.V(tree.get('')!), path: ['a', 'docs'] })
    expect(docs).toMatchObject({ name: 'm', moved: expect.any(String) })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 1 })
  })

  it('counts Unicode-named children once each', async () => {
    const tree = await seed(source, { a: { docs: { '帽子 🎩': {}, café: {}, cafe: {} } } })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 3 })
  })

  it('counts the root’s children too', async () => {
    const tree = await seed(source, { a: { b: {}, c: {} }, d: {} })
    expect(await agrees(tree.get('')!, [])).toEqual({ a: 2, d: 0 })
  })
})

describe('child counts across layers (US2)', () => {
  /** A Spot holding a link to a new Spot under each of `names`. */
  const holding = async (...names: Array<string>) => {
    const spot = await addSpot(source)
    for(const name of names) await link(source, { from: spot, to: await addSpot(source), name })
    return spot
  }
  /** Holds `holder`’s link `was` in `from` too, as `name`: the same link, renamed. */
  const relink = async (from: Id, name: string, holder: Id, was: string) => {
    const { value } = await (
      source.V(holder).outE('CONTAINS').has('path', was)
      .project('uuid', 'to').by('uuid').by(__.inV().id())
      .next()
    )
    const row = value as Map<string, unknown>
    await link(source, { from, to: row.get('to') as Id, name, uuid: row.get('uuid') as string })
  }

  it('counts the names of the layers a child mounts (US2-1)', async () => {
    const tree = await seed(source, { a: { docs: { x: {} } } })
    await mount(source, { from: tree.get('a/docs')!, to: await holding('p', 'q') })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 3 })
  })

  it('counts a name shared by two layers’ Spots once (US2-1, US2-2)', async () => {
    const own = await seed(source, { docs: { x: {}, y: {} } })
    const theirs = await seed(source, { docs: { y: {}, z: {} } })
    await mount(source, { from: own.get('')!, to: theirs.get('')! })
    expect(await agrees(own.get('')!, [])).toEqual({ docs: 3 })
  })

  it('counts a link renamed in a higher layer once, by its higher name (FR-013)', async () => {
    const tree = await seed(source, { a: { docs: {} } })
    const higher = await holding('new')
    const lower = await addSpot(source)
    await relink(lower, 'old', higher, 'new')
    await mount(source, { from: tree.get('a/docs')!, to: higher, order: 0 })
    await mount(source, { from: tree.get('a/docs')!, to: lower, order: 1 })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 1 })
  })

  it('counts a renamed link that takes a sibling’s name in a lower layer as its own', async () => {
    const tree = await seed(source, { a: { docs: {} } })
    const higher = await holding('x', 'y')
    const lower = await addSpot(source)
    await relink(lower, 'x', higher, 'y')
    await mount(source, { from: tree.get('a/docs')!, to: higher, order: 0 })
    await mount(source, { from: tree.get('a/docs')!, to: lower, order: 1 })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 2 })
  })

  it('finishes counting a child whose layers mount it back', async () => {
    const tree = await seed(source, { a: { docs: { x: {} } } })
    const layer = await holding('y')
    await mount(source, { from: tree.get('a/docs')!, to: layer })
    await mount(source, { from: layer, to: tree.get('a/docs')! })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 2 })
  })

  it('counts layers only as deep as the listing follows them', async () => {
    const tree = await seed(source, { a: { docs: {} } })
    let below = tree.get('a/docs')!
    for(const name of ['one', 'two', 'three']) {
      const layer = await holding(name)
      await mount(source, { from: below, to: layer })
      below = layer
    }
    const at = (path: Array<string>) => listed({ source, from: source.V(tree.get('')!), path, maxDepth: 2 })
    const { children: [docs] } = await at(['a'])
    expect(docs.childCount).toBe(2)
    expect((await at(['a', 'docs'])).children).toHaveLength(2)
  })

  it('counts a child that only a layer of the listed Spot holds', async () => {
    const tree = await seed(source, { a: {} })
    const layer = await seed(source, { docs: { m: {}, n: {} } })
    await mount(source, { from: tree.get('a')!, to: layer.get('')! })
    expect(await agrees(tree.get('')!, ['a'])).toEqual({ docs: 2 })
  })
})

describe('compareKeys', () => {
  const sorted = (...keys: Array<Key>) => [...keys].sort(compareKeys)

  it('ranks layers below a segment by their order', () => {
    expect(sorted(['/', '/', 1], ['/', '/', 0])).toEqual([['/', '/', 0], ['/', '/', 1]])
  })

  it('ranks a start before what it mounts, & a layer before its links', () => {
    expect(sorted(['/', 0], ['/'], [])).toEqual([[], ['/'], ['/', 0]])
    expect(sorted([0, '/'], [0])).toEqual([[0], [0, '/']])
    expect(sorted([1], [0, '/'])).toEqual([[0, '/'], [1]])
  })

  it('finds a key equal to itself', () => {
    expect(compareKeys(['/', 2, '/'], ['/', 2, '/'])).toBe(0)
  })
})

describe('resolveSpots', () => {
  const resolved = async (path: Array<string>) => (
    (await resolveSpots({ source, from: root(), path })).map(({ id }) => id)
  )

  it('reaches a Spot through a mount on the way', async () => {
    expect(await resolved(['x', 'y'])).toEqual([y])
  })

  it('resolves an empty path to where it started', async () => {
    expect(await resolved([])).toEqual([ids.get('')])
  })

  it('resolves a missing name to nothing', async () => {
    expect(await resolved(['nope'])).toEqual([])
  })

  it('leaves the end’s own mounts to the caller', async () => {
    expect(await resolved(['x'])).toEqual([ids.get('x')])
  })
})

const as = (id: string, mounts?: string): Content => ({
  id, uuid: id, type: 'image/svg+xml', cid: `bafy${id}`, size: 1, spot: 0, versions: 1,
  ...(mounts == null ? {} : { mounts }),
})
const idsOf = (contents: Array<Content>) => contents.map(({ id }) => id)
const below = ['a1', 'a2', 'a3', 'a4', 'a5'].map((id) => as(id))

describe('overlay (FR-013)', () => {
  it('puts a layer with no proxies first', () => {
    expect(idsOf(overlay([as('b1'), as('b2')], below)))
    .toEqual(['b1', 'b2', 'a1', 'a2', 'a3', 'a4', 'a5'])
  })

  it('fills the mounted Contents’ places with the proxies, in the layer’s order', () => {
    expect(idsOf(overlay([as('p4', 'a4'), as('p3', 'a3')], below)))
    .toEqual(['a1', 'a2', 'p4', 'p3', 'a5'])
  })

  it('keeps every unmounted Content in its place (SC-003)', () => {
    const merged = idsOf(overlay([as('p5', 'a5'), as('p1', 'a1')], below))
    expect(merged).toEqual(['p5', 'a2', 'a3', 'a4', 'p1'])
    for(const kept of ['a2', 'a3', 'a4']) {
      expect(merged.indexOf(kept)).toBe(idsOf(below).indexOf(kept))
    }
  })

  it('ranks the layer’s own Contents just before its next proxy', () => {
    expect(idsOf(overlay([as('b1'), as('p3', 'a3'), as('b2'), as('p2', 'a2')], below)))
    .toEqual(['a1', 'b1', 'p3', 'b2', 'p2', 'a4', 'a5'])
  })

  it('ranks its Contents after its last proxy just after that proxy', () => {
    expect(idsOf(overlay([as('p2', 'a2'), as('b1'), as('b2')], below)))
    .toEqual(['a1', 'p2', 'b1', 'b2', 'a3', 'a4', 'a5'])
  })

  it('takes a proxy of nothing below as one of its own Contents', () => {
    expect(idsOf(overlay([as('px', 'gone'), as('p2', 'a2')], below)))
    .toEqual(['a1', 'px', 'p2', 'a3', 'a4', 'a5'])
  })

  it('takes a second proxy of the same Content as its own', () => {
    expect(idsOf(overlay([as('p2', 'a2'), as('q2', 'a2')], below)))
    .toEqual(['a1', 'p2', 'q2', 'a3', 'a4', 'a5'])
  })

  it('doesn’t list a Content below twice', () => {
    expect(idsOf(overlay([as('a3'), as('b1')], below)))
    .toEqual(['b1', 'a1', 'a2', 'a3', 'a4', 'a5'])
  })

  it('overlays nothing onto nothing', () => {
    expect(overlay([], [])).toEqual([])
  })
})

describe('stack', () => {
  it('overlays each layer onto those below, from the lowest', () => {
    const lists = [
      [as('c1', 'p4')],
      [as('p4', 'a4'), as('p3', 'a3')],
      below,
    ]
    expect(idsOf(stack(lists))).toEqual(['a1', 'a2', 'c1', 'p3', 'a5'])
  })
})

describe('ranked listings', () => {
  const now = '2026-11-22T00:00:00.000Z'
  const listingAt = (from: Id, path: Array<string>) => (
    listed({ source, from: source.V(from), path })
  )
  const cids = (contents: Array<Content>) => contents.map(({ cid }) => cid)

  it('lists several Contents of one type, best first (FR-001)', async () => {
    const hat = await addSpot(source)
    await link(source, { from: ids.get('x')!, to: hat, name: 'hat' })
    for(const cid of ['bafyA', 'bafyB', 'bafyC']) {
      await attach(source, { to: hat, type: 'image/svg+xml', cid })
    }
    const listing = await listingAt(ids.get('')!, ['x'])
    const child = listing.children.find(({ name }) => name === 'hat')!
    expect(cids(child.contents)).toEqual(['bafyA', 'bafyB', 'bafyC'])
    expect((await listingAt(ids.get('')!, ['x', 'hat'])).contents.map(({ cid }) => cid))
    .toEqual(['bafyA', 'bafyB', 'bafyC'])
  })

  it('shows a Content’s newest version (FR-008)', async () => {
    const spot = ids.get('x')!
    const content = await putRepresentation({ source, spot, type: 'text/plain', cid: 'bafyV1', size: 1, now })
    await source.V(content).outE('IS').property('published', '["p"]').toList()
    await putRepresentation({ source, spot, type: 'text/plain', cid: 'bafyV2', size: 2, now })
    expect((await listingAt(ids.get('')!, ['x'])).contents)
    .toEqual([expect.objectContaining({ id: content, cid: 'bafyV2', size: 2 })])
  })

  describe('counts each Content’s versions (FR-007)', () => {
    const versionsOf = async (path: Array<string> = ['x']) => (
      (await listingAt(ids.get('')!, path)).contents.map(({ versions }) => versions)
    )
    const publish = (content: Id) => (
      source.V(content).outE('IS').property('published', '["p"]').toList()
    )

    it('counts one for a fresh Content', async () => {
      await putRepresentation({ source, spot: ids.get('x')!, type: 'text/plain', cid: 'bafyV1', size: 1, now })
      expect(await versionsOf()).toEqual([1])
    })

    it('counts a new version over a published one, but not an overwrite', async () => {
      const spot = ids.get('x')!
      const content = await putRepresentation({ source, spot, type: 'text/plain', cid: 'bafyV1', size: 1, now })
      await publish(content)
      await putRepresentation({ source, spot, type: 'text/plain', cid: 'bafyV2', size: 2, now })
      expect(await versionsOf()).toEqual([2])
      await putRepresentation({ source, spot, type: 'text/plain', cid: 'bafyV3', size: 3, now })
      expect(await versionsOf()).toEqual([2])
    })

    it('counts a proxy’s target’s versions', async () => {
      const theirs = await addSpot(source)
      const content = await putRepresentation({ source, spot: theirs, type: 'image/png', cid: 'bafyT1', size: 1, now })
      await publish(content)
      await putRepresentation({ source, spot: theirs, type: 'image/png', cid: 'bafyT2', size: 1, now })
      await attach(source, { to: ids.get('x')!, type: 'image/png', mounts: content })
      expect(await versionsOf()).toEqual([2])
    })

    it('counts a child’s Contents’ versions', async () => {
      const hat = await addSpot(source)
      await link(source, { from: ids.get('x')!, to: hat, name: 'hat' })
      const content = await putRepresentation({ source, spot: hat, type: 'image/png', cid: 'bafyH1', size: 1, now })
      await publish(content)
      await putRepresentation({ source, spot: hat, type: 'image/png', cid: 'bafyH2', size: 1, now })
      const child = (await listingAt(ids.get('')!, ['x'])).children.find(({ name }) => name === 'hat')!
      expect(child.contents.map(({ versions }) => versions)).toEqual([2])
    })
  })

  it('takes the greatest `IS` uuid of several current Blobs', async () => {
    const { content, is } = await attach(source, { to: ids.get('x')!, type: 'text/plain', cid: 'bafyLow' })
    await source.E(is).property('uuid', '00000000-0000-7000-8000-000000000000').toList()
    await (
      source.V(content).as('c')
      .addV('Blob').property('cid', 'bafyHigh').property('size', 1)
      .addE('IS').from_('c').property('uuid', 'ffffffff-0000-7000-8000-000000000000')
      .toList()
    )
    expect(cids((await listingAt(ids.get('')!, ['x'])).contents)).toEqual(['bafyHigh'])
  })

  it('shows a proxy with its target’s current data (FR-012)', async () => {
    const theirs = await addSpot(source)
    const { content: target } = await attach(source, { to: theirs, type: 'image/png', cid: 'bafyT' })
    const { content: proxy } = await attach(source, { to: ids.get('x')!, type: 'image/png', mounts: target })
    expect((await listingAt(ids.get('')!, ['x'])).contents)
    .toEqual([expect.objectContaining({ id: proxy, cid: 'bafyT', mounts: target, type: 'image/png' })])
  })

  it('leaves out a proxy whose target has no Blob, keeping what follows it in place', async () => {
    const x = ids.get('x')!
    const empty = (await source.addV('Content').property('uuid', 'u-empty').property('type', 'image/png').id().next()).value as Id
    await attach(source, { to: x, type: 'image/png', cid: 'bafyFirst' })
    await attach(source, { to: x, type: 'image/png', mounts: empty })
    await attach(source, { to: x, type: 'image/png', cid: 'bafyLast' })
    expect(cids((await listingAt(ids.get('')!, ['x'])).contents)).toEqual(['bafyFirst', 'bafyLast'])
  })

  it('follows proxies of proxies up to 10 deep, but no further', async () => {
    const theirs = await addSpot(source)
    let { content: target } = await attach(source, { to: theirs, type: 'image/png', cid: 'bafyDeep' })
    const chain: Array<Id> = []
    for(let n = 0; n < 11; n++) {
      ;({ content: target } = await attach(source, { to: theirs, type: 'image/png', mounts: target }))
      chain.push(target)
    }
    const shown = async (n: number) => {
      const spot = await addSpot(source)
      await attach(source, { to: spot, type: 'image/png', mounts: chain[n] })
      return cids((await listingAt(spot, [])).contents)
    }
    expect(await shown(8)).toEqual(['bafyDeep'])
    expect(await shown(10)).toEqual([])
  })

  it('reorders a mounted layer’s Contents with proxies, & leaves the rest in place (US4)', async () => {
    const a = await addSpot(source)
    const aHat = await addSpot(source)
    await link(source, { from: a, to: aHat, name: 'hat' })
    const theirs = []
    for(const n of [1, 2, 3, 4, 5]) {
      theirs.push((await attach(source, { to: aHat, type: 'image/svg+xml', cid: `bafyA${n}` })).content)
    }
    const b = await addSpot(source)
    await mount(source, { from: b, to: a })
    const bHat = await addSpot(source)
    await link(source, { from: b, to: bHat, name: 'hat' })
    await attach(source, { to: bHat, type: 'image/svg+xml', mounts: theirs[3] })
    await attach(source, { to: bHat, type: 'image/svg+xml', mounts: theirs[2] })

    expect(cids((await listingAt(b, ['hat'])).contents))
    .toEqual(['bafyA1', 'bafyA2', 'bafyA4', 'bafyA3', 'bafyA5'])
    expect(cids((await listingAt(a, ['hat'])).contents))
    .toEqual(['bafyA1', 'bafyA2', 'bafyA3', 'bafyA4', 'bafyA5'])

    await attach(source, { to: aHat, type: 'image/svg+xml', cid: 'bafyA6' })
    expect(cids((await listingAt(b, ['hat'])).contents))
    .toEqual(['bafyA1', 'bafyA2', 'bafyA4', 'bafyA3', 'bafyA5', 'bafyA6'])
    const tile = (await listingAt(b, [])).children.find(({ name }) => name === 'hat')!
    expect(cids(tile.contents)).toEqual(['bafyA1', 'bafyA2', 'bafyA4', 'bafyA3', 'bafyA5', 'bafyA6'])
  })

  it('ranks Unicode-named Spots’ Contents the same', async () => {
    const spot = await addSpot(source)
    await link(source, { from: ids.get('x')!, to: spot, name: '帽子 🎩' })
    await attach(source, { to: spot, type: 'image/png', cid: 'bafy1' })
    await attach(source, { to: spot, type: 'image/png', cid: 'bafy2' })
    expect(cids((await listingAt(ids.get('')!, ['x', '帽子 🎩'])).contents)).toEqual(['bafy1', 'bafy2'])
  })
})

describe('mounted links (FR-012, FR-013)', () => {
  let b: Awaited<ReturnType<typeof seedUser>>
  let s: Awaited<ReturnType<typeof seedUser>>
  let theirs: Map<string, Id>
  let image: Id
  let hatz: string

  const uuidOf = async (from: Id, name: string) => (
    (await source.V(from).outE('CONTAINS').has('path', name).values('uuid').next()).value as string
  )
  const spotUuid = async (id: Id) => (
    (await source.V(id).values('uuid').next()).value as string
  )
  const resolved = async (from: Id, path: Array<string>) => (
    (await resolveSpots({ source, from: source.V(from), path })).map(({ id }) => id)
  )
  const at = (from: Id, path: Array<string>) => (
    listed({ source, from: source.V(from), path })
  )
  const names = async (from: Id, path: Array<string>) => (
    (await at(from, path)).children.map(({ name }) => name).sort()
  )
  const renameAsB = async (path = 'hats') => {
    await mountLink(source, {
      from: image,
      to: theirs.get('image/hatz')!,
      uuid: hatz,
      path,
      base: 'hatz',
      parent: await spotUuid(theirs.get('image')!),
    })
  }

  beforeEach(async () => {
    b = await seedUser(source, { address: '0xb' })
    s = await seedUser(source, { address: '0xs' })
    theirs = await seedTree(source, {
      root: s.root, tree: { image: { hatz: { top: {}, bowler: {} } } },
    })
    await mount(source, { from: b.root, to: s.root })
    image = (await seedTree(source, { root: b.root, tree: { image: {} } })).get('image')!
    hatz = await uuidOf(theirs.get('image')!, 'hatz')
  })

  it('resolves trees without link mounts as before, best first', async () => {
    const t = await seedUser(source, { address: '0xt' })
    const tImage = await seedTree(source, { root: t.root, tree: { image: { deep: { er: {} } } } })
    await mount(source, { from: b.root, to: t.root, order: 1 })
    expect(await resolveSpots({ source, from: source.V(b.root), path: [] }))
    .toEqual([{ id: b.root, key: [], own: true }])
    expect(await resolveSpots({ source, from: source.V(b.root), path: ['image'] }))
    .toEqual([
      { id: image, key: ['/'], own: true },
      { id: theirs.get('image'), key: [0, '/'], own: false },
      { id: tImage.get('image'), key: [1, '/'], own: false },
    ])
    expect(await resolved(b.root, ['image', 'deep', 'er'])).toEqual([tImage.get('image/deep/er')])
  })

  it('follows a link mount, & not the link it shadows (FR-013)', async () => {
    await renameAsB()
    expect(await resolved(b.root, ['image', 'hats'])).toEqual([theirs.get('image/hatz')])
    expect(await resolved(b.root, ['image', 'hatz'])).toEqual([])
    expect(await resolved(s.root, ['image', 'hatz'])).toEqual([theirs.get('image/hatz')])
  })

  it('lets a higher layer’s own link outrank a lower layer’s mount of it', async () => {
    const t = await seedUser(source, { address: '0xt' })
    const tImage = (await seedTree(source, { root: t.root, tree: { image: {} } })).get('image')!
    await mount(source, { from: b.root, to: t.root, order: 1 })
    await mountLink(source, {
      from: tImage,
      to: theirs.get('image/hatz')!,
      uuid: hatz,
      path: 'caps',
      parent: await spotUuid(theirs.get('image')!),
    })
    expect(await resolved(b.root, ['image', 'hatz'])).toEqual([theirs.get('image/hatz')])
    expect(await resolved(b.root, ['image', 'caps'])).toEqual([])
    expect(await names(b.root, ['image'])).toEqual(['hatz'])
    expect(await resolved(t.root, ['image', 'caps'])).toEqual([theirs.get('image/hatz')])
  })

  it('lists a link mount as one entry, not as a layer (R4)', async () => {
    await renameAsB()
    const listing = await at(b.root, ['image'])
    expect(listing.layers).toEqual([image, theirs.get('image')])
    expect(listing.children).toEqual([{
      name: 'hats',
      ids: [theirs.get('image/hatz')],
      parents: [image],
      contents: [],
      container: true,
      childCount: 2,
    }])
    expect(await names(b.root, ['image', 'hats'])).toEqual(['bowler', 'top'])
    expect(await names(s.root, ['image'])).toEqual(['hatz'])
  })

  it('still merges same-named links of different uuids', async () => {
    const own = (await seedTree(source, { root: b.root, tree: { image: { hatz: {} } } })).get('image/hatz')!
    const [child] = (await at(b.root, ['image'])).children
    expect(child).toMatchObject({ name: 'hatz', ids: [own, theirs.get('image/hatz')] })
  })

  it('keeps listing a mount whose link is gone, or whose layer is (FR-014)', async () => {
    await renameAsB()
    await source.V(theirs.get('image')!).outE('CONTAINS').drop().toList()
    expect(await names(b.root, ['image'])).toEqual(['hats'])
    expect(await names(b.root, ['image', 'hats'])).toEqual(['bowler', 'top'])
    await source.V(b.root).outE('MOUNT').drop().toList()
    const [child] = (await at(b.root, ['image'])).children
    expect(child).toEqual(expect.objectContaining({ name: 'hats' }))
    expect(child.moved).toBeUndefined()
  })

  it('finishes when a mounted link’s target mounts the tree above it', async () => {
    await renameAsB()
    await mount(source, { from: theirs.get('image/hatz')!, to: b.root })
    expect(await resolved(b.root, ['image', 'hats', 'image', 'hats']))
    .toEqual([theirs.get('image/hatz')])
    const listing = await at(b.root, ['image', 'hats'])
    const images = listing.children.filter(({ name }) => name === 'image')
    expect(images).toHaveLength(1)
    expect(images[0].ids.filter((id) => id === image)).toHaveLength(1)
  })

  it('lists a Unicode-named link mount (FR-012)', async () => {
    await renameAsB('帽子 🎩')
    expect(await names(b.root, ['image'])).toEqual(['帽子 🎩'])
    expect(await names(b.root, ['image', '帽子 🎩'])).toEqual(['bowler', 'top'])
  })

  it('refuses a Spot holding two mounts of one link', async () => {
    await renameAsB()
    await renameAsB('caps')
    await expect(at(b.root, ['image'])).rejects.toThrow(/mounts the link .* twice/)
  })

  it('refuses a mount that is both a link & a layer', async () => {
    await renameAsB()
    await source.V(image).outE('MOUNT').property('order', 0).toList()
    await expect(at(b.root, ['image'])).rejects.toThrow(/both a link & a layer/)
  })

  it('gives every layer row the key of its start', async () => {
    const starts = await resolveSpots({ source, from: source.V(b.root), path: ['image'] })
    const rows = await layerRows({ source, starts })
    expect(rows.map((row) => row.get('key'))).toEqual([['/'], [0, '/']])
  })
})

describe('listing deep through mounts & mounted links (plan.md)', () => {
  const listingAt = listed
  it('lists at depth 10 through 3 layers & a mounted link per level in under 150 ms', { timeout: 120_000 }, async () => {
    const { renameSpot } = await import('#lib/server/renames.js')
    const b = await seedUser(source, { address: '0xb' })
    const chain = (depth: number): FileTree => (
      depth === 0 ? {} : { d: chain(depth - 1), [`leaf${depth}`]: {} }
    )
    for(const [order, address] of ['0x1', '0x2', '0x3'].entries()) {
      const other = await seedUser(source, { address })
      await seedTree(source, { root: other.root, tree: chain(11) })
      await mount(source, { from: b.root, to: other.root, order })
    }
    const path: Array<string> = []
    for(let level = 0; level < 10; level++) {
      await renameSpot({ source, address: '0xb', path, from: 'd', to: `e${level}`, now: new Date().toISOString() })
      path.push(`e${level}`)
    }
    const listed = () => listingAt({ source, from: source.V(b.root), path })
    expect((await listed()).children.map(({ name }) => name).sort()).toEqual(['d', 'leaf1'])
    const times = []
    for(let run = 0; run < 5; run++) {
      const start = performance.now()
      await listed()
      times.push(performance.now() - start)
    }
    times.sort((x, y) => x - y)
    expect(times[2]).toBeLessThan(150)
  })
})
