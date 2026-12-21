import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isHttpError } from '@sveltejs/kit'
import { getAddress } from 'viem'
import { toHTTP } from '#lib/gateway.js'
import { publishedAt } from '#lib/server/published.js'
import {
  memoryBlocks, publishTree, seedTree, seedUser, testAccount, transaction,
} from '#lib/server/testing.js'
import { cidFor } from '#lib/updates.js'
import { GET } from './+server.js'

type Source = ReturnType<typeof transaction>['source']

const { current, test } = vi.hoisted(() => {
  const current = {
    source: undefined as unknown as Source,
    blocks: undefined as unknown as ReturnType<typeof memoryBlocks>,
    /** What the `test` script answers, by the name it’s given. */
    answers: {} as Record<string, unknown>,
  }
  const test = async () => ({ process: async ([name]: Array<string>) => current.answers[name] })
  return { current, test }
})

// Only `test/…` runs the test script; the rest keep the installed ones.
vi.mock('#lib/server/programs.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#lib/server/programs.js')>()
  return {
    ...actual,
    isInstalled: (script: string) => script === 'test' || actual.isInstalled(script),
    run: (args: Parameters<typeof actual.run>[0]) => (
      actual.run(args.script === 'test' ? { ...args, scripts: { test } } : args)
    ),
  }
})

vi.mock('#lib/server/janusgraph.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#lib/server/janusgraph.js')>()
  return { ...actual, g: () => current.source ?? actual.g() }
})

vi.mock('#lib/server/blocks.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/server/blocks.js')>()),
  kuboBlocks: () => current.blocks,
}))

let rollback: () => Promise<void>

beforeEach(() => {
  ;({ source: current.source, rollback } = transaction())
  current.blocks = memoryBlocks()
})

afterEach(async () => {
  await rollback()
  current.source = undefined as unknown as Source
})

const cid = async (text: string) => (await cidFor(new TextEncoder().encode(text))).toString()

/** What the endpoint answers for `path`: its `Response`, or the status it throws. */
const pictureAt = async (path: string, cookies: Record<string, string> = {}) => {
  try {
    return await GET({ params: { path }, cookies: { get: (name: string) => cookies[name] } } as unknown as Parameters<typeof GET>[0])
  } catch(err) {
    if(isHttpError(err)) return err.status
    throw err
  }
}

/** Publishes `account`’s tree with `contents` on its root, as a new device. */
const publish = async (account: ReturnType<typeof testAccount>, contents: Array<{ cid: string, type: string }>) => (
  publishTree({ source: current.source, blocks: current.blocks, account, tree: { docs: await cid('docs') }, contents })
)

const users = (address: string) => `users/${address}`

/** The redirect’s target, after checking it’s one that’s never cached. */
const redirected = (response: Response | number) => {
  expect(response).toBeInstanceOf(Response)
  const { status, headers } = response as Response
  expect(status).toBe(302)
  expect(headers.get('cache-control')).toBe('no-cache')
  return headers.get('location')
}

describe('GET /api/picture/… (019 R3)', () => {
  it.each([
    ['lowercase', (address: string) => address.toLowerCase()],
    ['checksummed', (address: string) => getAddress(address)],
  ])('redirects to the image on a %s address’s published root', async (_, form) => {
    const A = testAccount()
    const picture = await cid('picture')
    await publish(A, [{ cid: picture, type: 'image/png' }])
    expect(redirected(await pictureAt(users(form(A.address))))).toBe(toHTTP({ cid: picture }))
  })

  it('redirects to the image on the root a listed name’s device published', async () => {
    const A = testAccount()
    const address = A.address.toLowerCase()
    const pictures = [await cid('first'), await cid('second')]
    const [first, second] = [await publish(A, [{ cid: pictures[0], type: 'image/png' }]), await publish(A, [{ cid: pictures[1], type: 'image/png' }])]
    expect(redirected(await pictureAt(users(`?author=${address}&device=${first}`)))).toBe(toHTTP({ cid: pictures[0] }))
    expect(redirected(await pictureAt(users(`?author=${address}&device=${second}`)))).toBe(toHTTP({ cid: pictures[1] }))
    expect(redirected(await pictureAt(users(`?author=${address}`)))).toBe(toHTTP({ cid: pictures[1] }))
  })

  it('redirects to the gateway the browser has set', async () => {
    const A = testAccount()
    const picture = await cid('picture')
    await publish(A, [{ cid: picture, type: 'image/png' }])
    const cookies = { 'mimis-setting-ipfs-url-pattern': 'http://{cid}.ipfs.example:8888{path}' }
    expect(redirected(await pictureAt(users(A.address), cookies))).toBe(`http://${picture}.ipfs.example:8888/`)
  })

  it('has no picture for the script’s own name, which isn’t a walk', async () => {
    expect(await pictureAt('users')).toBe(404)
  })

  it.each([
    ['a best Content that isn’t an image', [{ type: 'text/plain' }]],
    ['no Contents', []],
  ])('has no picture for a root with %s', async (_, given) => {
    const A = testAccount()
    const contents = await Promise.all(given.map(async ({ type }) => ({ cid: await cid('notes'), type })))
    await publish(A, contents)
    expect(await pictureAt(users(A.address))).toBe(404)
  })

  it('has no picture for a user who hasn’t published', async () => {
    const address = testAccount().address.toLowerCase()
    await seedUser(current.source, { address })
    expect(await pictureAt(users(address))).toBe(404)
  })

  it('shows only what’s published, not the working root (FR-010)', async () => {
    const A = testAccount()
    const address = A.address.toLowerCase()
    const { root } = await seedUser(current.source, { address })
    await seedTree(current.source, { root, tree: { 'png.png': { file: await cid('unpublished') } } })
    const picture = await cid('published')
    await publish(A, [{ cid: picture, type: 'image/png' }])
    expect(redirected(await pictureAt(users(address)))).toBe(toHTTP({ cid: picture }))
  })

  it('shows a newer published picture (SC-003)', async () => {
    const A = testAccount()
    await publish(A, [{ cid: await cid('older'), type: 'image/png' }])
    const newer = await cid('newer')
    await publish(A, [{ cid: newer, type: 'image/png' }])
    expect(redirected(await pictureAt(users(A.address)))).toBe(toHTTP({ cid: newer }))
  })

  it.each([
    ['an invalid address', () => '0xnope'],
    ['an unknown user', () => testAccount().address],
  ])('has no picture for %s', async (_, address) => {
    expect(await pictureAt(users(address()))).toBe(404)
  })

  it.each(['docs/x', 'Mïmis/users'])('refuses %s, which isn’t after a script’s name', async (path) => {
    expect(await pictureAt(path)).toBe(400)
  })

  it('passes on a 504 for a block that can’t be fetched', async () => {
    const A = testAccount()
    await publish(A, [{ cid: await cid('picture'), type: 'image/png' }])
    current.blocks.store.clear()
    expect(await pictureAt(users(A.address))).toBe(504)
  })
})

describe('another script’s entries (019 US3)', () => {
  it('shows the owner’s picture for any walk into their tree, & none elsewhere', async () => {
    const A = testAccount()
    const B = testAccount()
    const picture = await cid('picture')
    const { source, blocks } = current
    await publishTree({ source, blocks, account: A, tree: { docs: { guide: await cid('guide') } }, contents: [{ cid: picture, type: 'image/png' }] })
    await publishTree({ source, blocks, account: B, tree: { docs: await cid('docs') } })
    const root = await publishedAt({ source, blocks, author: A.address, path: [] }) as { children: Array<{ name: string, ids: Array<string> }> }
    const [docs] = root.children.find(({ name }) => name === 'docs')!.ids
    current.answers = {
      pic: { walk: { owner: A.address, path: [] } },
      deep: { walk: { owner: A.address, uuid: docs, path: ['guide'] } },
      bare: { walk: { owner: B.address, path: [] } },
      more: { list: [] },
    }
    for(const name of ['pic', 'deep']) {
      expect(redirected(await pictureAt(`test/${name}`))).toBe(toHTTP({ cid: picture }))
    }
    for(const name of ['bare', 'more']) {
      expect(await pictureAt(`test/${name}`)).toBe(404)
    }
  })
})
