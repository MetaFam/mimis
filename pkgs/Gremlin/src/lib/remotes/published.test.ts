// Not `published.remote.test.ts`: SvelteKit takes any `*.remote.*`
// file for a module of remote functions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as v from 'valibot'
import { v7 as uuidV7 } from 'uuid'
import { hexToBytes } from 'viem'
import * as dagCBOR from '@ipld/dag-cbor'
import { build } from '#lib/mst.js'
import { cidFor, encodeUpdate, typedDataFor, type Signed } from '#lib/updates.js'
import { myDevice } from '#lib/remotes/myDevice.remote.js'
import { published, publishedVersions } from '#lib/remotes/published.remote.js'
import { createSessionToken } from '#lib/server/auth.js'
import {
  memoryBlocks, seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

const { current, g } = vi.hoisted(() => {
  const current = {
    source: undefined as unknown as Source,
    request: new Request('http://localhost/'),
    blocks: undefined as unknown as ReturnType<typeof memoryBlocks>,
  }
  return { current, g: vi.fn() }
})

vi.mock('$app/server', async (importOriginal) => {
  const { error } = await import('@sveltejs/kit')
  return {
    ...(await importOriginal<typeof import('$app/server')>()),
    getRequestEvent: () => ({ request: current.request }),
    /** As SvelteKit runs one: its argument checked by its schema, if it has one. */
    query: (...args: [v.GenericSchema, (arg: unknown) => unknown] | [() => unknown]) => {
      const [schema, run] = args.length === 2 ? args : [undefined, args[0]]
      return Object.assign(
        async (arg?: unknown) => {
          if(!schema) return (run as () => unknown)()
          const result = await schema['~standard'].validate(arg)
          if(result.issues) throw error(400, 'Bad Request')
          return run(result.value)
        },
        { __: { type: 'query' } },
      )
    },
  }
})

vi.mock('#lib/server/janusgraph.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#lib/server/janusgraph.js')>()
  // Until a test sets its transaction, so `transaction()` gets the real one.
  g.mockImplementation(() => current.source ?? actual.g())
  return { ...actual, g }
})

vi.mock('#lib/server/blocks.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/server/blocks.js')>()),
  kuboBlocks: () => current.blocks,
}))

let rollback: () => Promise<void>
let address: string
let device: Id

const signIn = async (as: string | null) => {
  const headers = new Headers()
  if(as) {
    const { token } = await createSessionToken(as)
    headers.set('authorization', `Bearer ${token}`)
  }
  current.request = new Request('http://localhost/', { headers })
}

/** Records `cid` as the latest Update of the user’s Device. */
const recorded = async (cid: string) => {
  await (
    current.source.V(device).out('COMMITS').as('updates')
    .addV('Update').property('cid', cid).property('sequence', 1).property('createdAt', new Date().toISOString())
    .addE('SPANS').from_('updates')
    .toList()
  )
}
const deviceUuid = async () => (await current.source.V(device).values('uuid').next()).value as string

beforeEach(async () => {
  let source: Source
  ;({ source, rollback } = transaction())
  current.source = source
  current.blocks = memoryBlocks()
  address = testAccount().address.toLowerCase()
  ;({ device } = await seedUser(source, { address }))
  g.mockClear()
})

afterEach(async () => {
  await rollback()
  current.source = undefined as unknown as Source
})

describe('published & publishedVersions refuse malformed input (R12)', () => {
  const valid = () => ({ author: address, device: uuidV7(), path: ['docs'] })
  it.each<[string, (args: ReturnType<typeof valid>) => object]>([
    ['a 39-digit author', (args) => ({ ...args, author: args.author.slice(0, -1) })],
    ['a device that isn’t a lowercase uuid', (args) => ({ ...args, device: args.device.toUpperCase() })],
    ['a device that isn’t a uuid', (args) => ({ ...args, device: 'laptop' })],
    ['a 257-segment path', (args) => ({ ...args, path: Array.from({ length: 257 }, () => 'a') })],
  ])('with a 400 for %s, reading nothing', async (_, alter) => {
    const args = alter(valid())
    await expect(published(args as never)).rejects.toMatchObject({ status: 400 })
    await expect(publishedVersions({ ...args, content: uuidV7() } as never)).rejects.toMatchObject({ status: 400 })
    expect(g).not.toHaveBeenCalled()
  })

  it('needs a device for versions, which belong to one device’s tree', async () => {
    const { author, path } = valid()
    await expect(publishedVersions({ author, path, content: uuidV7() } as never)).rejects.toMatchObject({ status: 400 })
    expect(g).not.toHaveBeenCalled()
  })
})

describe('published reads without a session', () => {
  it('reports what’s missing', async () => {
    await signIn(null)
    expect(await published({ author: address, device: await deviceUuid(), path: [] })).toEqual({ missing: 'updates' })
    expect(await published({ author: address.toUpperCase().replace('0X', '0x'), path: [] }))
    .toEqual({ missing: 'updates' })
    expect(await publishedVersions({ author: address, device: await deviceUuid(), path: [], content: uuidV7() }))
    .toEqual([])
  })

  it('pass on a 504 for a block that can’t be fetched', async () => {
    await recorded((await cidFor(dagCBOR.encode({ nowhere: true }))).toString())
    const message = expect.stringMatching(/^Fetching block \S+ failed: /)
    await expect(published({ author: address, device: await deviceUuid(), path: [] }))
    .rejects.toMatchObject({ status: 504, body: { message } })
    await expect(published({ author: address, path: [] }))
    .rejects.toMatchObject({ status: 504, body: { message } })
    await expect(publishedVersions({ author: address, device: await deviceUuid(), path: [], content: uuidV7() }))
    .rejects.toMatchObject({ status: 504, body: { message } })
  })

  it('pass on a 500 for an Update by someone else', async () => {
    const other = testAccount()
    const fields: Signed = {
      author: other.address.toLowerCase(), device: uuidV7(), sequence: 1, spots: await build([], current.blocks),
    }
    const cid = await current.blocks.put((await encodeUpdate({
      ...fields,
      signature: hexToBytes(await other.signTypedData(typedDataFor(fields))),
      createdAt: new Date().toISOString(),
    })).bytes)
    await recorded(cid.toString())
    const message = `Update ${cid} is by ${fields.author}, not ${address}.`
    await expect(published({ author: address, device: await deviceUuid(), path: [] }))
    .rejects.toMatchObject({ status: 500, body: { message } })
    await expect(published({ author: address, path: [] }))
    .rejects.toMatchObject({ status: 500, body: { message } })
  })
})

describe('myDevice (R9)', () => {
  it('rejects with a 401 without a session', async () => {
    await signIn(null)
    await expect(myDevice()).rejects.toMatchObject({ status: 401 })
  })

  it('gives the signed-in user’s Device, unpublished', async () => {
    await signIn(address)
    expect(await myDevice()).toEqual({ device: await deviceUuid(), published: false })
  })
})
