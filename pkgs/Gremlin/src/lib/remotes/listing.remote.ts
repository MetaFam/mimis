import * as v from 'valibot'
import { query } from '$app/server'
import { error, isHttpError } from '@sveltejs/kit'
import settings from '#lib/settings.svelte.js'
import { g, writeLayer } from '#lib/server/janusgraph.js'
import { listingAt, type Listed, type Listing as Of } from '#lib/server/listing.js'
import { systemChild } from '#lib/server/programs.js'

export type { Content } from '#lib/server/listing.js'
export type Child = Listed
export type Listing = Of<Listed>

const ListingSchema = v.object({
  path: v.array(v.string()),
  options: v.optional(v.object({
    maxMountDepth: v.optional(v.number(), 10),
  })),
})

/**
 * Everything shown for a cursor at `path`: the `Content` on the Spots
 * it resolves to, the Spots they `CONTAINS`, & the same from all
 * their `MOUNT`ed layers, merged by precedence.
 */
export const listing = query(
  ListingSchema,
  async ({ path = [], options: { maxMountDepth = 10 } = {} }) => {
    try {
      path = path.filter(Boolean)
      const result = await listingAt({
        source: g(),
        from: await writeLayer(),
        path,
        maxDepth: maxMountDepth,
      })
      if(settings.debugging) {
        console.debug({ Listing: { result, path } })
      }
      if(path.length > 0) return result
      return { ...result, children: [...result.children, await systemChild(g())] }
    } catch(err) {
      if(isHttpError(err)) {
        throw err
      }
      let { message: msg } = err as Error
      if((err as Error).name === 'TypeError') {
        msg = (
          'Connection Error: Could not connect to JanusGraph'
          + ` @ ${settings.janusGraphURL}.`
        )
      }
      console.error({ listing: err, stack: (err as Error)?.stack })
      throw error(500, `Listing: "${msg}"`)
    }
  }
)
