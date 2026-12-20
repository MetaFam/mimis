import { create, type KuboRPCClient } from 'kubo-rpc-client'
import type { CID } from 'multiformats/cid'
import { cidFor } from '#lib/updates.js'

/** A Kubo RPC client, with basic auth for a node behind a proxy. */
export const kuboClient = (
  { url, username, password = '' }: { url: string, username?: string, password?: string },
) => create({
  url: url.replace(/\/+$/, ''),
  ...(username ? {
    headers: {
      authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`,
    },
  } : {}),
})

export interface Blocks {
  put(bytes: Uint8Array): Promise<CID>
  get(cid: CID): Promise<Uint8Array>
  pin(cid: CID, previous?: CID): Promise<void>
  unpin(cid: CID): Promise<void>
}

/** Blocks on the Kubo node `ipfs`, each read & pin giving up after `timeout` ms. */
export function blocksOn(
  ipfs: KuboRPCClient, { timeout, format = 'dag-cbor' }: { timeout: number | string, format?: string },
): Blocks {
  return {
    async put(bytes) {
      const [cid, expected] = await Promise.all([
        ipfs.block.put(bytes, { format, mhtype: 'sha2-256', pin: false }),
        cidFor(bytes),
      ])
      if(!cid.equals(expected)) {
        throw new Error(`CID mismatch: expected ${expected}, got ${cid}.`)
      }
      return expected
    },
    get: (cid) => ipfs.block.get(cid, { timeout }),
    async pin(cid, previous) {
      // `previous` stays pinned until the commit that supersedes it has
      // landed, so a lost race or a failed commit can’t leave the
      // published history unpinned. The timeout is for file data that
      // isn’t on this node, which Kubo would otherwise seek forever.
      if(previous) {
        await ipfs.pin.update(previous, cid, { unpin: false, timeout })
      } else {
        await ipfs.pin.add(cid, { recursive: true, timeout })
      }
    },
    async unpin(cid) {
      await ipfs.pin.rm(cid)
    },
  }
}
