import * as v from 'valibot'
import { command } from '$app/server'
import { publishBlocks } from '#lib/server/blocks.js'
import { rethrow } from '#lib/server/errors.js'
import { g, ownAddress } from '#lib/server/janusgraph.js'
import { prepare } from '#lib/server/publish.js'
import { cleanStaged } from '#lib/server/staging.js'

const PrepareSchema = v.object({
  comment: v.optional(v.pipe(v.string(), v.maxLength(2_000))),
})

/**
 * Stores the staged Spots’ new versions, unpinned, & gives the typed
 * data for the wallet to sign with the plan to commit it by. Where the
 * publisher’s own Kubo stores them, gives `store`: the blocks, & when
 * the Update to sign says it was made.
 */
export const preparePublish = command(PrepareSchema, async ({ comment }) => {
  try {
    const address = (await ownAddress({ throw: true }))!
    const source = g()
    const { blocks, held } = publishBlocks()
    const now = new Date().toISOString()
    const prepared = await prepare({ source, blocks, address, comment, now })
    if(prepared.nothing) {
      await cleanStaged({ source, address })
      return { nothing: true as const }
    }
    return { ...prepared, store: held ? { blocks: held.held(), createdAt: now } : null }
  } catch(err) {
    rethrow('Prepare Publish', err)
  }
})
