import * as v from 'valibot'
import { CID } from 'multiformats/cid'
import { command } from '$app/server'
import { announce } from '#lib/server/announce.js'
import { publishBlocks } from '#lib/server/blocks.js'
import { rethrow } from '#lib/server/errors.js'
import { getIPFS } from '#lib/server/ipfs.js'
import { g, ownAddress } from '#lib/server/janusgraph.js'
import { commitInTransaction } from '#lib/server/publish.js'
import { pending } from './pending.remote'

const CommitSchema = v.object({
  plan: v.string(),
  signature: v.pipe(v.string(), v.regex(/^0x[0-9a-f]{130}$/i)),
})

/**
 * Stores & pins the signed Update, & marks what it published. Where the
 * publisher’s own Kubo holds it, they pin & announce it themselves.
 */
export const commitPublish = command(CommitSchema, async ({ plan, signature }) => {
  try {
    const address = (await ownAddress({ throw: true }))!
    const now = new Date().toISOString()
    const { blocks, held } = publishBlocks()
    const result = await commitInTransaction({
      tx: g().tx(), blocks, address, plan, signature, now,
    })
    if(!held) {
      void announce({
        ipfs: getIPFS(), source: g(), cid: CID.parse(result.cid), author: address,
        device: result.device, sequence: result.sequence, now,
      })
    }
    void pending().refresh()
    return result
  } catch(err) {
    rethrow('Commit Publish', err)
  }
})
