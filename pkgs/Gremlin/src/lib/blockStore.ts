import type { KuboRPCClient } from 'kubo-rpc-client'
import type { CID } from 'multiformats/cid'
import { cidFor } from '#lib/updates.js'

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

const CONCURRENCY = 16

export async function putAll(
  blocks: Blocks, items: Array<{ bytes: Uint8Array }>,
) {
  for(let start = 0; start < items.length; start += CONCURRENCY) {
    await Promise.all(
      items.slice(start, start + CONCURRENCY).map(({ bytes }) => (
        blocks.put(bytes)
      ))
    )
  }
}

/**
 * Blocks kept in memory, for a server that stores none of its own: the
 * publisher’s Kubo stores & pins them, so pins here do nothing.
 */
export interface HeldBlocks extends Blocks {
  /** Every block put, each once, in the order first put. */
  held(): Array<Uint8Array>
}

export function heldBlocks(): HeldBlocks {
  const store = new Map<string, Uint8Array>()
  return {
    held: () => [...store.values()],
    async put(bytes: Uint8Array) {
      const cid = await cidFor(bytes)
      if(!store.has(cid.toString())) store.set(cid.toString(), bytes)
      return cid
    },
    async get(cid: CID) {
      const bytes = store.get(cid.toString())
      if(!bytes) throw new Error(`Block ${cid} isn’t held here.`)
      return bytes
    },
    async pin() {},
    async unpin() {},
  }
}
