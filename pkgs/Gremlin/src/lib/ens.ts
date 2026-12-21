import * as publicEnv from '$app/env/public'
import type { Address } from 'viem'

/** Each address’s primary ENS name, or `null`, asked once a session. */
const names = new Map<string, Promise<string | null>>()

/** A mainnet client: WalletConnect’s RPC, when there’s a project, then viem’s default. */
const client = (async () => {
  const [{ createPublicClient, fallback, http }, { mainnet }] = await Promise.all([
    import('viem'), import('viem/chains'),
  ])
  const projectId = publicEnv.PUBLIC_WALLETCONNECT_PROJECT_ID
  return createPublicClient({
    chain: mainnet,
    transport: fallback([
      ...(projectId ? [http(`https://rpc.walletconnect.org/v1/?chainId=eip155:1&projectId=${projectId}`)] : []),
      http(),
    ]),
  })
})

let made: ReturnType<typeof client> | null = null

/**
 * `address`’s primary ENS name, if it has one that resolves back to it,
 * or `null`, as when there’s none or it can’t be asked.
 */
export function ensNameOf(address: string) {
  const key = address.toLowerCase()
  let name = names.get(key)
  if(!name) {
    name = (async () => {
      try {
        made ??= client()
        return await (await made).getEnsName({ address: key as Address })
      } catch(err) {
        console.warn({ 'ENS lookup failed': err })
        names.delete(key)
        return null
      }
    })()
    names.set(key, name)
  }
  return name
}

/**
 * `name` as its label, which may be cut short, & the rest, which
 * mustn’t be: `vitalik.eth` is `vitalik` & `.eth`.
 */
export const partsOfName = (name: string) => {
  const dot = name.indexOf('.')
  return dot > 0 ? { label: name.slice(0, dot), rest: name.slice(dot) } : { label: name, rest: '' }
}
