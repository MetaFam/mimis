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

const { current, inTransaction, refreshed } = vi.hoisted(() => {
  const current = {
    source: undefined as unknown as Source,
    request: new Request('http://localhost/'),
  }
  return {
    current,
    /** Any query’s `refresh()`. */
    refreshed: vi.fn(),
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
      Object.assign(() => ({ refresh: refreshed, then: () => run() }), { __: { type: 'query' } })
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

describe('stage (016 FR-006, 020 R5)', () => {
  it('stages many Spots in one transaction', async () => {
    const [a, s] = [ids.get('a')!, ids.get('a/s')!]
    expect(await stage({ stage: [a, s], unstage: [] })).toEqual({ staged: 2 })
    expect(inTransaction).toHaveBeenCalledOnce()
    expect(await staged()).toEqual([a, s].sort())
  })

  it('stages some & unstages others in one transaction', async () => {
    const [a, s, b] = [ids.get('a')!, ids.get('a/s')!, ids.get('b')!]
    await stage({ stage: [a, s], unstage: [] })
    inTransaction.mockClear()
    expect(await stage({ stage: [b], unstage: [a] })).toEqual({ staged: 2 })
    expect(inTransaction).toHaveBeenCalledOnce()
    expect(await staged()).toEqual([s, b].sort())
  })

  it('passes a refusal through as it is, staging none', async () => {
    const { root: theirs } = await seedUser(source, { address: newAddress() })
    await expect(stage({ stage: [ids.get('a')!, theirs], unstage: [] }))
    .rejects.toMatchObject({ status: 403 })
    expect(await staged()).toEqual([])
  })

  it.each([
    ['both lists empty', { stage: [], unstage: [] }],
    ['no `unstage`', { stage: [1] }],
    ['no `stage`', { unstage: [1] }],
    ['the old `ids` shape', { ids: [1], staged: true }],
    ['the old `all`', { all: true }],
  ])('refuses %s with a 400, opening no transaction', async (_, input) => {
    await expect(stage(input as never)).rejects.toMatchObject({ status: 400 })
    expect(inTransaction).not.toHaveBeenCalled()
  })

  it('refuses an id in both lists with a 400, staging none', async () => {
    const a = ids.get('a')!
    await expect(stage({ stage: [a], unstage: [a] })).rejects.toMatchObject({ status: 400 })
    expect(await staged()).toEqual([])
  })

  it('refreshes no query, as the dialog keeps its own copy (020 R1)', async () => {
    refreshed.mockClear()
    await stage({ stage: [ids.get('a')!], unstage: [] })
    expect(refreshed).not.toHaveBeenCalled()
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
    // A 403 for someone else’s Spot means it got past making the root.
    await expect(stage({ stage: [], unstage: [ids.get('a')!] })).rejects.toMatchObject({ status: 403 })
    expect(await roots(fresh)).toBe(1)
  })

  it('refuses no session with a 401, making no one', async () => {
    current.request = new Request('http://localhost/')
    const before = await users()
    await expect(stage({ stage: [], unstage: [ids.get('a')!] })).rejects.toMatchObject({ status: 401 })
    expect(await users()).toBe(before)
  })
})
