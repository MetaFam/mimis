// Not `stage.remote.test.ts`: SvelteKit takes any `*.remote.*` file
// for a module of remote functions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as v from 'valibot'
import { stage } from '#lib/remotes/stage.remote.js'
import { createSessionToken } from '#lib/server/auth.js'
import { pendingSpots } from '#lib/server/changes.js'
import {
  seedTree, seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

const { current, inTransaction } = vi.hoisted(() => {
  const current = {
    source: undefined as unknown as Source,
    request: new Request('http://localhost/'),
  }
  return {
    current,
    // In the test’s own transaction, so the rollback undoes it.
    inTransaction: vi.fn(async (work: (source: Source) => Promise<unknown>) => (
      work(current.source)
    )),
  }
})

vi.mock('$app/server', async (importOriginal) => {
  const { error } = await import('@sveltejs/kit')
  return {
    ...(await importOriginal<typeof import('$app/server')>()),
    getRequestEvent: () => ({ request: current.request }),
    /** As SvelteKit runs one: its argument checked by its schema. */
    command: (schema: v.GenericSchema, run: (arg: unknown) => unknown) => (
      Object.assign(
        async (arg: unknown) => {
          const result = await schema['~standard'].validate(arg)
          if(result.issues) throw error(400, 'Bad Request')
          return run(result.value)
        },
        { __: { type: 'command' } },
      )
    ),
    query: (run: () => unknown) => (
      Object.assign(() => ({ refresh: vi.fn(), then: () => run() }), { __: { type: 'query' } })
    ),
  }
})

vi.mock('#lib/server/janusgraph.js', async (importOriginal) => {
  const actual = (
    await importOriginal<typeof import('#lib/server/janusgraph.js')>()
  )
  return {
    ...actual,
    assertOwned: (args: Parameters<typeof actual.assertOwned>[0]) => (
      actual.assertOwned({ source: current.source, ...args })
    ),
    inTransaction,
    ownAddress: (opts?: { throw?: boolean }) => actual.ownAddress(opts, current.source),
  }
})

let source: Source
let rollback: () => Promise<void>
let address: string
let ids: Map<string, Id>

const newAddress = () => testAccount().address.toLowerCase()
const staged = async () => (
  (await pendingSpots({ source, address }))
  .filter(({ staged }) => staged)
  .map(({ id }) => id)
  .sort()
)

beforeEach(async () => {
  ;({ source, rollback } = transaction())
  current.source = source
  address = newAddress()
  const { root } = await seedUser(source, { address })
  ids = await seedTree(source, { root, tree: { a: { s: {} }, b: {} } })
  const { token } = await createSessionToken(address)
  current.request = new Request('http://localhost/', {
    headers: { authorization: `Bearer ${token}` },
  })
  inTransaction.mockClear()
})

afterEach(async () => {
  vi.restoreAllMocks()
  await rollback()
})

describe('stage (016 FR-006)', () => {
  it('stages many Spots in one transaction', async () => {
    const [a, s] = [ids.get('a')!, ids.get('a/s')!]
    expect(await stage({ ids: [a, s], staged: true })).toEqual({ staged: 2 })
    expect(inTransaction).toHaveBeenCalledOnce()
    expect(await staged()).toEqual([a, s].sort())
  })

  it('stages everything in one transaction', async () => {
    expect(await stage({ all: true })).toEqual({ staged: 4 })
    expect(inTransaction).toHaveBeenCalledOnce()
  })

  it('passes a refusal through as it is, staging none', async () => {
    const { root: theirs } = await seedUser(source, { address: newAddress() })
    await expect(stage({ ids: [ids.get('a')!, theirs], staged: true }))
    .rejects.toMatchObject({ status: 403 })
    expect(await staged()).toEqual([])
  })

  it('refuses an empty list with a 400, opening no transaction', async () => {
    await expect(stage({ ids: [], staged: true }))
    .rejects.toMatchObject({ status: 400 })
    expect(inTransaction).not.toHaveBeenCalled()
  })
})

describe('stage for a new user (018 FR-003)', () => {
  const users = async () => (await source.V().hasLabel('User').count().next()).value
  const roots = async (of: string) => (
    (await source.V().has('User', 'address', of).out('WRITES').count().next()).value
  )

  it('makes a new user’s root, rather than failing for want of one', async () => {
    const fresh = newAddress()
    const { token } = await createSessionToken(fresh)
    current.request = new Request('http://localhost/', {
      headers: { authorization: `Bearer ${token}` },
    })
    await expect(stage({ all: true })).resolves.toBeDefined()
    expect(await roots(fresh)).toBe(1)
  })

  it('refuses no session with a 401, making no one', async () => {
    current.request = new Request('http://localhost/')
    const before = await users()
    await expect(stage({ all: true })).rejects.toMatchObject({ status: 401 })
    expect(await users()).toBe(before)
  })
})
