import * as v from 'valibot'
import { command } from '$app/server'
import { rethrow } from '#lib/server/errors.js'
import { inTransaction, ownAddress } from '#lib/server/janusgraph.js'
import { stageSpots } from '#lib/server/staging.js'

const Ids = v.array(v.union([v.number(), v.string()]))
const StageSchema = v.pipe(
  v.object({ stage: Ids, unstage: Ids }),
  v.check(({ stage, unstage }) => stage.length + unstage.length > 0, 'Nothing to stage or unstage.'),
)

/**
 * Stages some Spots for publishing & unstages others, all or none.
 * It leaves `pending()` alone: the publish dialog applies the change to
 * its own copy, so the tree isn’t walked a second time for every click.
 */
export const stage = command(StageSchema, async (input) => {
  try {
    const address = (await ownAddress({ throw: true }))!
    return await inTransaction((source) => (
      stageSpots({ source, address, ...input })
    ))
  } catch(err) {
    rethrow('Stage', err)
  }
})
