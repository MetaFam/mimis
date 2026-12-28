import '../../routes/app.css'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushSync } from 'svelte'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { fakeWallet, removeAll } from '#lib/wallet/fakeWallet.js'
import { wallet } from '#lib/wallet/wallet.svelte.js'
import WalletPicker from './WalletPicker.svelte'

const dialog = () => document.querySelector<HTMLDialogElement>('dialog#wallets')!
const shown = () => vi.waitFor(() => expect(dialog().open).toBe(true))
const buttons = () => [...dialog().querySelectorAll<HTMLButtonElement>('li button')]

beforeEach(async () => {
  fakeWallet({ rdns: 'io.a', name: 'Wallet A', icon: 'data:image/svg+xml,a' }).announce()
  fakeWallet({ rdns: 'io.b', name: 'Wallet B', icon: 'data:image/svg+xml,b' }).announce()
  await render(WalletPicker)
})

afterEach(async () => {
  wallet.picking?.close()
  if(wallet.connection) await wallet.disconnect()
  removeAll()
  localStorage.clear()
  document.body.innerHTML = ''
})

describe('the wallet picker (US1, R13)', () => {
  it('says it’s looking for wallets until they’re found', async () => {
    const connecting = wallet.connect()
    // Before the wallets can be found: the layer that finds them loads asynchronously.
    flushSync()
    expect(dialog().open).toBe(true)
    expect(dialog().textContent).toContain('Looking for wallets…')
    expect(dialog().querySelector('.looking img')).not.toBeNull()
    await vi.waitFor(() => expect(buttons()).toHaveLength(2))
    expect(dialog().textContent).not.toContain('Looking for wallets…')
    wallet.picking!.close()
    await connecting
  })

  it('offers each wallet by icon & name, & connects the one chosen', async () => {
    const connecting = wallet.connect()
    await vi.waitFor(() => expect(buttons()).toHaveLength(2))
    expect(buttons().map((button) => button.textContent?.trim())).toEqual(['Wallet A', 'Wallet B'])
    expect(buttons().map((button) => button.querySelector('img')?.getAttribute('src'))).toEqual([
      'data:image/svg+xml,a', 'data:image/svg+xml,b',
    ])
    expect(buttons().map((button) => button.querySelector('img')?.dataset.image)).toEqual([undefined, undefined])
    expect(buttons()[0].querySelector('img')?.getAttribute('alt')).toBe('')
    buttons()[1].click()
    expect((await connecting)?.id).toBe('io.b')
    await vi.waitFor(() => expect(dialog().open).toBe(false))
  })

  it('ends with a ✘ named “Close dialog” that connects nothing', async () => {
    const connecting = wallet.connect()
    await shown()
    const x = dialog().querySelector<HTMLButtonElement>(':scope > button.close')!
    expect(dialog().lastElementChild).toBe(x)
    expect(x.textContent).toBe('✘')
    await expect.element(page.elementLocator(x)).toHaveAccessibleName('Close dialog')
    x.click()
    expect(await connecting).toBeNull()
    expect(dialog().open).toBe(false)
  })

  it('starts afresh when connecting again just after closing', async () => {
    const closing = wallet.connect()
    await shown()
    wallet.picking!.close()
    const again = wallet.connect()
    expect(again).not.toBe(closing)
    // The first picker’s buttons may not have left the page yet.
    await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
    flushSync()
    buttons()[0].click()
    expect(await closing).toBeNull()
    expect((await again)?.id).toBe('io.a')
  })

  it('connects nothing when dismissed with Escape', async () => {
    const connecting = wallet.connect()
    await shown()
    await userEvent.keyboard('{Escape}')
    expect(await connecting).toBeNull()
  })

  it('connects nothing, & finds no fault, when closed while still looking', async () => {
    const connecting = wallet.connect()
    await shown()
    removeAll()
    wallet.picking!.close()
    expect(await connecting).toBeNull()
  })

  it('closes when clicked outside', async () => {
    const connecting = wallet.connect()
    await shown()
    expect(dialog().getAttribute('closedby')).toBe('any')
    dialog().requestClose()
    expect(await connecting).toBeNull()
  })
})
