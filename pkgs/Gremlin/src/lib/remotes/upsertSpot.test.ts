// Not `upsertSpot.remote.test.ts`: SvelteKit takes any `*.remote.*`
// file for a module of remote functions.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type * as v from 'valibot'
import { upsertSpot } from '#lib/remotes/upsertSpot.remote.js'
import { createSessionToken } from '#lib/server/auth.js'
import {
  seedTree, seedUser, testAccount, transaction, type Id,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

const { current, g } = vi.hoisted(() => ({
  current: {
    source: undefined as unknown as Source,
    request: new Request('http://localhost/'),
    address: '',
  },
  g: vi.fn(),
}))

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
    query: () => Object.assign(() => ({ refresh: async () => {} }), { __: { type: 'query' } }),
  }
})

vi.mock('#lib/server/janusgraph.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#lib/server/janusgraph.js')>()
  // Until a test sets its transaction, so `transaction()` gets the real one.
  g.mockImplementation(() => current.source ?? actual.g())
  return {
    ...actual,
    g,
    writeLayer: async () => actual.layerOf(current.address, current.source),
  }
})

let rollback: () => Promise<void>
let root: Id
let docs: Id

/** The names `id` contains. */
const names = async (id: Id) => (
  (await current.source.V(id).outE('CONTAINS').values('path').toList()).sort()
)

beforeEach(async () => {
  let source: Source
  ;({ source, rollback } = transaction())
  current.source = source
  current.address = testAccount().address.toLowerCase()
  ;({ root } = await seedUser(source, { address: current.address }))
  docs = (await seedTree(source, { root, tree: { docs: {} } })).get('docs')!
  const { token } = await createSessionToken(current.address)
  current.request = new Request('http://localhost/', {
    headers: { authorization: `Bearer ${token}` },
  })
})

afterEach(async () => {
  await rollback()
  current.source = undefined as unknown as Source
})

describe('upsertSpot and the system’s folder (017 FR-001)', () => {
  it.each([
    ['the root it finds', () => ({ subdirectory: ['Mïmis'] })],
    ['the root it’s given', () => ({ containerId: root as number, subdirectory: ['Mïmis'] })],
  ])('refuses “Mïmis” at %s', async (_, args) => {
    await expect(upsertSpot(args())).rejects.toMatchObject({
      status: 409, body: { message: '“Mïmis” at the root is the system’s folder.' },
    })
    expect(await names(root)).toEqual(['docs'])
  })

  it('makes “Mïmis” in a folder, by path or by id', async () => {
    await upsertSpot({ subdirectory: ['docs', 'Mïmis'] })
    expect(await names(docs)).toEqual(['Mïmis'])
    const other = (await seedTree(current.source, { root, tree: { other: {} } })).get('other')!
    await upsertSpot({ containerId: other as number, subdirectory: ['Mïmis'] })
    expect(await names(other)).toEqual(['Mïmis'])
  })
})
