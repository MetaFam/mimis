import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { error } from '@sveltejs/kit'
import { v7 as uuidV7 } from 'uuid'
import { pictureOf, run } from '#lib/server/programs.js'
import { publishedAt } from '#lib/server/published.js'
import { memoryBlocks, publishTree, testAccount, transaction } from '#lib/server/testing.js'
import { cidFor } from '#lib/updates.js'

type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>

const cid = async (text: string) => (await cidFor(new TextEncoder().encode(text))).toString()

beforeEach(() => {
  ;({ source, rollback } = transaction())
})

afterEach(async () => {
  await rollback()
})

describe('run (017 R2, R4)', () => {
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
  const at = (rest: Array<string>) => run({ source, scripts, script: 'echo', at: ['people', 'test'], rest })
  const owner = `0x${'AbC'.repeat(13)}d`

  beforeEach(() => {
    received = undefined
    answer = () => ({ list: [] })
  })

  it('gives the script the rest of the path, & lowercases a walk’s owner', async () => {
    answer = () => ({ walk: { owner, path: ['b'] } })
    expect(await at(['a', 'b'])).toEqual({ walk: { owner: owner.toLowerCase(), path: ['b'] } })
    expect(received).toEqual(['a', 'b'])
  })

  it('keeps a walk’s uuid', async () => {
    const uuid = uuidV7()
    answer = () => ({ walk: { owner, uuid, path: [] } })
    expect(await at([])).toEqual({ walk: { owner: owner.toLowerCase(), uuid, path: [] } })
    expect(received).toEqual([])
  })

  it('keeps a walk’s device, lowercased', async () => {
    const device = uuidV7()
    answer = () => ({ walk: { owner, device: device.toUpperCase(), path: [] } })
    expect(await at([])).toEqual({ walk: { owner: owner.toLowerCase(), device, path: [] } })
  })

  it('gives a list as entries', async () => {
    answer = () => ({ list: [{ name: 'x' }] })
    expect(await at([])).toEqual({ entries: [{ name: 'x' }] })
  })

  it.each([
    ['both keys', { walk: { owner: `0x${'0'.repeat(40)}`, path: [] }, list: [] }],
    ['neither key', {}],
    ['an extra key', { list: [], more: true }],
    ['a walk owner that isn’t an address', { walk: { owner: '0x1234', path: [] } }],
    ['a walk device that isn’t a uuid', { walk: { owner: `0x${'0'.repeat(40)}`, device: '1234', path: [] } }],
    ['a list entry with no name', { list: [{}] }],
  ])('fails with %s, naming where it runs', async (_, given) => {
    answer = () => given
    await expect(at([])).rejects.toMatchObject({
      status: 500, body: { message: expect.stringContaining('/people/test/') },
    })
  })

  it('fails when the script throws, naming where it runs', async () => {
    answer = () => {
      throw new Error('boom')
    }
    await expect(at(['a'])).rejects.toMatchObject({
      status: 500, body: { message: 'The program at /people/test/ failed: boom' },
    })
  })

  it('passes on a refusal the script throws', async () => {
    answer = () => error(404, 'nobody')
    await expect(at(['a'])).rejects.toMatchObject({
      status: 404, body: { message: 'nobody' },
    })
  })

  it('fails for a script that isn’t installed', async () => {
    await expect(run({ source, scripts: {}, script: 'echo', at: ['test'], rest: [] })).rejects.toMatchObject({
      status: 500, body: { message: 'No program script “echo” is installed.' },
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
