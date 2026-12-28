import '../../routes/app.css'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { pose, removeAll } from '#lib/wallet/fakeWallet.js'
import { URI, phone } from '#lib/wallet/fakePhone.js'
import { appLink } from '#lib/wallet/registry.js'
import { wallet } from '#lib/wallet/wallet.svelte.js'
import WalletPicker from './WalletPicker.svelte'

vi.mock('$app/env/public', () => ({ PUBLIC_WALLETCONNECT_PROJECT_ID: 'test' }))
vi.mock('#lib/wallet/phone.js', async () => (await import('#lib/wallet/fakePhone.js')).phoneModule())
const registry = vi.hoisted(() => ({ walletApps: vi.fn() }))
vi.mock('#lib/wallet/registry.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('#lib/wallet/registry.js')>(),
  walletApps: registry.walletApps,
}))

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const APPS = [
  { id: 'a', name: 'App A', icon: 'data:image/svg+xml,a', link: 'https://a.example/' },
  { id: 'b', name: 'App B', icon: 'data:image/svg+xml,b', link: 'b:' },
]

const dialog = () => document.querySelector<HTMLDialogElement>('dialog#wallets')!
const named = (name: string) => (
  [...dialog().querySelectorAll<HTMLElement>('a, button')].find(({ textContent }) => textContent?.trim() === name)
)
const spinning = () => dialog().querySelector('.looking img') != null
/** Starts pairing: on a desktop by choosing the phone, on a phone directly. */
const pairing = async () => {
  const connecting = wallet.connect()
  await vi.waitFor(() => expect(wallet.picking?.pairing ?? Array.isArray(wallet.picking?.choices)).toBeTruthy())
  if(!wallet.picking!.pairing) wallet.picking!.choose('phone')
  await vi.waitFor(() => expect(wallet.picking?.pairing).toBeDefined())
  return { connecting }
}

beforeEach(async () => {
  phone.reset()
  registry.walletApps.mockResolvedValue(APPS)
  pose({ mobile: false })
  await render(WalletPicker)
})

afterEach(async () => {
  wallet.picking?.close()
  if(wallet.connection) await wallet.disconnect()
  removeAll()
  pose()
  localStorage.clear()
  document.body.innerHTML = ''
})

describe('the pairing view on a desktop (US5)', () => {
  it('shows the pairing as a QR code, & copies its link', async () => {
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await pairing()
    await vi.waitFor(() => expect(dialog().querySelector('figure[aria-label="Pairing QR code"] svg')).not.toBeNull())
    named('Copy pairing link')!.click()
    expect(writeText).toHaveBeenCalledWith(URI)
  })

  it('waits with a spinner for the pairing URI', async () => {
    phone.pair.mockImplementation(() => new Promise(() => {}))
    await pairing()
    await vi.waitFor(() => expect(spinning()).toBe(true))
    expect(dialog().querySelector('figure')).toBeNull()
  })

  it('connects nothing when ✘ is pressed while pairing', async () => {
    const { connecting } = await pairing()
    dialog().querySelector<HTMLButtonElement>(':scope > button.close')!.click()
    expect(await connecting).toBeNull()
  })
})

describe('the pairing view on a phone (US5)', () => {
  beforeEach(() => {
    pose({ agent: IPHONE, mobile: true })
  })

  it('links each app, with its icon & name, plus the fallbacks', async () => {
    await pairing()
    await vi.waitFor(() => expect(dialog().querySelectorAll('li a')).toHaveLength(2))
    const links = [...dialog().querySelectorAll<HTMLAnchorElement>('li a')]
    expect(links.map((link) => link.getAttribute('href'))).toEqual(APPS.map((app) => appLink(app, URI)))
    expect(links.map((link) => link.textContent?.trim())).toEqual(['App A', 'App B'])
    expect(links.map((link) => link.querySelector('img')?.dataset.src)).toEqual(APPS.map(({ icon }) => icon))
    expect(links.every((link) => link.querySelector('img')?.dataset.image)).toBe(true)
    expect(named('Other wallet')?.getAttribute('href')).toBe(URI)
    expect(named('Copy pairing link')).toBeDefined()
    expect(spinning()).toBe(false)
  })

  it('offers the fallbacks with a spinner while the apps load', async () => {
    registry.walletApps.mockReturnValue(new Promise(() => {}))
    await pairing()
    await vi.waitFor(() => expect(named('Other wallet')).toBeDefined())
    expect(spinning()).toBe(true)
    expect(named('Copy pairing link')).toBeDefined()
  })

  it('offers only the fallbacks once the apps fail to load', async () => {
    registry.walletApps.mockRejectedValue(new DOMException('Timed out.', 'TimeoutError'))
    await pairing()
    await vi.waitFor(() => expect(wallet.picking?.pairing?.apps).toBe('failed'))
    await vi.waitFor(() => expect(named('Other wallet')).toBeDefined())
    expect(dialog().querySelectorAll('li a')).toHaveLength(0)
    expect(spinning()).toBe(false)
  })
})
