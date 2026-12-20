import type { KuboRPCClient } from 'kubo-rpc-client'
import type { CID } from 'multiformats/cid'
import { encode, topic } from '#lib/gossip.js'

/** Whether `ipfs` already holds `cid` pinned, with everything it links. */
const holds = async (ipfs: KuboRPCClient, cid: CID, signal: AbortSignal) => {
  try {
    for await (const _ of ipfs.pin.ls({ paths: [cid], type: 'recursive', signal })) return true
  } catch {
    // Kubo answers “not pinned” with an error.
  }
  return false
}

/**
 * Pins the Update at `cid`, & so everything it links, on the
 * publisher’s own Kubo, then announces it from there, so it stays
 * fetchable & heard without the site’s node. A node that already holds
 * it is usually the site’s own, which stored & announced it already.
 * Best effort, like the site’s announcement: the publish is done.
 */
export async function mirror(
  { ipfs, cid, author, device, sequence, timeout = 120_000 }:
  { ipfs: KuboRPCClient, cid: CID, author: string, device: string, sequence: number, timeout?: number },
): Promise<'mirrored' | 'held' | 'failed'> {
  try {
    const signal = AbortSignal.timeout(timeout)
    if(await holds(ipfs, cid, signal)) return 'held'
    await ipfs.pin.add(cid, { recursive: true, signal })
    await ipfs.pubsub.publish(topic, encode({ kind: 'update', update: cid, author, device, sequence }), { signal })
    return 'mirrored'
  } catch(err) {
    console.warn({ 'Mirroring the Update failed': cid.toString(), reason: (err as Error).message })
    return 'failed'
  }
}
