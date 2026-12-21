import { describe, expect, it } from 'vitest'
import { UserRejectedRequestError } from 'viem'
import { error } from '@sveltejs/kit'
import { NO_WALLET, noteFor } from './signin.js'
import { NoWallet, PhoneUnreachable } from './wallet/wallet.svelte.js'

const CANCELLED = 'Sign-in was cancelled.'
const FAILED = 'Sign-in failed. Please try again.'
const PENDING = 'Finish or dismiss the request open in your wallet.'
const thrown = (fail: () => unknown) => {
  try {
    fail()
  } catch(err) {
    return err
  }
}

describe('noteFor (US4, R2)', () => {
  it.each<[string, unknown, string]>([
    ['a viem rejection', new UserRejectedRequestError(new Error('User rejected the request.')), `${CANCELLED} Your wallet said: “User rejected the request.”`],
    ['an EIP-1193 code 4001', { code: 4001, message: 'User denied message signature.' }, `${CANCELLED} Your wallet said: “User denied message signature.”`],
    ['a rejection as the cause', new Error('Signing failed.', { cause: new UserRejectedRequestError(new Error('No.')) }), `${CANCELLED} Your wallet said: “No.”`],
    ['a code 4001 as the cause', new Error('Signing failed.', { cause: { code: 4001 } }), CANCELLED],
  ])('calls %s cancelled', (_, err, note) => {
    expect(noteFor(err)).toBe(note)
  })

  it('shows what Frame says when it hasn’t approved the site', () => {
    const refusal = { code: 4001, message: 'Permission denied, approve localhost:5173 in Frame to continue' }
    expect(noteFor(new UserRejectedRequestError(refusal as unknown as Error)))
      .toBe(`${CANCELLED} Your wallet said: “Permission denied, approve localhost:5173 in Frame to continue”`)
  })

  it.each<[string, unknown, string]>([
    ['an Error', new Error('Network down.'), 'Sign-in failed: “Network down.”'],
    ['a failed verification', thrown(() => error(401, 'Signature verification failed.')), 'Sign-in failed: “Signature verification failed.”'],
    ['an Error caused by another', new Error('Request failed.', { cause: new Error('Socket hung up.') }), 'Sign-in failed: “Socket hung up.”'],
    ['another code', { code: 4100, message: 'The requested account has not been authorized.' }, 'Sign-in failed: “The requested account has not been authorized.”'],
    ['another code without a message', { code: 4100 }, FAILED],
    ['nothing', undefined, FAILED],
    ['a string', 'Wallet exploded.', 'Sign-in failed: “Wallet exploded.”'],
  ])('calls %s failed, saying why', (_, err, note) => {
    expect(noteFor(err)).toBe(note)
  })

  it('names what failed', () => {
    expect(noteFor(new Error('Network down.'), 'Reconnecting your wallet failed')).toBe('Reconnecting your wallet failed: “Network down.”')
    expect(noteFor(undefined, 'Disconnecting failed')).toBe('Disconnecting failed. Please try again.')
    expect(noteFor({ code: 4001 }, 'Reconnecting your wallet failed')).toBe('Reconnecting your wallet failed: your wallet refused.')
    expect(noteFor({ code: 4001, message: 'Permission denied, approve localhost:5173 in Frame to continue' }, 'Reconnecting your wallet failed'))
      .toBe('Reconnecting your wallet failed. Your wallet said: “Permission denied, approve localhost:5173 in Frame to continue”')
    expect(noteFor({ code: -32002, message: 'Request already pending.' }, 'Reconnecting your wallet failed'))
      .toBe(`${PENDING} Your wallet said: “Request already pending.”`)
  })
})

describe('noteFor’s wallet notes (US4, R9)', () => {
  it.each<[string, unknown, string]>([
    ['a code -32002', { code: -32002, message: 'Request already pending.' }, `${PENDING} Your wallet said: “Request already pending.”`],
    ['a -32002 two causes deep', new Error('Connect failed.', { cause: new Error('Request failed.', { cause: { code: -32002 } }) }), PENDING],
  ])('tells the visitor to finish %s', (_, err, note) => {
    expect(noteFor(err)).toBe(note)
  })

  it('names the first code found, from the outside in', () => {
    expect(noteFor(Object.assign(new Error('Pending.', { cause: { code: 4001 } }), { code: -32002 }))).toBe(`${PENDING} Your wallet said: “Pending.”`)
    expect(noteFor(Object.assign(new Error('Refused.', { cause: { code: -32002 } }), { code: 4001 }))).toBe(`${CANCELLED} Your wallet said: “Refused.”`)
  })

  it('says a wallet is needed when there is none', () => {
    expect(noteFor(new NoWallet())).toBe(NO_WALLET)
    expect(NO_WALLET).toBe('Signing in needs a wallet: a browser extension or, where offered, a phone wallet app.')
  })

  it('says phone wallets can’t be reached, & why', () => {
    expect(noteFor(new PhoneUnreachable('Relay unreachable.', { cause: new Error('WebSocket closed.') })))
      .toBe('Phone wallets can’t be reached right now: “WebSocket closed.”')
  })

  it('stops on a cycle of causes', () => {
    const err: { cause?: unknown } = {}
    err.cause = err
    expect(noteFor(err)).toBe(FAILED)
  })
})
