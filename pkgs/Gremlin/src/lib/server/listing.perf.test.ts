import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  assembleListing, layerRows, listingAt, resolveSpots,
} from '#lib/server/listing.js'
import { addSpot, seedWide, transaction, type Id } from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>

beforeEach(() => {
  ;({ source, rollback } = transaction())
})

afterEach(async () => {
  await rollback()
})

/** The fastest of `runs` timings of `task`, in milliseconds. */
const fastest = async (task: () => Promise<unknown>, runs = 3) => {
  let best = Infinity
  for(let run = 0; run < runs; run++) {
    const start = performance.now()
    await task()
    best = Math.min(best, performance.now() - start)
  }
  return best
}

describe('counting a listing’s children (SC-003)', () => {
  it('adds at most 100 ms to listing 100 Spots of 10 & one of 1,000', { timeout: 300_000 }, async () => {
    const root = await addSpot(source)
    await seedWide(source, { under: root, names: Array.from({ length: 100 }, (_, i) => `spot ${i}`) })
    const children = await source.V(root).out('CONTAINS').id().toList() as Array<Id>
    for(const under of children) {
      await seedWide(source, { under, names: Array.from({ length: 10 }, (_, i) => `item ${i}`) })
    }
    await seedWide(source, { under: root, names: ['big'] })
    const big = (await source.V(root).outE('CONTAINS').has('path', 'big').inV().id().next()).value as Id
    await seedWide(source, { under: big, names: Array.from({ length: 1_000 }, (_, i) => `item ${i}`) })

    const from = () => source.V(root)
    const uncounted = await fastest(async () => (
      assembleListing(await layerRows({
        source, starts: await resolveSpots({ source, from: from(), path: [] }),
      }))
    ))
    const counted = await fastest(() => listingAt({ source, from: from(), path: [] }))
    const { children: listed } = await listingAt({ source, from: from(), path: [] })
    expect(listed).toHaveLength(101)
    expect(listed.find(({ name }) => name === 'big')!.childCount).toBe(1_000)
    expect(counted - uncounted).toBeLessThanOrEqual(100)
  })
})
