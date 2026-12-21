import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as v from 'valibot'
import { getAddress } from 'viem'
import { addFiles } from '#lib/remotes/addFiles.remote.js'
import { addUsersList } from '#lib/remotes/addUsersList.remote.js'
import { listing, type Listing } from '#lib/remotes/listing.remote.js'
import { moveSpot } from '#lib/remotes/moveSpot.remote.js'
import { published, publishedVersions } from '#lib/remotes/published.remote.js'
import { spotId } from '#lib/remotes/spotId.remote.js'
import { upsertSpot } from '#lib/remotes/upsertSpot.remote.js'
import { createSessionToken } from '#lib/server/auth.js'
import { listEntries } from '#lib/server/fsEntries.js'
import { commit, prepare } from '#lib/server/publish.js'
import { rebuild } from '#lib/server/rebuild.js'
import {
  attach, memoryBlocks, publishTree, seedTree, seedUser, signUpdate, snapshot,
  testAccount, transaction, type Id, stageAll,
} from '#lib/server/testing.js'
import { cidFor } from '#lib/updates.js'
import { CID } from 'multiformats/cid'

type Source = ReturnType<typeof transaction>['source']

const { current, g } = vi.hoisted(() => ({
  current: {
    source: undefined as unknown as Source,
    request: new Request('http://localhost/'),
    blocks: undefined as unknown as ReturnType<typeof memoryBlocks>,
    /** Every remote call made, as a command doesn’t wait on its refreshes. */
    calls: [] as Array<Promise<unknown>>,
  },
  g: vi.fn(),
}))

vi.mock('$app/server', async (importOriginal) => {
  const { error } = await import('@sveltejs/kit')
  /** As SvelteKit runs one: its argument checked by its schema. */
  const remote = (type: string) => (schema: v.GenericSchema, run: (arg: unknown) => unknown) => (
    Object.assign(
      (arg: unknown) => {
        const call = (async () => {
          const result = await schema['~standard'].validate(arg)
          if(result.issues) throw error(400, 'Bad Request')
          return run(result.value)
        })()
        current.calls.push(call)
        return Object.assign(call, { refresh: async () => {} })
      },
      { __: { type } },
    )
  )
  return {
    ...(await importOriginal<typeof import('$app/server')>()),
    getRequestEvent: () => ({ request: current.request }),
    command: remote('command'),
    query: remote('query'),
  }
})

vi.mock('#lib/server/janusgraph.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#lib/server/janusgraph.js')>()
  // Until a test sets its transaction, so `transaction()` gets the real one.
  g.mockImplementation(() => current.source ?? actual.g())
  const ownAddress = (opts?: { throw?: boolean }) => actual.ownAddress(opts, current.source)
  const writeLayer = async () => actual.layerOf((await ownAddress({ throw: true }))!, current.source)
  return {
    ...actual,
    g,
    ownAddress,
    writeLayer,
    mergePath: async (args: Parameters<typeof actual.mergePath>[0]) => (
      actual.mergePath({
        source: current.source,
        ...(args.containerId == null ? { traversal: await writeLayer() } : {}),
        ...args,
      })
    ),
    assertOwned: (args: Parameters<typeof actual.assertOwned>[0]) => (
      actual.assertOwned({ source: current.source, ...args })
    ),
    inTransaction: (work: (source: Source) => unknown) => work(current.source),
  }
})

vi.mock('#lib/server/blocks.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/server/blocks.js')>()),
  kuboBlocks: () => current.blocks,
}))


let rollback: () => Promise<void>
let me: ReturnType<typeof testAccount>
let address: string
let root: Id
const now = '2026-12-20T00:00:00.000Z'
const cid = async (text: string) => (await cidFor(new TextEncoder().encode(text))).toString()

/** The uuids of `address`’s Devices. */
const devicesOf = async (address: string) => (
  await current.source.V().has('User', 'address', address).out('USES').values('uuid').toList() as Array<string>
)
const signIn = async (as: string | null) => {
  const headers = new Headers()
  if(as) headers.set('authorization', `Bearer ${(await createSessionToken(as)).token}`)
  current.request = new Request('http://localhost/', { headers })
}
const publishAll = async () => {
  const { source, blocks } = current
  await stageAll({ source, address })
  const ready = await prepare({ source, blocks, address, now })
  if(ready.nothing) throw new Error('Nothing was prepared.')
  const { typedData, plan } = ready
  const signature = await signUpdate(me, {
    ...typedData, message: { ...typedData.message, sequence: BigInt(typedData.message.sequence) },
  })
  return commit({ source, blocks, address, plan, signature, now })
}

beforeEach(async () => {
  let source: Source
  ;({ source, rollback } = transaction())
  current.source = source
  current.blocks = memoryBlocks()
  me = testAccount()
  address = me.address.toLowerCase()
  ;({ root } = await seedUser(source, { address }))
  await signIn(address)
})

afterEach(async () => {
  // One still running at the rollback would leave its transaction open for good.
  await Promise.allSettled(current.calls.splice(0))
  await rollback()
  current.source = undefined as unknown as Source
})

describe('adding a users list', () => {
  it('is the only way one appears: a new root lists nothing (2026-12-20)', async () => {
    expect((await listing({ path: [] })).children).toEqual([])
  })

  it('makes a Spot listing every known user, wherever it’s put', async () => {
    const other = testAccount().address
    await seedUser(current.source, { address: other.toLowerCase() })
    await addUsersList({ path: ['people', 'all'], name: ' everyone ' })
    const { children, script, layers } = await listing({ path: ['people', 'all', 'everyone'] })
    expect(layers).toHaveLength(1)
    expect(script).toBe('users')
    const [device] = await devicesOf(other.toLowerCase())
    expect(children).toContainEqual({
      name: `?author=${other.toLowerCase()}&device=${device}`, ids: [], parents: [], contents: [], container: true, childCount: 0, by: 'users',
    })
    expect(children.map(({ name }) => name)).toContain(`?author=${address}&device=${(await devicesOf(address))[0]}`)
    const { children: [row] } = await listing({ path: ['people', 'all'] })
    expect(row).toMatchObject({ name: 'everyone', container: true, script: 'users' })
  })

  it('refuses a name that’s taken, leaving what’s there', async () => {
    await seedTree(current.source, { root, tree: { docs: { guide: {} } } })
    await expect(addUsersList({ path: [], name: 'docs' })).rejects.toMatchObject({
      status: 409, body: { message: '“docs” is already here.' },
    })
    const { children, script } = await listing({ path: ['docs'] })
    expect(script).toBeUndefined()
    expect(children.map(({ name }) => name)).toEqual(['guide'])
  })

  it.each([['', 400], ['a/b', 400]])('refuses the name %j', async (name, status) => {
    await expect(addUsersList({ path: [], name })).rejects.toMatchObject({ status })
  })

  it('needs a session', async () => {
    await signIn(null)
    await expect(addUsersList({ path: [], name: 'users' })).rejects.toMatchObject({ status: 401 })
  })
})

describe('a users list, as a Spot', () => {
  let users: Id

  beforeEach(async () => {
    users = await addUsersList({ path: [], name: 'users' })
  })

  it('holds Contents like any other', async () => {
    const picture = await cid('people')
    await attach(current.source, { to: users, type: 'image/png', cid: picture })
    expect((await listing({ path: ['users'] })).contents).toMatchObject([{ cid: picture }])
    const { children } = await listing({ path: [] }) as Listing
    expect(children.find(({ name }) => name === 'users')).toMatchObject({ contents: [{ cid: picture }] })
  })

  it('takes nothing in, whose entries would be hidden', async () => {
    const message = expect.stringContaining('come from its “users” script')
    const refusal = { status: 409, body: { message } }
    await expect(upsertSpot({ containerId: users as number, subdirectory: ['x'] })).rejects.toMatchObject(refusal)
    await expect(upsertSpot({ subdirectory: ['users', 'x', 'y'] })).rejects.toMatchObject(refusal)
    await expect(addUsersList({ path: ['users'], name: 'x' })).rejects.toMatchObject(refusal)
    await expect(addFiles({ path: ['users'], files: [{ cid: await cid('f'), type: 'text/plain', name: 'x.txt', size: 1 }] }))
    .rejects.toMatchObject(refusal)
    const docs = (await seedTree(current.source, { root, tree: { docs: {} } })).get('docs')!
    await expect(moveSpot({ what: docs as number, from: root as number, to: users as number })).rejects.toMatchObject(refusal)
    expect(await current.source.V(users).outE('CONTAINS').hasNext()).toBe(false)
  })

  it('is a directory in the editor, even with a picture', async () => {
    await attach(current.source, { to: users, type: 'image/png', cid: await cid('people') })
    const entries = await listEntries({ source: current.source, address, path: [] })
    expect(entries).toContainEqual(expect.objectContaining({ name: 'users', kind: 'directory' }))
  })

  it('is published as a users list, & listed as one to whoever reads it', async () => {
    const { cid: head } = await publishAll()
    const { blocks, source } = current
    expect((await rebuild({ head: CID.parse(head), blocks })).children.users).toMatchObject({ script: 'users', children: {} })
    expect(await rebuild({ head: CID.parse(head), blocks })).toEqual(await snapshot({ source, root }))
    await signIn(null)
    const shown = await published({ author: address, path: ['users'] }) as { children: Array<{ name: string }> }
    expect(shown.children.map(({ name }) => name)).toContain(`?author=${address}&device=${(await devicesOf(address))[0]}`)
  })

  it('stays a users list once it’s published again', async () => {
    await publishAll()
    await attach(current.source, { to: users, type: 'image/png', cid: await cid('people') })
    await publishAll()
    expect(await published({ author: address, path: ['users'] })).toMatchObject({ script: 'users' })
  })
})

describe('walking through a users list', () => {
  let b: ReturnType<typeof testAccount>
  const at = (...rest: Array<string>) => ['people', 'users', getAddress(b.address), ...rest]

  beforeEach(async () => {
    await addUsersList({ path: ['people'], name: 'users' })
    b = testAccount()
    const { source, blocks } = current
    await publishTree({ source, blocks, account: b, tree: { docs: { guide: await cid('guide') } } })
  })

  it('leaves their tree for `published` to read', async () => {
    for(const path of [at(), at('docs'), at('nope')]) {
      expect(await listing({ path })).toMatchObject({ walks: true, layers: [], contents: [], children: [] })
    }
    expect((await listing({ path: ['people', 'nope'] })).walks).toBeUndefined()
    expect(await published({ path: at('docs') })).toEqual(await published({ author: b.address, path: ['docs'] }))
  })

  it('gives the nearest place with the walk’s prefix, or why there’s none', async () => {
    expect(await published({ path: at('docs', 'nope') })).toEqual({ missing: 'path', nearest: at('docs') })
    expect(await published({ path: ['people', 'users', '0xnope'] })).toEqual({ refused: expect.stringContaining('valid address') })
    expect(await published({ path: ['people', 'users', getAddress(address)] }))
    .toEqual({ refused: expect.stringContaining('hasn’t published anything yet') })
  })

  it('reads one device, & its versions', async () => {
    const all = await published({ path: at('docs', 'guide') }) as { contents: Array<{ device: string, uuid: string }> }
    const [{ device, uuid }] = all.contents
    expect(await published({ device, path: at('docs', 'guide') })).toMatchObject({ contents: [{ uuid }] })
    expect(await publishedVersions({ device, path: at('docs', 'guide'), content: uuid })).toHaveLength(1)
  })

  it('never takes what’s added there to the root instead', async () => {
    await expect(spotId({ path: at() })).rejects.toMatchObject({ status: 409 })
    await expect(upsertSpot({ subdirectory: at('mine') })).rejects.toMatchObject({ status: 409 })
  })

  it('goes on through the list in a published tree, even around a loop', async () => {
    await publishAll()
    await signIn(null)
    const mine = ['people', 'users', getAddress(address)]
    const direct = await published({ author: b.address, path: ['docs'] })
    expect(await published({ author: address, path: at('docs') })).toEqual(direct)
    expect(await published({ author: address, path: [...mine, ...at('docs')] })).toEqual(direct)
    expect(await published({ author: address, path: [...mine, ...at('docs', 'nope')] }))
    .toEqual({ missing: 'path', nearest: [...mine, ...at('docs')] })
    const around = Array.from({ length: 12 }, () => mine).flat()
    await expect(published({ author: address, path: around })).rejects.toMatchObject({ status: 508 })
  })
})
