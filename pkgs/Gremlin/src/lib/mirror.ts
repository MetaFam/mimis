import type { KuboRPCClient } from 'kubo-rpc-client'
import type { CID } from 'multiformats/cid'
import { encode, topic } from '#lib/gossip.js'

/**
 * Pins the Update at `cid`, & so everything it links, on the
 * publisher’s own Kubo, then announces it from there, so it stays
 * fetchable & heard without the site’s node. Best effort, like the
 * site’s own announcement: the publish is already done.
 */
export async function mirror(
  { ipfs, cid, author, device, sequence, timeout = 120_000 }:
  { ipfs: KuboRPCClient, cid: CID, author: string, device: string, sequence: number, timeout?: number },
) {
  try {
    const signal = AbortSignal.timeout(timeout)
    await ipfs.pin.add(cid, { recursive: true, signal })
    await ipfs.pubsub.publish(topic, encode({ kind: 'update', update: cid, author, device, sequence }), { signal })
    return true
  } catch(err) {
    console.warn({ 'Mirroring the Update failed': cid.toString(), reason: (err as Error).message })
    return false
  }
}
