import { describe, expect, it } from 'vitest'
import { UserRejectedRequestError } from 'viem'
import { error } from '@sveltejs/kit'
import { noteFor } from './signin.js'

const CANCELLED = 'Sign-in was cancelled.'
const FAILED = 'Sign-in failed. Please try again.'
const thrown = (fail: () => unknown) => {
  try {
    fail()
  } catch(err) {
    return err
  }
}

describe('noteFor (US4, R2)', () => {
  it.each<[string, unknown]>([
    ['a viem rejection', new UserRejectedRequestError(new Error('User rejected the request.'))],
    ['an EIP-1193 code 4001', { code: 4001, message: 'User denied message signature.' }],
    ['a rejection as the cause', new Error('Signing failed.', { cause: new UserRejectedRequestError(new Error('No.')) })],
    ['a code 4001 as the cause', new Error('Signing failed.', { cause: { code: 4001 } })],
  ])('calls %s cancelled', (_, err) => {
    expect(noteFor(err)).toBe(CANCELLED)
  })

  it.each<[string, unknown]>([
    ['an Error', new Error('Network down.')],
    ['a failed verification', thrown(() => error(401, 'Signature verification failed.'))],
    ['another code', { code: 4100 }],
    ['nothing', undefined],
  ])('calls %s failed', (_, err) => {
    expect(noteFor(err)).toBe(FAILED)
  })
})
