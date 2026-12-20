import gremlin from 'gremlin'
import * as dagCBOR from '@ipld/dag-cbor'
import { error } from '@sveltejs/kit'
import { CID } from 'multiformats/cid'
import { digestOf, MalformedUpdate, validateUpdate } from '#lib/updates.js'
import type { Blocks } from '#lib/server/kubo.js'
import { mergeDevice, type GraphTraversalSource } from '#lib/server/devices.js'

const { statics: __ } = gremlin.process

const malformed = (reason: string) => (
  error(400, `That Update is malformed: ${reason}.`)
)

/**
 * Records the Update at `cid` under its author’s `User` → `Device` →
 * `Updates`, unless that Device already has one with its digest.
 */
export async function recordUpdate(
  { source, blocks, cid, now, via }:
  {
    source: GraphTraversalSource
    blocks: Pick<Blocks, 'get'>
    cid: string
    now: string
    via: 'publish' | 'record' | 'gossip'
  },
) {
  let parsed: CID
  try {
    parsed = CID.parse(cid)
  } catch {
    throw error(400, `“${cid}” isn’t a CID.`)
  }
  let bytes: Uint8Array
  try {
    bytes = await blocks.get(parsed)
  } catch(err) {
    throw error(504, `Fetching Update ${cid} failed: ${(err as Error).message}`)
  }
  let value: unknown
  try {
    value = dagCBOR.decode(bytes)
  } catch {
    throw malformed('it isn’t DAG-CBOR')
  }
  let update
  try {
    update = await validateUpdate(value)
  } catch(err) {
    if(err instanceof MalformedUpdate) throw malformed(err.reason)
    throw err
  }

  const digest = digestOf(update)
  const { author, device, sequence } = update
  const updates = await mergeDevice({ source, address: author, device, now })
  const { value: added } = await (
    source.V(updates)
    .as('updates')
    .coalesce(
      __.out('SPANS').has('Update', 'digest', digest).constant(false),
      (
        __.addV('Update')
        .property('cid', cid)
        .property('sequence', sequence)
        .property('digest', digest)
        .property('createdAt', now)
        .property('source', via)
        .addE('SPANS')
        .from_('updates')
        .property('createdAt', now)
        .constant(true)
      ),
    )
    .next()
  )
  return { recorded: added === true, author, device, sequence }
}
