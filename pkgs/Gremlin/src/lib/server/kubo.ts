import { create } from 'kubo-rpc-client'

export { blocksOn, type Blocks } from '#lib/blockStore.js'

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
