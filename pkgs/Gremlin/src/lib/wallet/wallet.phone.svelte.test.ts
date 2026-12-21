import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Fixed for the file: a mocked module’s exports are copied once, when it loads.
vi.mock('$app/env/public', () => ({ PUBLIC_WALLETCONNECT_PROJECT_ID: 'test' }))

vi.mock('./phone.js', async () => (await import('./fakePhone.js')).phoneModule())
const registry = vi.hoisted(() => ({ walletApps: vi.fn() }))
vi.mock('./registry.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('./registry.js')>(),
  walletApps: registry.walletApps,
}))

import { fakeWallet, pose, removeAll } from './fakeWallet.js'
import { URI, phone } from './fakePhone.js'
import { PhoneUnreachable, remembered, remember, wallet, type WalletChoice } from './wallet.svelte.js'

const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const APPS = [
  { id: 'a', name: 'App A', icon: 'https://example.com/a.png', link: 'https://a.example/' },
  { id: 'b', name: 'App B', icon: 'https://example.com/b.png', link: 'b:' },
]

const found = () => (
  vi.waitFor(() => {
    const choices = wallet.picking?.choices
    expect(Array.isArray(choices)).toBe(true)
    return choices as Array<WalletChoice>
  })
)
/** Chooses the phone, unless a phone pairs directly, & waits for the pairing URI. */
const pairing = async () => {
  const connecting = wallet.connect()
  await vi.waitFor(() => expect(wallet.picking?.pairing ?? Array.isArray(wallet.picking?.choices)).toBeTruthy())
  if(!wallet.picking!.pairing) wallet.picking!.choose('phone')
  await vi.waitFor(() => expect(wallet.picking?.pairing?.uri).toBe(URI))
  return { connecting }
}

beforeEach(() => {
  pose({ agent: DESKTOP, mobile: false })
  phone.reset()
  registry.walletApps.mockResolvedValue(APPS)
})

afterEach(async () => {
  wallet.picking?.close()
  if(wallet.connection) await wallet.disconnect()
  removeAll()
  pose()
  localStorage.clear()
  vi.clearAllMocks()
})

describe('which choices there are (US5, FR-010)', () => {
  it('ends a desktop’s choices with “Phone wallet”, loading no relay until it’s chosen', async () => {
    fakeWallet().announce()
    const connecting = wallet.connect()
    const choices = await found()
    expect(choices.map(({ id }) => id)).toEqual(['test.fake', 'phone'])
    expect(choices.at(-1)!.name).toBe('Phone wallet')
    expect(phone.imports).toBe(0)
    wallet.picking!.close()
    expect(await connecting).toBeNull()
  })

  it('offers no phone pairing on a phone with a wallet in its browser', async () => {
    pose({ agent: IPHONE, mobile: true })
    fakeWallet({ rdns: 'io.a' }).announce()
    fakeWallet({ rdns: 'io.b' }).announce()
    const connecting = wallet.connect()
    expect((await found()).map(({ id }) => id)).toEqual(['io.a', 'io.b'])
    wallet.picking!.close()
    await connecting
  })

  it('pairs a phone with no browser wallet directly', async () => {
    pose({ agent: IPHONE, mobile: true })
    const connecting = wallet.connect()
    await vi.waitFor(() => expect(phone.pair).toHaveBeenCalledOnce())
    expect(wallet.picking?.pairing).toBeDefined()
    wallet.picking!.close()
    expect(await connecting).toBeNull()
  })
})

describe('pairing (US5, R14)', () => {
  it('remembers the phone at once, shows the URI, & connects once approved', async () => {
    const { connecting } = await pairing()
    expect(remembered()).toBe('phone')
    expect(wallet.picking?.pairing?.apps).toBeUndefined()
    phone.approve()
    const connection = await connecting
    expect(connection?.id).toBe('phone')
    expect(connection?.address).toBe(phone.paired.address)
    expect(wallet.picking).toBeNull()
  })

  it('lists the registry’s apps on a phone, for its platform', async () => {
    pose({ agent: IPHONE, mobile: true })
    let answer!: (apps: typeof APPS) => void
    registry.walletApps.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { connecting } = await pairing()
    await vi.waitFor(() => expect(wallet.picking?.pairing?.apps).toBe('loading'))
    expect(registry.walletApps).toHaveBeenCalledWith('test', 'ios')
    answer(APPS)
    await vi.waitFor(() => expect(wallet.picking?.pairing?.apps).toEqual(APPS))
    wallet.picking!.close()
    await connecting
  })

  it('falls back when the registry fails', async () => {
    pose({ agent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile', mobile: true })
    registry.walletApps.mockRejectedValue(new DOMException('Timed out.', 'TimeoutError'))
    const { connecting } = await pairing()
    await vi.waitFor(() => expect(wallet.picking?.pairing?.apps).toBe('failed'))
    expect(registry.walletApps).toHaveBeenCalledWith('test', 'android')
    wallet.picking!.close()
    await connecting
  })

  it('ends & forgets a pairing closed before approval', async () => {
    const { connecting } = await pairing()
    wallet.picking!.close()
    expect(await connecting).toBeNull()
    expect(phone.end).toHaveBeenCalled()
    expect(remembered()).toBeNull()
  })

  it('says the relay can’t be reached, forgetting the phone', async () => {
    const { connecting } = await pairing()
    phone.fail()
    await expect(connecting).rejects.toBeInstanceOf(PhoneUnreachable)
    expect(remembered()).toBeNull()
  })
})

describe('restoring & ending a pairing (US5)', () => {
  it('takes up a remembered pairing silently, approved while the tab was away', async () => {
    phone.paired.connected = true
    phone.resume.mockResolvedValue(phone.paired.provider)
    remember('phone')
    const connection = await wallet.restore()
    expect(connection?.id).toBe('phone')
    expect(phone.resume).toHaveBeenCalledWith('test')
    expect(phone.paired.requests).not.toContain('eth_requestAccounts')
  })

  it('forgets a remembered pairing that’s gone, without error', async () => {
    remember('phone')
    expect(await wallet.restore()).toBeNull()
    expect(remembered()).toBeNull()
  })

  it('ends the connection when the pairing is ended from the phone', async () => {
    const { connecting } = await pairing()
    phone.approve()
    await connecting
    phone.paired.emit('disconnect')
    await vi.waitFor(() => expect(wallet.connection).toBeNull())
    expect(wallet.lost).toBe('ended')
    expect(remembered()).toBeNull()
  })

  it('ends the pairing on disconnect', async () => {
    const { connecting } = await pairing()
    phone.approve()
    await connecting
    await wallet.disconnect()
    expect(phone.end).toHaveBeenCalled()
    expect(wallet.lost).toBe('ended')
    expect(remembered()).toBeNull()
  })
})
