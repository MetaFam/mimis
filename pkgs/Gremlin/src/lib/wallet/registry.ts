/** One phone wallet app, from WalletConnect’s Explorer. */
export type WalletApp = { id: string, name: string, icon: string, link: string }

type Listing = {
  id: string
  name: string
  image_id: string
  mobile?: { native?: string | null, universal?: string | null }
}

const EXPLORER = 'https://explorer-api.walletconnect.com/v3'

/** Phone wallet apps for the visitor’s platform. Rejects after 3 s or on any non-OK response. */
export const walletApps = async (projectId: string, platform: 'ios' | 'android', signal?: AbortSignal) => {
  const timeout = AbortSignal.timeout(3000)
  const response = await fetch(
    `${EXPLORER}/wallets?projectId=${projectId}&entries=40&page=1&platforms=${platform}`,
    { signal: signal ? AbortSignal.any([timeout, signal]) : timeout },
  )
  if(!response.ok) throw new Error(`The wallet registry answered ${response.status}.`)
  const { listings } = await response.json() as { listings: unknown }
  if(!listings || typeof listings !== 'object' || Array.isArray(listings)) {
    throw new Error('The wallet registry sent no listings.')
  }
  return Object.values(listings as Record<string, Listing>).flatMap(({ id, name, image_id, mobile }) => {
    const link = mobile?.universal || mobile?.native
    if(!link) return []
    return [{ id, name, icon: `${EXPLORER}/logo/md/${image_id}?projectId=${projectId}`, link }]
  })
}

/** The link that opens `app` with the pairing `uri`. */
export const appLink = ({ link }: WalletApp, uri: string) => {
  const base = link.endsWith(':') ? `${link}//` : link.endsWith('/') ? link : `${link}/`
  return `${base}wc?uri=${encodeURIComponent(uri)}`
}
