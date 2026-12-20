import settings from '#lib/settings.svelte.js'
import { getIPFS } from '#lib/server/ipfs.js'
import { blocksOn, type Blocks } from '#lib/server/kubo.js'

export type { Blocks }

const CONCURRENCY = 16

export const kuboBlocks = ({ format = 'dag-cbor' } = {}) => (
  blocksOn(getIPFS(), { timeout: settings.ipfsTimeout, format })
)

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
