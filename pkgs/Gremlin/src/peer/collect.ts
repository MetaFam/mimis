import { decode } from '#lib/gossip.js'
import type { GraphTraversalSource } from '#lib/server/devices.js'
import type { Blocks } from '#lib/server/kubo.js'
import { recordUpdate } from '#lib/server/received.js'

export type Transact = <T>(work: (source: GraphTraversalSource) => Promise<T>) => Promise<T>

export type Outcome =
  | { recorded: true, author: string, device: string, sequence: number }
  | { skipped: string }
  | { dropped: string }

const reasonOf = (err: unknown) => (
  (err as { body?: { message?: string } }).body?.message ?? (err as Error).message
)

/**
 * Handles one message from the channel. Nothing about a dropped
 * announcement is kept, so the same address announced later is tried
 * again (FR-008).
 */
export function collector(
  { transact, blocks, now }:
  { transact: Transact, blocks: Pick<Blocks, 'get'>, now: () => string },
) {
  const inFlight = new Set<string>()
  return async (bytes: Uint8Array): Promise<Outcome> => {
    const decoded = decode(bytes)
    if(!decoded.ok) return { dropped: decoded.reason }
    const { message } = decoded
    if(message.kind !== 'update') return { skipped: `${message.kind} isn’t handled here` }
    const cid = message.update.toString()
    if(inFlight.has(cid)) return { skipped: 'it’s already being fetched' }
    inFlight.add(cid)
    try {
      const known = await transact((source) => source.V().has('Update', 'cid', cid).hasNext())
      if(known) return { skipped: 'it’s already recorded' }
      let result: Awaited<ReturnType<typeof recordUpdate>>
      try {
        result = await transact((source) => recordUpdate({ source, blocks, cid, now: now(), via: 'gossip' }))
      } catch(err) {
        return { dropped: reasonOf(err) }
      }
      const { recorded, author, device, sequence } = result
      return recorded ? { recorded, author, device, sequence } : { skipped: 'it’s already recorded' }
    } finally {
      inFlight.delete(cid)
    }
  }
}
