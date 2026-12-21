import { isHttpError } from '@sveltejs/kit'
import { NoWallet, PhoneUnreachable } from '#lib/wallet/wallet.svelte.js'

export const NO_WALLET = 'Signing in needs a wallet: a browser extension or, where offered, a phone wallet app.'

const SIGNING_IN = 'Sign-in failed'

type Note = { text: string, said?: (detail: string) => string }

const fromWallet = (text: string, lead = text): Note => ({
  text,
  said: (detail) => `${lead} Your wallet said: “${detail}”`,
})

const noteOf = (at: unknown, failed: string): Note | undefined => {
  if(at instanceof NoWallet) return { text: NO_WALLET }
  if(at instanceof PhoneUnreachable) {
    return { text: 'Phone wallets can’t be reached right now.', said: (detail) => `Phone wallets can’t be reached right now: “${detail}”` }
  }
  switch((at as { code?: unknown } | null)?.code) {
    case 4001: return failed === SIGNING_IN ? fromWallet('Sign-in was cancelled.') : fromWallet(`${failed}: your wallet refused.`, `${failed}.`)
    case -32002: return fromWallet('Finish or dismiss the request open in your wallet.')
  }
}

/** The words a wallet, server or library gave for one link of a chain of causes. */
const detailOf = (at: unknown) => {
  if(typeof at === 'string') return at
  if(isHttpError(at)) return at.body.message
  const { shortMessage, message } = (at ?? {}) as { shortMessage?: unknown, message?: unknown }
  // viem’s `message` runs on with docs links & its version.
  if(typeof shortMessage === 'string' && shortMessage) return shortMessage
  if(typeof message === 'string' && message) return message
}

/**
 * What to tell the visitor about a sign-in that didn’t finish, with the
 * innermost reason given: a wallet’s refusal, EIP-1193’s 4001, may be the
 * error or its cause, & a library wraps a wallet’s own words in its own.
 */
export function noteFor(err: unknown, failed = SIGNING_IN) {
  const chain: Array<unknown> = []
  for(let at = err; at != null && !chain.includes(at); at = (at as { cause?: unknown }).cause) {
    chain.push(at)
    if(typeof at !== 'object') break
  }
  const noted = chain.findIndex((at) => noteOf(at, failed))
  const detail = chain.slice(Math.max(noted, 0)).map(detailOf).findLast((detail) => detail)
  if(noted < 0) return detail ? `${failed}: “${detail}”` : `${failed}. Please try again.`
  const note = noteOf(chain[noted], failed)!
  return detail && note.said ? note.said(detail) : note.text
}
