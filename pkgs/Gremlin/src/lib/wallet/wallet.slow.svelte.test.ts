import { afterEach, expect, it, vi } from 'vitest'
import { fakeWallet, pose, removeAll } from './fakeWallet.js'
import { wallet } from './wallet.svelte.js'

// The first import is the only one that can be slow, so this case has a file of its own.
vi.mock('./browser.js', async (importOriginal) => {
  await new Promise((resolve) => setTimeout(resolve, 300))
  return importOriginal()
})

afterEach(async () => {
  pose()
  if(wallet.connection) await wallet.disconnect()
  removeAll()
})

it('shows a phone the picker only while wallets are slow to load, then asks its one wallet (R13)', async () => {
  pose({ agent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36' })
  const fake = fakeWallet()
  fake.announce()
  const connecting = wallet.connect()
  expect(wallet.picking).toBeNull()
  await vi.waitFor(() => expect(wallet.picking?.choices).toBe('loading'), { timeout: 280 })
  const connection = await connecting
  expect(connection?.address).toBe(fake.address)
  expect(wallet.picking).toBeNull()
  expect(fake.requests).toEqual(['eth_requestAccounts', 'eth_chainId'])
})
