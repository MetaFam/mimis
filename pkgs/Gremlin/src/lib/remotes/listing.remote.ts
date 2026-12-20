import * as v from 'valibot'
import { query } from '$app/server'
import { error, isHttpError } from '@sveltejs/kit'
import settings from '#lib/settings.svelte.js'
import { g, writeLayer } from '#lib/server/janusgraph.js'
import { crossing, listingAt, type Listed, type Listing as Of } from '#lib/server/listing.js'
import { computed, run, systemChild } from '#lib/server/programs.js'
import { storeIcons } from '#lib/server/systemIcons.js'

export type { Content } from '#lib/server/listing.js'
export type Child = Listed
export type Listing = Of<Listed> & {
  /** `path` goes on through a script into a published tree, for `published` to read. */
  walks?: true
}

const ListingSchema = v.object({
  path: v.array(v.string()),
  options: v.optional(v.object({
    maxMountDepth: v.optional(v.number(), 10),
  })),
})

/**
 * Everything shown for a cursor at `path`: the `Content` on the Spots
 * it resolves to, the Spots they `CONTAINS`, & the same from all
 * their `MOUNT`ed layers, merged by precedence, or, for a Spot with a
 * script, what it lists.
 */
export const listing = query(
  ListingSchema,
  async ({ path = [], options: { maxMountDepth = 10 } = {} }): Promise<Listing> => {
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
      const { script } = result
      if(script != null) {
        const found = await run({ source: g(), script, at: path, rest: [] })
        if('walk' in found) return { ...result, walks: true }
        return { ...result, children: computed(script, found.entries) }
      }
      if(path.length > 1 && result.layers.length === 0) {
        const crossed = await crossing({
          source: g(), from: await writeLayer(), path, maxDepth: maxMountDepth,
        })
        return { ...result, ...(crossed ? { walks: true } : {}) }
      }
      if(path.length > 0) return result
      await storeIcons()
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
