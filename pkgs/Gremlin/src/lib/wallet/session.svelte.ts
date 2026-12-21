import { browser } from '$app/env'
import type { Hex } from 'viem'
import { logout } from '#lib/remotes/logout.remote.js'
import { whoami } from '#lib/remotes/whoami.remote.js'
import { wallet } from './wallet.svelte.js'

let me = $state<string | null>(null)
let resumed: Promise<string | null> | null = null
let signingIn: Promise<Hex> | null = null
let signingOut: Promise<void> | null = null
/** Counts sign-ins & sign-outs, so an answer asked for before one is known to be stale. */
let changes = 0

const post = (url: string, body: object) => (
  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
)

/** Why the server refused, as SvelteKit’s error body or the status line says. */
const refusal = async (res: Response) => {
  const { message } = await res.json().catch(() => ({})) as { message?: unknown }
  return new Error(typeof message === 'string' && message ? message : res.statusText || `The server answered ${res.status}.`)
}

const signIn = async () => {
  console.debug({ wallet })
  const connection = wallet?.connection
  if(!connection) console.debug('No wallet is connected.')
  if(!connection) throw new Error('No wallet is connected.')
  const { address, chainId } = connection
  const issued = await post('/api/auth/nonce', { address })
  if(!issued.ok) throw await refusal(issued)
  const { nonce } = await issued.json() as { nonce: string }
  const { createSiweMessage } = await import('viem/siwe')
  const message = createSiweMessage({
    domain: location.host,
    address,
    statement: 'Sign in to Mïmis.',
    uri: location.origin,
    version: '1',
    chainId,
    nonce,
  })
  const signature = await wallet.signMessage(message)
  const verified = await post('/api/auth/verify', { message, signature })
  if(!verified.ok) throw await refusal(verified)
  me = address
  changes++
  console.debug({ me })
  return address
}

export const session = {
  /** The signed-in address, as the server vouched for it. */
  get me() {
    return me
  },
  /** Takes up the server’s session, asking it once until the next sign-out. */
  resume() {
    if(!browser) return Promise.resolve(null)
    console.debug({ ME: me, resumed })
    resumed ??= (async () => {
      const asked = changes
      // Refreshed: a query keeps its answer for as long as anything holds it,
      // & one from before a sign-in or sign-out is someone else’s.
      const asking = whoami()
      await asking.refresh()
      const address = await asking ?? null
      if(asked === changes) me = address
      console.debug({ ME2: me })
      return me
    })().catch((err) => {
      resumed = null
      throw err
    })
    console.debug({ ME: JSON.stringify(me), resumed })
    return resumed
  },
  signIn() {
    signingIn ??= signIn().finally(() => {
      signingIn = null
    })
    return signingIn
  },
  signOut() {
    resumed = null
    if(!me) return Promise.resolve()
    signingOut ??= (async () => {
      await logout()
      me = null
      changes++
    })().finally(() => {
      signingOut = null
    })
    return signingOut
  },
}

// These follow the account’s state, not dialogs’ events, so they see silent
// reconnects & switches made in the wallet itself, whichever component is mounted.
if(browser) {
  $effect.root(() => {
    let wasLost = wallet.lost
    $effect(() => {
      const { connection, lost } = wallet
      const ended = lost === 'ended' && wasLost !== 'ended'
      wasLost = lost
      if(!me) return
      if(ended || (connection && connection.address.toLowerCase() !== me.toLowerCase())) {
        void session.signOut()
      }
    })
  })
}
