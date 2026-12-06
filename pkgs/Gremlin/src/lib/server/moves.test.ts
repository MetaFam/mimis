import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import { v7 as uuidV7 } from 'uuid'
import { holdingsOf } from '#lib/server/edits.js'
import { listingAt } from '#lib/server/listing.js'
import { relinkContent, relinkSpot } from '#lib/server/moves.js'
import {
  addSpot, attach, link, mount, seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

const { statics: __ } = gremlin.process
type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let from: Id
let to: Id
let what: Id
const now = '2026-11-21T00:00:00.000Z'

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  ;[from, to, what] = [await addSpot(source), await addSpot(source), await addSpot(source)]
})

afterEach(async () => {
  await rollback()
})

const edges = async (spot: Id, label: string) => (
  (await (
    source.V(spot).outE(label)
    .project('props', 'to')
    .by(__.valueMap())
    .by(__.inV().id())
    .toList()
  )).map((row): Record<string, unknown> => {
    const { props, to } = Object.fromEntries(row as Map<string, unknown>)
    return { ...Object.fromEntries(props as Map<string, unknown>), to }
  })
)

describe('relinkSpot', () => {
  beforeEach(async () => {
    await link(source, { from, to: what, name: 'σοφία' })
  })
  const move = () => relinkSpot({ source, what, from, to, now, uuid: uuidV7() })

  it('keeps the link’s `path` & `uuid`', async () => {
    const [{ uuid }] = await edges(from, 'CONTAINS')
    expect(await move()).toEqual(expect.any(String))
    expect(await edges(to, 'CONTAINS')).toEqual([
      { path: 'σοφία', uuid, createdAt: now, to: what },
    ])
    expect(await edges(from, 'CONTAINS')).toEqual([])
  })

  it('leaves no marker for an unpublished link', async () => {
    await move()
    expect(await edges(from, 'REMOVED')).toEqual([])
  })

  it('leaves a marker for a published link, & the new one unpublished', async () => {
    await source.V(from).outE('CONTAINS').property('published', '["σοφία","x"]').toList()
    const [{ uuid }] = await edges(from, 'CONTAINS')
    await move()
    expect(await edges(from, 'REMOVED')).toEqual([{
      kind: 'CONTAINS', entry: uuid, published: '["σοφία","x"]', createdAt: now, to: what,
    }])
    expect(await edges(to, 'CONTAINS')).toEqual([
      expect.not.objectContaining({ published: expect.anything() }),
    ])
  })

  it('gives nothing when `from` doesn’t contain `what`', async () => {
    expect(await relinkSpot({ source, what, from: to, to: from, now, uuid: uuidV7() }))
    .toBeNull()
  })
})

describe('relinkSpot to a root (017 FR-001)', () => {
  beforeEach(async () => {
    await link(source, { from, to: what, name: 'Mïmis' })
  })
  const move = (to: Id) => relinkSpot({ source, what, from, to, now, uuid: uuidV7() })

  it('refuses to move a Spot named “Mïmis” to a root', async () => {
    const { root } = await seedUser(source, { address: testAccount().address.toLowerCase() })
    await expect(move(root)).rejects.toMatchObject({
      status: 409, body: { message: '“Mïmis” at the root is the system’s folder.' },
    })
    expect(await edges(root, 'CONTAINS')).toEqual([])
    expect(await edges(from, 'CONTAINS')).toHaveLength(1)
  })

  it('moves it between folders', async () => {
    expect(await move(to)).toEqual(expect.any(String))
    expect(await edges(to, 'CONTAINS')).toEqual([expect.objectContaining({ path: 'Mïmis', to: what })])
  })
})

describe('relinkContent', () => {
  let content: Id
  beforeEach(async () => {
    ;({ content } = await attach(source, { to: from, type: 'image/png', cid: 'bafyPNG' }))
  })
  const move = () => relinkContent({ source, what: content, from, to, now })
  const ranked = async (spot: Id) => (
    (await holdingsOf({ source, spot })).map(({ id }) => id)
  )

  it('moves the `AS`, ranked first in an empty Spot', async () => {
    expect(await move()).toEqual(expect.any(String))
    expect(await edges(to, 'AS')).toEqual([{ createdAt: now, to: content }])
    expect(await edges(from, 'AS')).toEqual([])
  })

  it('ranks it first beside a Content of its type (012 FR-004)', async () => {
    const { content: there } = await attach(source, { to, type: 'image/png', cid: 'bafyThere' })
    await move()
    expect(await ranked(to)).toEqual([content, there])
  })

  it('ranks it first, keeping the rest in their order (012 FR-004)', async () => {
    const { content: first } = await attach(source, { to, type: 'image/jpeg', cid: 'bafyP1' })
    const { content: second } = await attach(source, { to, type: 'image/jpeg', cid: 'bafyP2' })
    await move()
    expect(await ranked(to)).toEqual([content, first, second])
  })

  it('shows it at its proxy’s place when the destination’s own head is a proxy (012 R3)', async () => {
    const below = await addSpot(source)
    const held: Array<Id> = []
    for(const cid of ['bafyY', 'bafyX', 'bafyZ']) {
      held.push((await attach(source, { to: below, type: 'text/plain', cid })).content)
    }
    const { content: proxy } = await attach(source, { to, type: 'text/plain', mounts: held[1] })
    await mount(source, { from: to, to: below })
    await move()
    expect(await ranked(to)).toEqual([content, proxy])
    const { contents } = await listingAt({ source, from: source.V(to), path: [] })
    expect(contents.map(({ id }) => id)).toEqual([held[0], content, proxy, held[2]])
  })

  it('relinks what followed it in the source', async () => {
    const { content: next } = await attach(source, { to: from, type: 'text/plain', cid: 'bafyNext' })
    const { content: last } = await attach(source, { to: from, type: 'text/plain', cid: 'bafyLast' })
    await move()
    expect(await ranked(from)).toEqual([next, last])
    const [first] = await holdingsOf({ source, spot: from })
    expect(first).toEqual(expect.objectContaining({ id: next }))
    expect(first.after).toBeUndefined()
  })

  it('leaves no marker for an unpublished `AS`', async () => {
    await move()
    expect(await edges(from, 'REMOVED')).toEqual([])
  })

  it('leaves a marker for a published `AS`', async () => {
    await source.V(from).outE('AS').property('published', '["c",null,"image/png"]').toList()
    const uuid = (await source.V(content).values('uuid').next()).value
    await move()
    expect(await edges(from, 'REMOVED')).toEqual([{
      kind: 'AS', entry: uuid, published: '["c",null,"image/png"]', createdAt: now, to: content,
    }])
  })

  it('gives nothing when `from` doesn’t hold `what`', async () => {
    expect(await relinkContent({ source, what: content, from: to, to: from, now }))
    .toBeNull()
  })
})
