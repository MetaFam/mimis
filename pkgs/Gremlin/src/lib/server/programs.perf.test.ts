import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import gremlin from 'gremlin'
import * as dagCBOR from '@ipld/dag-cbor'
import { bytesToHex } from 'viem'
import { cidFor } from '#lib/updates.js'
import { locate } from '#lib/server/programs.js'
import { publishedAt } from '#lib/server/published.js'
import {
  memoryBlocks, publishTree, seedUser, testAccount, transaction,
} from '#lib/server/testing.js'

const { statics: __ } = gremlin.process
type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>
let blocks: ReturnType<typeof memoryBlocks>

beforeEach(() => {
  ;({ source, rollback } = transaction())
  blocks = memoryBlocks()
})

afterEach(async () => {
  await rollback()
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

describe('the users Program at scale (017)', () => {
  it('lists 10,000 users in under 2 s (SC-002)', { timeout: 300_000 }, async () => {
    await seedUsers(10_000)
    const { result, ms } = await timed(() => locate({ source, path: ['Mïmis', 'users'] }))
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
      const found = await locate({ source, path: ['Mïmis', 'users', b, ...path] })
      if(!('walk' in found)) throw new Error(`Expected a walk, got ${JSON.stringify(found)}.`)
      return publishedAt({ source, blocks, author: found.walk.owner, path: found.walk.path })
    })
    console.info({ 'SC-003': { direct: direct.ms, walked: walked.ms } })
    expect(walked.result).toEqual(direct.result)
    expect(walked.ms - direct.ms).toBeLessThan(500)
  })
})
