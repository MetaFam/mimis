import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import { v7 as uuidV7 } from 'uuid'
import {
  assertOwned, base, mergeDevice, ownersOf, verifyBase,
} from '#lib/server/janusgraph.js'
import {
  addSpot, link, seedTree, seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

const { statics: __ } = gremlin.process
type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let address: string
let user: Id
let device: Id
let root: Id
const now = '2026-11-21T00:00:00.000Z'
const newAddress = () => testAccount().address.toLowerCase()

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  address = newAddress()
  ;({ user, device, root } = await seedUser(source, { address }))
})

afterEach(async () => {
  await rollback()
})

describe('ownersOf', () => {
  it('gives the author of the tree holding a Spot, once', async () => {
    const ids = await seedTree(source, { root, tree: { a: { s: {} }, b: {} } })
    await link(source, { from: ids.get('b')!, to: ids.get('a/s')!, name: 'again' })
    expect(await ownersOf({ source, spot: ids.get('a/s')! })).toEqual([address])
    expect(await ownersOf({ source, spot: root })).toEqual([address])
  })

  it('gives nothing for a Spot no user reaches', async () => {
    expect(await ownersOf({ source, spot: await addSpot(source) })).toEqual([])
  })

  it('gives both authors for a Spot in two trees', async () => {
    const other = newAddress()
    const { root: theirs } = await seedUser(source, { address: other })
    const shared = await addSpot(source)
    await link(source, { from: root, to: shared, name: 'mine' })
    await link(source, { from: theirs, to: shared, name: 'theirs' })
    expect((await ownersOf({ source, spot: shared })).sort())
    .toEqual([address, other].sort())
  })

  describe('with `former`', () => {
    const removed = (from: Id, to: Id, kind: string) => (
      source.V(from).addE('REMOVED').to(__.V(to))
      .property('kind', kind).property('entry', uuidV7()).property('published', '[]')
      .property('createdAt', now).toList()
    )

    it('follows the markers of removed links & holdings', async () => {
      const ids = await seedTree(source, { root, tree: { a: { s: {} } } })
      const content = (await source.addV('Content').property('uuid', uuidV7()).id().next()).value as Id
      await removed(ids.get('a/s')!, content, 'AS')
      await source.V(ids.get('a')!).outE('CONTAINS').drop().toList()
      await removed(ids.get('a')!, ids.get('a/s')!, 'CONTAINS')
      expect(await ownersOf({ source, spot: content })).toEqual([])
      expect(await ownersOf({ source, spot: content, former: true })).toEqual([address])
    })

    it('doesn’t follow a removed mount’s marker', async () => {
      const mounted = await addSpot(source)
      await removed(root, mounted, 'MOUNT')
      expect(await ownersOf({ source, spot: mounted, former: true })).toEqual([])
    })
  })

  it('throws for a user whose `INCLUDES` has no author', async () => {
    await source.V(user).inE('INCLUDES').properties('author').drop().toList()
    await expect(ownersOf({ source, spot: root }))
    .rejects.toThrow(`User #${user} has no INCLUDES author.`)
  })
})

describe('assertOwned', () => {
  it('passes for the owner', async () => {
    await expect(assertOwned({ source, ids: { spot: root }, address }))
    .resolves.toBeUndefined()
  })

  it('throws a 403 for anyone else', async () => {
    const other = newAddress()
    await expect(assertOwned({ source, ids: { spot: root }, address: other }))
    .rejects.toMatchObject({
      status: 403,
      body: { message: `The spot, Spot #${root}, doesn’t belong to the user ${other}.` },
    })
  })

  it('throws a 400 for something that isn’t an id', async () => {
    await expect(assertOwned({ source, ids: { spot: null }, address }))
    .rejects.toMatchObject({ status: 400 })
  })
})

describe('mergeDevice', () => {
  const chain = (updates: Id) => (
    source.V(updates)
    .in_('COMMITS').hasLabel('Device').as('device')
    .in_('USES').hasLabel('User').as('user')
    .inE('INCLUDES').as('includes')
    .outV().hasLabel('Users')
    .select('device', 'user', 'includes')
    .by('uuid').by('address').by('author')
    .toList()
  )
  const size = async () => (
    (await (
      source.V().has('User', 'address', address)
      .emit().repeat(__.out('USES', 'COMMITS'))
      .count().next()
    )).value
  )

  it('creates `Users` → `User` → `Device` → `Updates` for a new author', async () => {
    const other = newAddress()
    const uuid = uuidV7()
    const updates = await mergeDevice({ source, address: other, device: uuid, now })
    expect((await chain(updates)).map((row) => Object.fromEntries(row as Map<string, unknown>)))
    .toEqual([{ device: uuid, user: other, includes: other }])
  })

  it('reuses everything when run again', async () => {
    const other = newAddress()
    const uuid = uuidV7()
    const updates = await mergeDevice({ source, address: other, device: uuid, now })
    const before = (await source.V().has('User', 'address', other).bothE().count().next()).value
    expect(await mergeDevice({ source, address: other, device: uuid, now })).toBe(updates)
    expect((await source.V().has('User', 'address', other).bothE().count().next()).value)
    .toBe(before)
    expect((await source.V().has('User', 'address', other).count().next()).value).toBe(1)
  })

  it('finds a seeded user’s own Device', async () => {
    const uuid = (await source.V(device).values('uuid').next()).value as string
    const updates = (await source.V(device).out('COMMITS').id().next()).value
    const before = await size()
    expect(await mergeDevice({ source, address, device: uuid, now })).toBe(updates)
    expect(await size()).toBe(before)
  })

  it('keeps one user’s Device apart from another’s with the same uuid', async () => {
    const other = newAddress()
    const uuid = (await source.V(device).values('uuid').next()).value as string
    const theirs = await mergeDevice({ source, address: other, device: uuid, now })
    const mine = (await source.V(device).out('COMMITS').id().next()).value
    expect(theirs).not.toBe(mine)
    expect((await chain(theirs)).map((row) => Object.fromEntries(row as Map<string, unknown>)))
    .toEqual([{ device: uuid, user: other, includes: other }])
  })
})

const roots = async (of: string) => (
  (await source.V().has('User', 'address', of).out('WRITES').count().next()).value
)
const devices = async (of: string) => (
  (await source.V().has('User', 'address', of).out('USES').values('uuid').toList()) as Array<string>
)
/** A source that fails if it is used at all. */
const broken = {
  V: () => {
    throw new Error('touched')
  },
} as unknown as Source

describe('base (018 R2)', () => {
  it('makes a new user’s `Users` → `User` → `Device` → `Updates`, & an empty root', async () => {
    const other = newAddress()
    await base({ source, address: other })
    const [row] = await (
      source.V().has('User', 'address', other).as('user')
      .project('includes', 'devices', 'updates', 'roots', 'contains')
      .by(__.inE('INCLUDES').where(__.outV().hasLabel('Users')).values('author').fold())
      .by(__.out('USES').hasLabel('Device').count())
      .by(__.out('USES').out('COMMITS').hasLabel('Updates').count())
      .by(__.out('WRITES').hasLabel('Spot').count())
      .by(__.out('WRITES').outE('CONTAINS').count())
      .toList()
    ) as Array<Map<string, unknown>>
    expect(Object.fromEntries(row)).toEqual({
      includes: [other], devices: 1, updates: 1, roots: 1, contains: 0,
    })
  })

  it('makes nothing more when run again', async () => {
    const other = newAddress()
    await base({ source, address: other })
    const [uuid] = await devices(other)
    await base({ source, address: other })
    expect((await source.V().has('User', 'address', other).count().next()).value).toBe(1)
    expect(await devices(other)).toEqual([uuid])
    expect(await roots(other)).toBe(1)
  })
})

describe('verifyBase (018 R2, FR-002, FR-004, FR-007)', () => {
  it('makes a root for each user in turn, not only the first', async () => {
    const [a, b] = [newAddress(), newAddress()]
    await verifyBase(a, source)
    await verifyBase(b, source)
    expect(await roots(a)).toBe(1)
    expect(await roots(b)).toBe(1)
  })

  it('makes one root for a user’s concurrent first requests', async () => {
    const other = newAddress()
    await Promise.all(Array.from({ length: 5 }, () => verifyBase(other, source)))
    expect(await roots(other)).toBe(1)
  })

  it('doesn’t touch the graph once a user’s root is verified', async () => {
    const other = newAddress()
    await verifyBase(other, source)
    await expect(verifyBase(other, broken)).resolves.toBeUndefined()
  })

  it('tries again after a failure', async () => {
    const other = newAddress()
    await expect(verifyBase(other, broken)).rejects.toThrow('touched')
    await verifyBase(other, source)
    expect(await roots(other)).toBe(1)
  })
})

describe('base for a received-only user (018 FR-005)', () => {
  it('adds a root, keeping their Device & `Updates`', async () => {
    const other = newAddress()
    const uuid = uuidV7()
    const updates = await mergeDevice({ source, address: other, device: uuid, now })
    expect(await roots(other)).toBe(0)
    await verifyBase(other, source)
    expect(await roots(other)).toBe(1)
    expect(await devices(other)).toEqual([uuid])
    expect(await source.V().has('User', 'address', other).out('USES').out('COMMITS').id().toList())
    .toEqual([updates])
  })
})

describe('base for a returning user (018 FR-004)', () => {
  it('leaves their root & tree as they were', async () => {
    await seedTree(source, { root, tree: { docs: {} } })
    const before = await devices(address)
    await base({ source, address })
    expect(await source.V().has('User', 'address', address).out('WRITES').id().toList())
    .toEqual([root])
    expect(await source.V(root).outE('CONTAINS').values('path').toList()).toEqual(['docs'])
    expect(await devices(address)).toEqual(before)
  })
})
