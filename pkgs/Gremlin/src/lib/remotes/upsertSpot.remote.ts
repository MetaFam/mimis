import * as v from 'valibot'
import { command } from '$app/server'
import { rethrow } from '#lib/server/errors.js'
import { g, mergePath, writeLayer } from '#lib/server/janusgraph.js'
import { listing } from './listing.remote'

const NewSpotSchema = v.object({
  containerId: v.optional(v.nullable(v.number())),
  subdirectory: v.array(v.string()),
})

export const upsertSpot = command(
  NewSpotSchema,
  async ({ containerId, subdirectory }) => {
    const now = new Date().toISOString()

    try {
      if(containerId == null) {
        containerId = (await (await writeLayer()).id().next()).value
      }

      const id = (await (
        (await mergePath({ source: g(), containerId, path: subdirectory, now }))
        .id().next()
      )).value

      void listing({ path: subdirectory }).refresh()

      return id
    } catch(err) {
      rethrow('Spot Upsert', err)
    }
  }
)
