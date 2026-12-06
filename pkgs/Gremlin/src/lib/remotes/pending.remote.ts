import { query } from '$app/server'
import { pendingSpots } from '#lib/server/changes.js'
import { rethrow } from '#lib/server/errors.js'
import { g, ownAddress } from '#lib/server/janusgraph.js'

export type { PendingSpot } from '#lib/server/changes.js'

/** The session user’s pending Spots, staged & not. */
export const pending = query(async () => {
  try {
    const address = (await ownAddress({ throw: true }))!
    const spots = await pendingSpots({ source: g(), address })
    return {
      staged: spots.filter(({ staged }) => staged),
      unstaged: spots.filter(({ staged }) => !staged),
    }
  } catch(err) {
    rethrow('Pending', err)
  }
})
