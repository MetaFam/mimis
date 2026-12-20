import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanStaged, stageSpots } from '#lib/server/staging.js'
import { pendingSpots } from '#lib/server/changes.js'
import {
  link, markPublished, seedTree, seedUser, testAccount,
  transaction, type Id,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let address: string
let root: Id
let ids: Map<string, Id>

const newAddress = () => testAccount().address.toLowerCase()
const staged = async () => (
  (await pendingSpots({ source, address })).filter(({ staged }) => staged).map(({ id }) => id).sort()
)
const flagged = async (id: Id) => (
  (await source.V(id).values('staged').toList())
)

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  address = newAddress()
  ;({ root } = await seedUser(source, { address }))
  ids = await seedTree(source, { root, tree: { a: { s: {} }, b: {} } })
})

afterEach(async () => {
  await rollback()
})

describe('stageSpots', () => {
  it('stages & unstages Spots by id', async () => {
    const [a, b] = [ids.get('a')!, ids.get('b')!]
    expect(await stageSpots({ source, address, stage: [a, b], unstage: [] }))
    .toEqual({ staged: 2 })
    expect(await staged()).toEqual([a, b].sort())
    expect(await stageSpots({ source, address, stage: [], unstage: [a] }))
    .toEqual({ staged: 1 })
    expect(await staged()).toEqual([b])
    expect(await flagged(a)).toEqual([])
  })

  it('stages some & unstages others in one call (020 FR-020)', async () => {
    const [a, s, b] = [ids.get('a')!, ids.get('a/s')!, ids.get('b')!]
    await stageSpots({ source, address, stage: [a, s], unstage: [] })
    expect(await stageSpots({ source, address, stage: [b], unstage: [a] }))
    .toEqual({ staged: 2 })
    expect(await staged()).toEqual([s, b].sort())
    expect(await flagged(a)).toEqual([])
  })

  it('refuses an id in both lists with a 400, changing nothing', async () => {
    const [a, b] = [ids.get('a')!, ids.get('b')!]
    await expect(stageSpots({ source, address, stage: [a, b], unstage: [a] }))
    .rejects.toMatchObject({ status: 400, body: { message: `Spot #${a} can’t be both staged & unstaged.` } })
    expect(await staged()).toEqual([])
  })

  it('refuses a Spot in another user’s tree with a 403', async () => {
    const { root: theirs } = await seedUser(source, { address: newAddress() })
    await expect(stageSpots({ source, address, stage: [theirs], unstage: [] }))
    .rejects.toMatchObject({
      status: 403,
      body: { message: `The Spot, Spot #${theirs}, doesn’t belong to the user ${address}.` },
    })
    expect(await flagged(theirs)).toEqual([])
  })

  it('refuses a Spot with nothing pending with a 400', async () => {
    const s = ids.get('a/s')!
    await markPublished(source, { ids: [s], address })
    await expect(stageSpots({ source, address, stage: [s], unstage: [] }))
    .rejects.toMatchObject({
      status: 400,
      body: { message: `Spot #${s} has nothing to publish.` },
    })
  })

  it('leaves a Spot already staged staged once, among others (016 FR-004)', async () => {
    const [a, s, b] = [ids.get('a')!, ids.get('a/s')!, ids.get('b')!]
    await stageSpots({ source, address, stage: [a], unstage: [] })
    expect(await stageSpots({ source, address, stage: [a, s, b], unstage: [] }))
    .toEqual({ staged: 3 })
    expect(await staged()).toEqual([a, s, b].sort())
    expect(await flagged(a)).toEqual([true])
  })

  it('unstages a pending Spot that isn’t staged, as a no-op', async () => {
    const [a, b] = [ids.get('a')!, ids.get('b')!]
    await stageSpots({ source, address, stage: [b], unstage: [] })
    expect(await stageSpots({ source, address, stage: [], unstage: [a] }))
    .toEqual({ staged: 1 })
    expect(await flagged(a)).toEqual([])
  })

  it('stages none when one of many is another user’s (016 FR-006)', async () => {
    const [a, s] = [ids.get('a')!, ids.get('a/s')!]
    const { root: theirs } = await seedUser(source, { address: newAddress() })
    await expect(stageSpots({ source, address, stage: [a, s, theirs], unstage: [] }))
    .rejects.toMatchObject({ status: 403 })
    expect(await staged()).toEqual([])
  })

  it('changes neither side when an id to unstage is another user’s (020 FR-020)', async () => {
    const [a, b] = [ids.get('a')!, ids.get('b')!]
    await stageSpots({ source, address, stage: [a], unstage: [] })
    const { root: theirs } = await seedUser(source, { address: newAddress() })
    await expect(stageSpots({ source, address, stage: [b], unstage: [a, theirs] }))
    .rejects.toMatchObject({ status: 403 })
    expect(await staged()).toEqual([a])
  })

  it('stages none when one of many has nothing pending (016 FR-006)', async () => {
    const [a, s] = [ids.get('a')!, ids.get('a/s')!]
    await markPublished(source, { ids: [s], address })
    await expect(stageSpots({ source, address, stage: [a, s], unstage: [] }))
    .rejects.toMatchObject({ status: 400, body: { message: `Spot #${s} has nothing to publish.` } })
    expect(await staged()).toEqual([])
  })

  it('still checks whose a Spot is that isn’t pending, when unstaging', async () => {
    const { root: theirs } = await seedUser(source, { address: newAddress() })
    await expect(stageSpots({ source, address, stage: [], unstage: [theirs] }))
    .rejects.toMatchObject({ status: 403 })
  })

  it('unstages a Spot with nothing pending', async () => {
    const s = ids.get('a/s')!
    await source.V(s).property('staged', true).toList()
    await markPublished(source, { ids: [s], address })
    await stageSpots({ source, address, stage: [], unstage: [s] })
    expect(await flagged(s)).toEqual([])
  })
})

describe('cleanStaged', () => {
  it('unstages only staged Spots with nothing pending (R19)', async () => {
    const [a, s, b] = [ids.get('a')!, ids.get('a/s')!, ids.get('b')!]
    await stageSpots({ source, address, stage: [a, s, b], unstage: [] })
    await markPublished(source, { ids: [s, b], address })
    await link(source, { from: b, to: s, name: 'again' })
    await cleanStaged({ source, address })
    expect(await flagged(a)).toEqual([true])
    expect(await flagged(s)).toEqual([])
    expect(await flagged(b)).toEqual([true])
  })
})
