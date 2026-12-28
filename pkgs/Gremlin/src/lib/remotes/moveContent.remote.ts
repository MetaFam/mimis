import * as v from 'valibot'
import { error } from '@sveltejs/kit'
import { command } from '$app/server'
import { rethrow } from '#lib/server/errors.js'
import { assertOwned, inTransaction } from '#lib/server/janusgraph.js'
import { relinkContent } from '#lib/server/moves.js'

const MoveContentSchema = v.object({
  what: v.number(),
  from: v.number(),
  to: v.number(),
})

/** Moves a `Content` from one Spot to another. */
export const moveContent = command(
  MoveContentSchema,
  async ({ what, from, to }) => {
    const now = new Date().toISOString()

    try {
      if(from === to) {
        throw error(400, 'The Content is already in that Spot.')
      }
      await assertOwned({ ids: { source: from, destination: to } })

      return await inTransaction(async (source) => {
        const id = await relinkContent({ source, what, from, to, now })
        if(id == null) {
          throw error(400, `Spot #${from} doesn’t hold Content #${what}.`)
        }
        return id
      })
    } catch(err) {
      rethrow('Content Move', err)
    }
  }
)
