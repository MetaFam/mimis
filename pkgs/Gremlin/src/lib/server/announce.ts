import type { KuboRPCClient } from 'kubo-rpc-client'
import type { CID } from 'multiformats/cid'
import { encode, topic } from '#lib/gossip.js'
import type { GraphTraversalSource } from '#lib/server/devices.js'

/**
 * Announces the Update at `cid` on the channel & notes when, & to how
 * many peers, on its vertex. Best effort: a publish never waits on it
 * or fails because of it (FR-002), & a missed one is caught by the
 * peer’s re-announcing.
 */
export async function announce(
  { ipfs, source, cid, author, device, sequence, now, timeout = 5_000 }:
  {
    ipfs: KuboRPCClient
    source: GraphTraversalSource
    cid: CID
    author: string
    device: string
    sequence: number
    now: string
    timeout?: number
  },
) {
  try {
    const signal = AbortSignal.timeout(timeout)
    await ipfs.pubsub.publish(topic, encode({ kind: 'update', update: cid, author, device, sequence }), { signal })
    const peers = await ipfs.pubsub.peers(topic, { signal })
    await (
      source.V().has('Update', 'cid', cid.toString())
      .property('announcedAt', now)
      .property('announcedTo', peers.length)
      .toList()
    )
    return true
  } catch(err) {
    console.warn({ 'Announcing failed': cid.toString(), reason: (err as Error).message })
    return false
  }
}
