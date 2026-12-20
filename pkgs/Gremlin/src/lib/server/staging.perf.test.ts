import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { pendingSpots } from '#lib/server/changes.js'
import { stageSpots } from '#lib/server/staging.js'
import {
  seedUser, seedWide, testAccount, transaction,
} from '#lib/server/testing.js'

type Source = ReturnType<typeof transaction>['source']

let source: Source
let rollback: () => Promise<void>

beforeEach(() => {
  ;({ source, rollback } = transaction())
})

afterEach(async () => {
  await rollback()
})

describe('staging a subtree of 1,000 Spots (016 SC-002)', () => {
  it('stages & unstages 1,000 Spots in under 2 s (SC-002)', { timeout: 120_000 }, async () => {
    const address = testAccount().address.toLowerCase()
    const { root } = await seedUser(source, { address })
    await seedWide(source, { under: root, names: Array.from({ length: 1000 }, (_, i) => `spot ${i}`) })
    const ids = (await pendingSpots({ source, address })).map(({ id }) => id)
    expect(ids.length).toBeGreaterThanOrEqual(1000)

    for(const staged of [true, false]) {
      const start = performance.now()
      const result = await stageSpots({ source, address, ...(staged ? { stage: ids, unstage: [] } : { stage: [], unstage: ids }) })
      const took = performance.now() - start
      expect(result).toEqual({ staged: staged ? ids.length : 0 })
      expect(took).toBeLessThan(2000)
    }
  })
})

describe('staging one Spot among 1,000 pending (020 SC-002)', () => {
  it('stages & unstages it in under 1 s each', { timeout: 120_000 }, async () => {
    const address = testAccount().address.toLowerCase()
    const { root } = await seedUser(source, { address })
    await seedWide(source, { under: root, names: Array.from({ length: 1000 }, (_, i) => `spot ${i}`) })
    const [, one] = (await pendingSpots({ source, address })).map(({ id }) => id)

    for(const change of [{ stage: [one], unstage: [] }, { stage: [], unstage: [one] }]) {
      const start = performance.now()
      await stageSpots({ source, address, ...change })
      expect(performance.now() - start).toBeLessThan(1000)
    }
  })
})
