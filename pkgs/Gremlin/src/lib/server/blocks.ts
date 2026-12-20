import { PUBLISH_KUBO } from '$app/env/private'
import settings from '#lib/settings.svelte.js'
import { heldBlocks, type HeldBlocks } from '#lib/blockStore.js'
import { getIPFS } from '#lib/server/ipfs.js'
import { blocksOn, type Blocks } from '#lib/server/kubo.js'

export type { Blocks }
export { putAll } from '#lib/blockStore.js'

export const kuboBlocks = ({ format = 'dag-cbor' } = {}) => (
  blocksOn(getIPFS(), { timeout: settings.ipfsTimeout, format })
)

/**
 * Where a publish stores its blocks: the server’s own Kubo, or, with
 * `PUBLISH_KUBO=publisher`, `held` here for the publisher’s browser to
 * store, pin, & announce on theirs, for a server with no Kubo it reaches.
 */
export const publishBlocks = (): { blocks: Blocks, held: HeldBlocks | null } => {
  if(PUBLISH_KUBO !== 'publisher') return { blocks: kuboBlocks(), held: null }
  const held = heldBlocks()
  return { blocks: held, held }
}
