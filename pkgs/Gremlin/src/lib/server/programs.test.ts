import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import { error } from '@sveltejs/kit'
import { v7 as uuidV7 } from 'uuid'
import { pendingSpots, treeOf } from '#lib/server/changes.js'
import { assertOwned, ownersOf } from '#lib/server/janusgraph.js'
import {
  SYSTEM_SPOT, USERS_LINK, USERS_PROGRAM, locate, pictureOf, systemChild, systemSpot, type Entries,
} from '#lib/server/programs.js'
import { publishedAt } from '#lib/server/published.js'
import {
  memoryBlocks, publishTree, seedTree, seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'
import { shippedIcons } from '#lib/server/systemIcons.js'
import { cidFor } from '#lib/updates.js'

type Source = ReturnType<typeof transaction>['source']

const { statics: __ } = gremlin.process

let source: Source
let rollback: () => Promise<void>

const iconCid = async (named: string) => (
  (await shippedIcons()).find(({ name }) => name === named)!.cid.toString()
)
const cid = async (text: string) => (await cidFor(new TextEncoder().encode(text))).toString()
const newAddress = () => testAccount().address.toLowerCase()

beforeEach(() => {
  ;({ source, rollback } = transaction())
})

afterEach(async () => {
  await rollback()
})

describe('systemSpot (017 R1)', () => {
  it('is one Spot, however often it’s asked for', async () => {
    const first = await systemSpot(source)
    expect(await systemSpot(source)).toEqual(first)
    expect((await source.V().has('Spot', 'uuid', SYSTEM_SPOT).count().next()).value)
    .toEqual(1)
  })

  it('belongs to no one, so commands on it are refused', async () => {
    const id = await systemSpot(source)
    const address = newAddress()
    await seedUser(source, { address })
    expect(await source.V(id).in_('WRITES').count().next()).toMatchObject({ value: 0 })
    expect(await ownersOf({ source, spot: id })).toEqual([])
    await expect(assertOwned({ source, ids: { Spot: id }, address }))
    .rejects.toMatchObject({ status: 403 })
  })

  it('holds `users`, a Program running the `users` script', async () => {
    const id = await systemSpot(source)
    const [link] = await (
      source.V(id).outE('CONTAINS').has('path', 'users')
      .project('uuid', 'label', 'script', 'program')
      .by('uuid')
      .by(__.inV().label())
      .by(__.inV().values('script'))
      .by(__.inV().values('uuid'))
      .toList()
    ) as Array<Map<string, unknown>>
    expect(Object.fromEntries(link)).toEqual({
      uuid: USERS_LINK, label: 'Program', script: 'users', program: USERS_PROGRAM,
    })
    expect((await source.V(id).outE('CONTAINS').values('path').toList()).toSorted()).toEqual(['icons', 'users'])
  })

  it('holds the site’s pictures in `icons`, each once', async () => {
    const { entries } = await locate({ source, path: ['Mïmis', 'icons'] }) as Entries
    const shipped = new Map((await shippedIcons()).map(({ name, cid, bytes }) => [name, { cid: cid.toString(), size: bytes.length }]))
    expect(entries.map(({ name }) => name)).toEqual(['home', 'users'])
    for(const { name, contents } of entries) {
      expect(contents).toEqual([expect.objectContaining({ type: 'image/svg+xml', versions: 1, ...shipped.get(name) })])
    }
  })

  it('is never in a user’s tree, so never published (FR-013)', async () => {
    const id = await systemSpot(source)
    const address = newAddress()
    await seedUser(source, { address })
    const { spots } = await treeOf({ source, address })
    expect([...spots.keys()]).not.toContain(id)
    const pending = await pendingSpots({ source, address })
    expect(pending.map(({ id }) => id as Id)).not.toContain(id)
  })
})

describe('locate (017 R2, R4)', () => {
  let answer: (path: Array<string>) => unknown
  let received: Array<string> | undefined
  const scripts = {
    echo: async () => ({
      process: async (path: Array<string>) => {
        received = path
        return answer(path)
      },
    }),
  }
  const at = (path: Array<string>) => locate({ source, path, scripts })
  const owner = `0x${'AbC'.repeat(13)}d`

  beforeEach(async () => {
    received = undefined
    answer = () => ({ list: [] })
    await (
      source.V(await systemSpot(source))
      .addE('CONTAINS')
      .to(__.addV('Program').property('script', 'echo').property('uuid', uuidV7()))
      .property('path', 'test')
      .property('uuid', uuidV7())
      .toList()
    )
  })

  it('lists the system folder, sorted by name', async () => {
    expect(await at(['Mïmis'])).toEqual({
      entries: [
        { name: 'icons', contents: [] },
        { name: 'test', contents: [] },
        { name: 'users', contents: [], icon: await iconCid('users') },
      ],
    })
  })

  it('opens a file as its own listing', async () => {
    expect(await at(['Mïmis', 'icons', 'home'])).toMatchObject({
      contents: [{ type: 'image/svg+xml', cid: await iconCid('home') }], children: [],
    })
  })

  it('reports a name below a file', async () => {
    expect(await at(['Mïmis', 'icons', 'home', 'x'])).toEqual({ missing: 'path', nearest: ['Mïmis', 'icons', 'home'] })
  })

  it('gives any entry the picture sharing its name, as it’s been changed', async () => {
    const icons = await source.V(await systemSpot(source)).outE('CONTAINS').has('path', 'icons').inV().id().next()
    const picture = await cid('another')
    await seedTree(source, { root: icons.value as Id, tree: { test: { 'png.png': { file: picture } } } })
    const { entries } = await at(['Mïmis']) as Entries
    expect(entries.find(({ name }) => name === 'test')?.icon).toBe(picture)
  })

  it('takes the decomposed form of `Mïmis` as itself', async () => {
    expect(await at(['Mïmis'.normalize('NFD')])).toEqual(await at(['Mïmis']))
  })

  it('reports a name the system folder hasn’t got', async () => {
    expect(await at(['Mïmis', 'nope'])).toEqual({ missing: 'path', nearest: ['Mïmis'] })
  })

  it('gives the script the rest of the path, & lowercases a walk’s owner', async () => {
    answer = () => ({ walk: { owner, path: ['b'] } })
    expect(await at(['Mïmis', 'test', 'a', 'b']))
    .toEqual({ walk: { owner: owner.toLowerCase(), path: ['b'] } })
    expect(received).toEqual(['a', 'b'])
  })

  it('keeps a walk’s uuid', async () => {
    const uuid = uuidV7()
    answer = () => ({ walk: { owner, uuid, path: [] } })
    expect(await at(['Mïmis', 'test'])).toEqual({ walk: { owner: owner.toLowerCase(), uuid, path: [] } })
    expect(received).toEqual([])
  })

  it('gives a list as entries', async () => {
    answer = () => ({ list: [{ name: 'x' }] })
    expect(await at(['Mïmis', 'test'])).toEqual({ entries: [{ name: 'x' }] })
  })

  it.each([
    ['both keys', { walk: { owner: `0x${'0'.repeat(40)}`, path: [] }, list: [] }],
    ['neither key', {}],
    ['an extra key', { list: [], more: true }],
    ['a walk owner that isn’t an address', { walk: { owner: '0x1234', path: [] } }],
    ['a list entry with no name', { list: [{}] }],
  ])('fails with %s, naming the Program', async (_, given) => {
    answer = () => given
    await expect(at(['Mïmis', 'test'])).rejects.toMatchObject({
      status: 500, body: { message: expect.stringContaining('/Mïmis/test/') },
    })
  })

  it('fails when the script throws, naming the Program', async () => {
    answer = () => {
      throw new Error('boom')
    }
    await expect(at(['Mïmis', 'test', 'a'])).rejects.toMatchObject({
      status: 500, body: { message: 'The program at /Mïmis/test/ failed: boom' },
    })
  })

  it('passes on a refusal the script throws', async () => {
    answer = () => error(404, 'nobody')
    await expect(at(['Mïmis', 'test', 'a'])).rejects.toMatchObject({
      status: 404, body: { message: 'nobody' },
    })
  })

  it('fails for a script that isn’t installed', async () => {
    await expect(locate({ source, path: ['Mïmis', 'test'], scripts: {} })).rejects.toMatchObject({
      status: 500, body: { message: 'No program script “echo” is installed.' },
    })
  })

  it.each([[[]], [['docs']], [['Mimis']]])('throws for %j, which isn’t the system’s', async (path) => {
    await expect(at(path)).rejects.toThrow()
  })
})

describe('systemChild (017 R7)', () => {
  it('is the root’s read-only `Mïmis` row', async () => {
    expect(await systemChild(source)).toEqual({
      name: 'Mïmis',
      ids: [await systemSpot(source)],
      parents: [],
      contents: [],
      container: true,
      childCount: 2,
      system: true,
      icon: await iconCid('home'),
    })
  })
})

describe('pictureOf (019 R3)', () => {
  const blocks = memoryBlocks()
  /** What a user’s root shows once each of `devices` has published the Contents given. */
  const rootOf = async (devices: Array<Array<{ cid: string, type: string }>>) => {
    const account = testAccount()
    for(const contents of devices) {
      await publishTree({ source, blocks, account, tree: { docs: await cid('docs') }, contents })
    }
    return publishedAt({ source, blocks, author: account.address, path: [] })
  }

  it.each(['image/png', 'image/svg+xml'])('gives a root’s best Content of type %s', async (type) => {
    const picture = await cid('picture')
    expect(pictureOf(await rootOf([[{ cid: picture, type }]]))).toEqual({ cid: picture, type })
  })

  it.each(['text/plain', 'video/mp4', 'application/pdf'])('gives nothing for a best Content of type %s', async (type) => {
    expect(pictureOf(await rootOf([[{ cid: await cid('not a picture'), type }]]))).toBeNull()
  })

  it('gives nothing for a root with no Contents', async () => {
    expect(pictureOf(await rootOf([[]]))).toBeNull()
  })

  it('looks only at the best Content', async () => {
    const contents = [{ cid: await cid('notes'), type: 'text/plain' }, { cid: await cid('picture'), type: 'image/png' }]
    expect(pictureOf(await rootOf([contents]))).toBeNull()
  })

  it('gives nothing for what’s missing', async () => {
    expect(pictureOf({ missing: 'author' })).toBeNull()
    expect(pictureOf({ missing: 'path', nearest: [] })).toBeNull()
  })

  it('takes an older device’s picture when the newer’s root has no Contents', async () => {
    const picture = await cid('older picture')
    expect(pictureOf(await rootOf([[{ cid: picture, type: 'image/png' }], []]))).toEqual({ cid: picture, type: 'image/png' })
  })

  it('takes no older picture past a newer root Content that isn’t one', async () => {
    const devices = [[{ cid: await cid('older picture'), type: 'image/png' }], [{ cid: await cid('newer notes'), type: 'text/plain' }]]
    expect(pictureOf(await rootOf(devices))).toBeNull()
  })
})
