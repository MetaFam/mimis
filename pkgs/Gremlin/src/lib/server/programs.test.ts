import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import { error } from '@sveltejs/kit'
import { v7 as uuidV7 } from 'uuid'
import { pendingSpots, treeOf } from '#lib/server/changes.js'
import { assertOwned, ownersOf } from '#lib/server/janusgraph.js'
import {
  SYSTEM_SPOT, USERS_LINK, USERS_PROGRAM, locate, systemChild, systemSpot,
} from '#lib/server/programs.js'
import {
  seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

const { statics: __ } = gremlin.process

let source: Source
let rollback: () => Promise<void>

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
    expect(await source.V(id).out('CONTAINS').count().next()).toMatchObject({ value: 1 })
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
    expect(await at(['Mïmis'])).toEqual({ entries: [{ name: 'test' }, { name: 'users' }] })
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
      childCount: 1,
      system: true,
    })
  })
})
