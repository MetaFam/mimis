import gremlin from 'gremlin'
import { error } from '@sveltejs/kit'
import { pendingSpots, spotIsPending, treeOf } from '#lib/server/changes.js'
import {
  assertOwned, writeAll, type GraphTraversalSource, type Id,
} from '#lib/server/janusgraph.js'

const { statics: __ } = gremlin.process

const flag = (id: Id, staged: boolean) => (
  staged ? __.V(id).property('staged', true) : __.V(id).properties('staged').drop()
)

/**
 * Stages the Spots in `stage` & unstages those in `unstage`, all or
 * none. How many pending Spots are staged after.
 */
export async function stageSpots(
  { source, address, stage, unstage }: {
    source: GraphTraversalSource
    address: string
    stage: Array<Id>
    unstage: Array<Id>
  },
) {
  const both = stage.find((id) => unstage.includes(id))
  if(both != null) throw error(400, `Spot #${both} can’t be both staged & unstaged.`)
  const pending = await pendingSpots({ source, address })
  const isPending = new Set(pending.map(({ id }) => id))
  const now = new Set(pending.filter(({ staged }) => staged).map(({ id }) => id))

  for(const [ids, staged] of [[stage, true], [unstage, false]] as const) {
    for(const id of ids) {
      // Pending Spots come from `address`’s own tree, so they’re theirs.
      if(isPending.has(id)) continue
      await assertOwned({ source, ids: { Spot: id }, address })
      if(staged) throw error(400, `Spot #${id} has nothing to publish.`)
    }
  }
  await writeAll(source, [
    ...stage.map((id) => flag(id, true)),
    ...unstage.map((id) => flag(id, false)),
  ])
  for(const id of stage) now.add(id)
  for(const id of unstage) now.delete(id)
  return { staged: now.size }
}

/** Unstages the staged Spots with nothing left to publish (R19). */
export async function cleanStaged(
  { source, address }: { source: GraphTraversalSource, address: string },
) {
  const { spots, contents } = await treeOf({ source, address })
  const stale = (
    [...spots.values()]
    .filter((spot) => spot.staged && !spotIsPending(spot, { spots, contents }))
    .map(({ id }) => id)
  )
  await writeAll(source, stale.map((id) => flag(id, false)))
  return stale
}
