import { vi } from 'vitest'
import { fakeWallet, type FakeWallet } from './fakeWallet.js'
import { PhoneUnreachable } from './wallet.svelte.js'

export const URI = 'wc:abc@2?relay-protocol=irn&symKey=00'

/**
 * Test-only: stands in for the relay, `phone.js`. `pair` shows `URI`, then
 * pairs with `paired` once a test calls `approve()`, or fails on `fail()`.
 * Put it in place with `vi.mock(…/phone.js, async () => (await import(…/fakePhone.js)).phoneModule())`.
 */
export const phone = {
  imports: 0,
  paired: null as unknown as FakeWallet,
  approve: () => {},
  fail: () => {},
  pair: vi.fn<(projectId: string, onUri: (uri: string) => void) => Promise<unknown>>(),
  resume: vi.fn<(projectId: string) => Promise<unknown>>(),
  end: vi.fn(async () => {}),
  /** Starts afresh, with a new fake to pair with & no pairing to resume. */
  reset() {
    const paired = phone.paired = fakeWallet({ rdns: 'phone.fake' })
    phone.pair.mockReset().mockImplementation((_projectId, onUri) => (
      new Promise((resolve, reject) => {
        onUri(URI)
        phone.approve = () => {
          paired.connected = true
          resolve(paired.provider)
        }
        phone.fail = () => reject(new PhoneUnreachable('Unreachable.', { cause: new Error('relay') }))
      })
    ))
    phone.resume.mockReset().mockResolvedValue(null)
    phone.end.mockClear()
  },
}

/** The module `vi.mock` puts in place of `phone.js`, counting its imports. */
export const phoneModule = () => {
  phone.imports++
  return { pair: phone.pair, resume: phone.resume, end: phone.end }
}
