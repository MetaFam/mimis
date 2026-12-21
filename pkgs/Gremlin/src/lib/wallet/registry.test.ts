import { afterEach, describe, expect, it, vi } from 'vitest'
import explorer from './explorer.fixture.json' with { type: 'json' }
import { appLink, walletApps } from './registry.js'

const PROJECT = 'project-1'
const URL_IOS = `https://explorer-api.walletconnect.com/v3/wallets?projectId=${PROJECT}&entries=40&page=1&platforms=ios`
const logo = (imageId: string) => `https://explorer-api.walletconnect.com/v3/logo/md/${imageId}?projectId=${PROJECT}`

const answering = (body: unknown, init?: ResponseInit) => {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => Response.json(body, init))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('walletApps (FR-011, research R5)', () => {
  it('asks the Explorer for the platform’s wallets, & nothing else', async () => {
    const fetch = answering(explorer)
    await walletApps(PROJECT, 'ios')
    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch.mock.calls[0][0]).toBe(URL_IOS)
  })

  it('lists the apps in the Explorer’s order, preferring universal links', async () => {
    answering(explorer)
    expect(await walletApps(PROJECT, 'ios')).toEqual([
      ['Trust Wallet', 'b203e2b3-48a3-457b-f7b5-39880a4d3500', 'https://link.trustwallet.com'],
      ['MetaMask', 'eebe4a7f-7166-402f-92e0-1f64ca2aa800', 'https://metamask.app.link'],
      ['TokenPocket', 'cfe00608-cb9e-45e3-0d08-5ffc7f5ad200', 'tpoutside://'],
      ['Fireblocks', '7e1514ba-932d-415d-1bdb-bccb6c2cbc00', 'fireblocks-wc://'],
      ['Trezor Suite', '3816cd81-6f38-4fa1-7900-f451a1727300', 'https://connect.trezor.io/9/deeplink/'],
    ].map(([name, imageId, link]) => ({
      id: Object.values(explorer.listings).find((listing) => listing.name === name)!.id,
      name,
      icon: logo(imageId),
      link,
    })))
  })

  it('drops an app with no link to open it by', async () => {
    const [first, ...rest] = Object.entries(explorer.listings)
    answering({
      ...explorer,
      listings: Object.fromEntries([[first[0], { ...first[1], mobile: { native: '', universal: null } }], ...rest]),
    })
    const apps = await walletApps(PROJECT, 'android')
    expect(apps.map(({ name }) => name)).not.toContain(first[1].name)
    expect(apps).toHaveLength(rest.length)
  })

  it.each([
    ['listings that aren’t an object', { listings: [] }, undefined],
    ['an error status', { error: 'down' }, { status: 500 }],
  ])('throws on %s', async (_, body, init) => {
    answering(body, init)
    await expect(walletApps(PROJECT, 'ios')).rejects.toThrow()
  })

  it('gives up after 3 s', async () => {
    vi.useFakeTimers()
    // Fake timers leave `AbortSignal.timeout` running on real time.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController()
      setTimeout(() => controller.abort(new DOMException('Timed out.', 'TimeoutError')), ms)
      return controller.signal
    })
    vi.stubGlobal('fetch', vi.fn((_url: string, { signal }: RequestInit) => (
      new Promise((_, reject) => {
        signal!.addEventListener('abort', () => reject(signal!.reason))
      })
    )))
    let outcome: Error | undefined
    void walletApps(PROJECT, 'ios').catch((err) => (outcome = err))
    await vi.advanceTimersByTimeAsync(2999)
    expect(outcome).toBeUndefined()
    await vi.advanceTimersByTimeAsync(1)
    expect(outcome?.name).toBe('TimeoutError')
  })
})

describe('appLink (contracts/registry.md)', () => {
  const uri = 'wc:abc@2?relay-protocol=irn&symKey=00'
  const encoded = encodeURIComponent(uri)
  const app = (link: string) => ({ id: 'x', name: 'X', icon: '', link })

  it.each([
    ['https://metamask.app.link', `https://metamask.app.link/wc?uri=${encoded}`],
    ['https://rnbwapp.com/', `https://rnbwapp.com/wc?uri=${encoded}`],
    ['metamask://', `metamask://wc?uri=${encoded}`],
    ['trust:', `trust://wc?uri=${encoded}`],
  ])('opens %s with the pairing URI, encoded once', (link, expected) => {
    expect(appLink(app(link), uri)).toBe(expected)
  })
})
