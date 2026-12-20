import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import gremlin from 'gremlin'
import * as dagCBOR from '@ipld/dag-cbor'
import { bytesToHex } from 'viem'
import { cidFor } from '#lib/updates.js'
import { run } from '#lib/server/programs.js'
import { publishedAt } from '#lib/server/published.js'
import {
  memoryBlocks, publishTree, seedUser, testAccount, transaction,
} from '#lib/server/testing.js'
import { GET } from '../../routes/api/picture/[...path]/+server.js'

const { statics: __ } = gremlin.process
type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let blocks: ReturnType<typeof memoryBlocks>

// The picture endpoint reads through `g()` & `kuboBlocks()`.
const { current } = vi.hoisted(() => ({
  current: {
    source: undefined as Source | undefined,
    blocks: undefined as ReturnType<typeof memoryBlocks> | undefined,
  },
}))

vi.mock('#lib/server/janusgraph.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('#lib/server/janusgraph.js')>()
  return { ...actual, g: () => current.source ?? actual.g() }
})

vi.mock('#lib/server/blocks.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('#lib/server/blocks.js')>()),
  kuboBlocks: () => current.blocks,
}))

beforeEach(() => {
  ;({ source, rollback } = transaction())
  blocks = memoryBlocks()
  current.source = source
  current.blocks = blocks
})

afterEach(async () => {
  await rollback()
  current.source = undefined
})

const timed = async <T>(read: () => Promise<T>) => {
  const started = performance.now()
  const result = await read()
  return { result, ms: performance.now() - started }
}

/** `count` more `User`s, `INCLUDES`d by `Users`, 500 to a request. */
async function seedUsers(count: number) {
  await seedUser(source, { address: testAccount().address.toLowerCase() })
  const { value: users } = await source.V().hasLabel('Users').id().next()
  for(let start = 0; start < count; start += 500) {
    const batch = Array.from({ length: Math.min(500, count - start) }, () => (
      bytesToHex(crypto.getRandomValues(new Uint8Array(20)))
    ))
    await (
      source.inject(batch)
      .unfold()
      .as('address')
      .addV('User')
      .property('address', __.select('address'))
      .addE('INCLUDES')
      .from_(__.V(users))
      .count()
      .next()
    )
  }
}

describe('the users script at scale (017)', () => {
  it('lists 10,000 users in under 2 s (SC-002)', { timeout: 300_000 }, async () => {
    await seedUsers(10_000)
    const { result, ms } = await timed(() => run({ source, script: 'users', at: ['users'], rest: [] }))
    console.info({ 'SC-002': { ms } })
    expect((result as { entries: Array<unknown> }).entries.length).toBeGreaterThanOrEqual(10_000)
    expect(ms).toBeLessThan(2_000)
  })

  it('walks into a tree within 0.5 s of its own link (SC-003)', { timeout: 300_000 }, async () => {
    await seedUsers(10_000)
    const account = testAccount()
    const b = account.address.toLowerCase()
    const intro = (await cidFor(dagCBOR.encode({ file: 'intro' }))).toString()
    await publishTree({ source, blocks, account, tree: { docs: { guide: { intro } } } })
    const path = ['docs', 'guide']
    // Warmed once each, so neither pays for the other’s cold reads.
    await publishedAt({ source, blocks, author: b, path })
    const direct = await timed(() => publishedAt({ source, blocks, author: b, path }))
    const walked = await timed(async () => {
      const found = await run({ source, script: 'users', at: ['users'], rest: [b, ...path] })
      if(!('walk' in found)) throw new Error(`Expected a walk, got ${JSON.stringify(found)}.`)
      return publishedAt({ source, blocks, author: found.walk.owner, path: found.walk.path })
    })
    console.info({ 'SC-003': { direct: direct.ms, walked: walked.ms } })
    expect(walked.result).toEqual(direct.result)
    expect(walked.ms - direct.ms).toBeLessThan(500)
  })

  it('resolves 20 users’ pictures in under 2 s (SC-002)', { timeout: 300_000 }, async () => {
    await seedUsers(10_000)
    const addresses: Array<string> = []
    for(let n = 0; n < 20; n++) {
      const account = testAccount()
      const picture = (await cidFor(dagCBOR.encode({ picture: n }))).toString()
      await publishTree({ source, blocks, account, tree: {}, contents: [{ cid: picture, type: 'image/png' }] })
      addresses.push(account.address.toLowerCase())
    }
    const { result, ms } = await timed(async () => {
      const statuses: Array<number> = []
      for(const address of addresses) {
        const response = await GET({ params: { path: `users/${address}` }, cookies: { get: () => undefined } } as unknown as Parameters<typeof GET>[0])
        statuses.push(response.status)
      }
      return statuses
    })
    console.info({ 'SC-002 pictures': { ms } })
    expect(result).toEqual(Array(20).fill(302))
    expect(ms).toBeLessThan(2_000)
  })
})
