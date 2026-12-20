import { describe, expect, it, vi } from 'vitest'
import * as dagCBOR from '@ipld/dag-cbor'
import { CID } from 'multiformats/cid'
import { heldBlocks, putAll } from '#lib/blockStore.js'
import { cidFor } from '#lib/updates.js'

const bytesOf = (value: unknown) => dagCBOR.encode(value)

describe('heldBlocks', () => {
  it('gives back what was put, by its CID', async () => {
    const blocks = heldBlocks()
    const bytes = bytesOf({ hat: 'ü𝔈' })
    const cid = await blocks.put(bytes)
    expect(cid.equals(await cidFor(bytes))).toBe(true)
    expect(await blocks.get(cid)).toEqual(bytes)
  })

  it('holds each block once, in the order first put', async () => {
    const blocks = heldBlocks()
    const [a, b] = [bytesOf({ a: 1 }), bytesOf({ b: 2 })]
    await blocks.put(a)
    await blocks.put(b)
    await blocks.put(a)
    expect(blocks.held()).toEqual([a, b])
  })

  it('refuses a block it doesn’t hold', async () => {
    const cid = await cidFor(bytesOf({ missing: true }))
    await expect(heldBlocks().get(cid)).rejects.toThrow(`Block ${cid} isn’t held here.`)
  })

  it('pins & unpins nothing, as the publisher’s node does that', async () => {
    const blocks = heldBlocks()
    const cid = await blocks.put(bytesOf({ pinned: false }))
    await expect(blocks.pin(cid, CID.parse(cid.toString()))).resolves.toBeUndefined()
    await expect(blocks.unpin(cid)).resolves.toBeUndefined()
    expect(blocks.held()).toHaveLength(1)
  })
})

describe('putAll', () => {
  it('puts every block, at most 16 at a time', async () => {
    let running = 0
    let most = 0
    const put = vi.fn(async (bytes: Uint8Array) => {
      running++
      most = Math.max(most, running)
      await new Promise((resolve) => setTimeout(resolve, 1))
      running--
      return cidFor(bytes)
    })
    const items = Array.from({ length: 40 }, (_, idx) => ({ bytes: bytesOf({ idx }) }))
    await putAll({ put } as never, items)
    expect(put).toHaveBeenCalledTimes(40)
    expect(most).toBe(16)
  })
})
