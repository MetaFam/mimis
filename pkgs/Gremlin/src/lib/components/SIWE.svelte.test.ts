import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { verifyMessage } from 'viem'
import { NO_WALLET } from '#lib/signin.js'
import { parseSiweMessage } from 'viem/siwe'
import { KEY_B, fakeWallet, removeAll, type FakeWallet } from '#lib/wallet/fakeWallet.js'
import { remember, remembered, wallet } from '#lib/wallet/wallet.svelte.js'
import { session } from '#lib/wallet/session.svelte.js'
import SIWE from './SIWE.svelte'

const remotes = vi.hoisted(() => ({ whoami: vi.fn(), logout: vi.fn() }))
vi.mock('#lib/remotes/whoami.remote.js', async () => ({
  whoami: (await import('#lib/wallet/fakeQuery.js')).fakeQuery(() => remotes.whoami()),
}))
vi.mock('#lib/remotes/logout.remote.js', () => ({ logout: remotes.logout }))
const { ensNameOf } = vi.hoisted(() => ({ ensNameOf: vi.fn<(address: string) => Promise<string | null>>() }))
vi.mock('#lib/ens.js', async (original) => ({ ...await original<object>(), ensNameOf }))

/** The server’s nonce & verify endpoints, checking signatures for real. */
const answer = async (url: string, init?: RequestInit) => {
  const body = JSON.parse(init?.body as string)
  if(url === '/api/auth/nonce') return Response.json({ nonce: 'abcdefgh12345678' })
  const { address } = parseSiweMessage(body.message)
  const ok = await verifyMessage({ address: address!, message: body.message, signature: body.signature })
  return ok ? Response.json({ address }) : new Response(null, { status: 401, statusText: 'Bad signature' })
}
const server = vi.fn(answer)

let fake: FakeWallet

const short = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`
const labels = () => [...document.querySelectorAll('button')].map(({ textContent }) => textContent?.trim())
const account = () => document.querySelector('span.account')
const choose = async (id = 'test.fake') => {
  await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
  wallet.picking!.choose(id)
}
const signs = () => fake.requests.filter((method) => method === 'personal_sign').length

beforeEach(() => {
  vi.stubGlobal('fetch', server)
  remotes.whoami.mockReset().mockResolvedValue(null)
  remotes.logout.mockReset().mockResolvedValue(undefined)
  ensNameOf.mockReset().mockResolvedValue(null)
  fake = fakeWallet()
  fake.announce()
})

afterEach(async () => {
  wallet.picking?.close()
  if(wallet.connection) await wallet.disconnect()
  await session.signOut()
  removeAll()
  localStorage.clear()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('SIWE’s controls (contracts/siwe-component.md)', () => {
  it('offers only to connect with no wallet & no session', async () => {
    await render(SIWE)
    await vi.waitFor(() => expect(remotes.whoami).toHaveBeenCalled())
    expect(labels()).toEqual(['Connect Wallet'])
    expect(account()).toBeNull()
  })

  it('signs in through the picker & the wallet', async () => {
    let me = $state<string | null>(null)
    let walletConnected = $state(false)
    const screen = await render(SIWE, {
      props: {
        get me() { return me },
        set me(value) { me = value },
        get walletConnected() { return walletConnected },
        set walletConnected(value) { walletConnected = value },
      },
    })
    const siwe = (screen.component as unknown as { open: () => Promise<void> })
    const opening = siwe.open()
    await choose()
    await opening
    expect(me).toBe(fake.address)
    expect(walletConnected).toBe(true)
    expect(signs()).toBe(1)
  })

  it('shows the signed-in account & Disconnect', async () => {
    remotes.whoami.mockResolvedValue(fake.address)
    fake.connected = true
    remember('test.fake')
    await render(SIWE)
    await vi.waitFor(() => expect(labels()).toEqual(['Disconnect']))
    expect(account()?.textContent).toBe(short(fake.address))
    expect(account()?.getAttribute('title')).toBe(fake.address)
  })

  it('shows the account’s ENS name in place of its address, keeping its address in the title', async () => {
    ensNameOf.mockResolvedValue('averyveryverylongname.eth')
    remotes.whoami.mockResolvedValue(fake.address)
    fake.connected = true
    remember('test.fake')
    await render(SIWE)
    await vi.waitFor(() => expect(account()?.textContent?.trim()).toBe('averyveryverylongname.eth'))
    expect(ensNameOf).toHaveBeenCalledWith(fake.address)
    expect(account()?.getAttribute('title')).toBe(`averyveryverylongname.eth (${fake.address})`)
    // Only the label is cut short, & the name has the room its address would.
    expect(account()?.querySelector('.label')?.textContent).toBe('averyveryverylongname')
    expect(account()!.getBoundingClientRect().width).toBeGreaterThan(0)
  })

  it('centers the account beside its buttons, with a gap before them', async () => {
    remotes.whoami.mockResolvedValue(fake.address)
    fake.connected = true
    remember('test.fake')
    await render(SIWE)
    await vi.waitFor(() => expect(labels()).toEqual(['Disconnect']))
    const shown = account()!
    const row = getComputedStyle(shown.parentElement!)
    expect({ align: row.alignItems, gap: parseFloat(row.columnGap) > 0 }).toEqual({ align: 'center', gap: true })
    const button = shown.parentElement!.querySelector('button')!.getBoundingClientRect()
    expect(button.left).toBeGreaterThan(shown.getBoundingClientRect().right)
  })

  it('offers to sign in a connected wallet with no session, asking only for a signature (US1-4)', async () => {
    fake.connected = true
    remember('test.fake')
    const screen = await render(SIWE)
    await vi.waitFor(() => expect(labels()).toEqual(['Sign In', 'Disconnect']))
    expect(account()?.textContent).toBe(short(fake.address))
    expect(signs()).toBe(0)
    await (screen.component as unknown as { open: () => Promise<void> }).open()
    expect(fake.requests).not.toContain('eth_requestAccounts')
    expect(signs()).toBe(1)
    await vi.waitFor(() => expect(labels()).toEqual(['Disconnect']))
  })

  it('calls onclose when the picker is closed', async () => {
    const onclose = vi.fn()
    const onerror = vi.fn()
    const screen = await render(SIWE, { onclose, onerror })
    const opening = (screen.component as unknown as { open: () => Promise<void> }).open()
    await vi.waitFor(() => expect(wallet.picking).not.toBeNull())
    wallet.picking!.close()
    await opening
    expect(onclose).toHaveBeenCalledOnce()
    expect(onerror).not.toHaveBeenCalled()
  })

  it('renders nothing without its button', async () => {
    await render(SIWE, { button: false })
    expect(document.querySelector('button')).toBeNull()
  })
})

describe('SIWE across reloads, switches & disconnects (US3)', () => {
  const A = () => fake.address.toLowerCase()
  const button = (name: string) => (
    [...document.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === name)!
  )
  /** Renders SIWE with its bindings kept, as a page would. */
  const mounted = async (props: { button?: boolean } = {}) => {
    const bound = $state({ me: null as string | null, walletConnected: false })
    const screen = await render(SIWE, {
      props: {
        ...props,
        get me() { return bound.me },
        set me(value) { bound.me = value },
        get walletConnected() { return bound.walletConnected },
        set walletConnected(value) { bound.walletConnected = value },
      },
    })
    return { bound, screen }
  }

  it('shares one session between instances, & ends it once for both on a switch', async () => {
    remotes.whoami.mockResolvedValue(A())
    fake.connected = true
    remember('test.fake')
    const header = await mounted()
    const welcome = await mounted({ button: false })
    await vi.waitFor(() => expect(wallet.connection).not.toBeNull())
    expect(header.bound.me).toBe(A())
    expect(welcome.bound.me).toBe(A())
    expect(remotes.whoami).toHaveBeenCalledOnce()
    fake.switchTo(KEY_B)
    await vi.waitFor(() => expect(header.bound.me).toBeNull())
    expect(welcome.bound.me).toBeNull()
    expect(remotes.logout).toHaveBeenCalledOnce()
  })

  it('signs in from the session alone while the wallet is locked (FR-009)', async () => {
    remotes.whoami.mockResolvedValue(A())
    remember('test.fake')
    const { bound } = await mounted()
    await vi.waitFor(() => expect(labels()).toEqual(['Connect Wallet', 'Disconnect']))
    expect(bound.me).toBe(A())
    expect(account()?.textContent).toBe(short(A()))
    await vi.waitFor(() => expect(fake.requests).toEqual(['eth_accounts']))
    expect(wallet.connection).toBeNull()
  })

  it('signs in from the session alone when the remembered wallet is gone', async () => {
    remotes.whoami.mockResolvedValue(A())
    remember('test.fake')
    fake.remove()
    const { bound } = await mounted()
    await vi.waitFor(() => expect(bound.me).toBe(A()))
    expect(labels()).toEqual(['Connect Wallet', 'Disconnect'])
  })

  it('takes up both the session & the wallet on its account, asking no signature', async () => {
    remotes.whoami.mockResolvedValue(A())
    fake.connected = true
    remember('test.fake')
    const { bound } = await mounted()
    await vi.waitFor(() => expect(bound.walletConnected).toBe(true))
    expect(bound.me).toBe(A())
    expect(labels()).toEqual(['Disconnect'])
    expect(signs()).toBe(0)
  })

  it('stays signed in when the wallet locks, offering to connect it again', async () => {
    remotes.whoami.mockResolvedValue(A())
    fake.connected = true
    remember('test.fake')
    const { bound } = await mounted()
    await vi.waitFor(() => expect(bound.walletConnected).toBe(true))
    fake.lock()
    await vi.waitFor(() => expect(labels()).toEqual(['Connect Wallet', 'Disconnect']))
    expect(bound.me).toBe(A())
    expect(remotes.logout).not.toHaveBeenCalled()
  })

  it('disconnects the wallet & ends the session, forgetting the wallet', async () => {
    remotes.whoami.mockResolvedValue(A())
    fake.connected = true
    remember('test.fake')
    const { bound } = await mounted()
    await vi.waitFor(() => expect(bound.walletConnected).toBe(true))
    button('Disconnect').click()
    await vi.waitFor(() => expect(bound.me).toBeNull())
    expect(fake.requests).toContain('wallet_revokePermissions')
    expect(remotes.logout).toHaveBeenCalledOnce()
    expect(remembered()).toBeNull()
    expect(labels()).toEqual(['Connect Wallet'])
  })

  it('ends the session on Disconnect with no wallet connected', async () => {
    remotes.whoami.mockResolvedValue(A())
    const { bound } = await mounted()
    await vi.waitFor(() => expect(bound.me).toBe(A()))
    button('Disconnect').click()
    await vi.waitFor(() => expect(bound.me).toBeNull())
    expect(remotes.logout).toHaveBeenCalledOnce()
  })

  it('ends the session on a switch with no instance mounted', async () => {
    remotes.whoami.mockResolvedValue(A())
    fake.connected = true
    remember('test.fake')
    const { screen } = await mounted()
    await vi.waitFor(() => expect(wallet.connection).not.toBeNull())
    await vi.waitFor(() => expect(session.me).toBe(A()))
    await screen.unmount()
    fake.switchTo(KEY_B)
    await vi.waitFor(() => expect(session.me).toBeNull())
    expect(remotes.logout).toHaveBeenCalledOnce()
  })
})

const FRAME = 'Permission denied, approve localhost:5173 in Frame to continue'

describe('SIWE after a sign-in that doesn’t finish (US4)', () => {
  type Opener = { open: () => Promise<void> }
  /** Renders SIWE, returning its `open` & the callbacks it was given. */
  const opened = async () => {
    const onerror = vi.fn()
    const onclose = vi.fn()
    const screen = await render(SIWE, { onerror, onclose })
    await vi.waitFor(() => expect(remotes.whoami).toHaveBeenCalled())
    const { open } = screen.component as unknown as Opener
    return { open, onerror, onclose }
  }
  /** A second attempt, through the picker, that signs in. */
  const again = async (open: () => Promise<void>) => {
    const opening = open()
    if(!wallet.connection) await choose()
    await opening
    expect(session.me).toBe(fake.address)
  }

  it('says a wallet is needed when there’s none, then signs in once there is', async () => {
    removeAll()
    const { open, onerror } = await opened()
    await open()
    expect(onerror).toHaveBeenCalledWith(NO_WALLET)
    fake.announce()
    await again(open)
  })

  it('calls onclose, not onerror, when the picker is closed, then signs in', async () => {
    const { open, onerror, onclose } = await opened()
    const opening = open()
    await vi.waitFor(() => expect(wallet.picking).not.toBeNull())
    wallet.picking!.close()
    await opening
    expect(onclose).toHaveBeenCalledOnce()
    expect(onerror).not.toHaveBeenCalled()
    await again(open)
  })

  it('says a refused connection was cancelled, then signs in', async () => {
    const { open, onerror } = await opened()
    const opening = open()
    await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
    fake.rejectNext(4001)
    wallet.picking!.choose('test.fake')
    await opening
    expect(onerror).toHaveBeenCalledWith('Sign-in was cancelled. Your wallet said: “User rejected the request.”')
    expect(wallet.connection).toBeNull()
    await again(open)
  })

  it('says a refused signature was cancelled, keeping the wallet, then signs in', async () => {
    fake.connected = true
    remember('test.fake')
    const { open, onerror } = await opened()
    await vi.waitFor(() => expect(wallet.connection).not.toBeNull())
    fake.rejectNext(4001)
    await open()
    expect(onerror).toHaveBeenCalledWith('Sign-in was cancelled. Your wallet said: “User rejected the request.”')
    expect(wallet.connection).not.toBeNull()
    expect(session.me).toBeNull()
    await again(open)
  })

  it('asks to finish a request already open in the wallet, then signs in', async () => {
    const { open, onerror } = await opened()
    const opening = open()
    await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
    fake.rejectNext(-32002)
    wallet.picking!.choose('test.fake')
    await opening
    expect(onerror).toHaveBeenCalledWith('Finish or dismiss the request open in your wallet. Your wallet said: “Request already pending.”')
    await again(open)
  })

  it('shows the wallet’s own words, as Frame’s for a site it hasn’t approved', async () => {
    const { open, onerror } = await opened()
    const opening = open()
    await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
    fake.rejectNext(4001, FRAME)
    wallet.picking!.choose('test.fake')
    await opening
    expect(onerror).toHaveBeenCalledWith(`Sign-in was cancelled. Your wallet said: “${FRAME}”`)
  })

  it('says why the server refused the signature', async () => {
    const { open, onerror } = await opened()
    server.mockImplementationOnce(async () => Response.json({ nonce: 'abcdefgh12345678' }))
    server.mockImplementationOnce(async () => Response.json({ message: 'Invalid Or Expired Nonce' }, { status: 401 }))
    const opening = open()
    await choose()
    await opening
    expect(onerror).toHaveBeenCalledWith('Sign-in failed: “Invalid Or Expired Nonce”')
    expect(session.me).toBeNull()
  })

  it('shares one attempt between presses, across instances', async () => {
    const first = await opened()
    const second = await opened()
    const a = first.open()
    const b = second.open()
    expect(b).toBe(a)
    await choose()
    await Promise.all([a, b])
    expect(session.me).toBe(fake.address)
    expect(fake.requests.filter((method) => method === 'eth_requestAccounts')).toHaveLength(1)
    expect(signs()).toBe(1)
  })
})

describe('SIWE’s errors outside a sign-in', () => {
  it('says why the remembered wallet couldn’t be reconnected', async () => {
    fake.connected = true
    remember('test.fake')
    fake.rejectNext(4001, FRAME)
    const onerror = vi.fn()
    await render(SIWE, { onerror })
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith(`Reconnecting your wallet failed.. Your wallet said: “${FRAME}”`))
    expect(wallet.connection).toBeNull()
  })

  it('says why the session couldn’t be checked', async () => {
    remotes.whoami.mockRejectedValue(new Error('Network down.'))
    const onerror = vi.fn()
    await render(SIWE, { onerror })
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('Checking your session failed.: “Network down.”'))
  })

  it('tells only one of several instances about a failure on loading', async () => {
    remotes.whoami.mockRejectedValue(new Error('Network down.'))
    const first = vi.fn()
    const second = vi.fn()
    await render(SIWE, { onerror: first })
    await render(SIWE, { onerror: second })
    await vi.waitFor(() => expect(first).toHaveBeenCalled())
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect([...first.mock.calls, ...second.mock.calls]).toEqual([['Checking your session failed.: “Network down.”']])
  })

  it('says why disconnecting failed', async () => {
    remotes.whoami.mockResolvedValue(fake.address.toLowerCase())
    remotes.logout.mockRejectedValueOnce(new Error('Network down.'))
    const onerror = vi.fn()
    await render(SIWE, { onerror })
    await vi.waitFor(() => expect(session.me).not.toBeNull())
    const disconnect = [...document.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === 'Disconnect')!
    disconnect.click()
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('Disconnecting failed: “Network down.”'))
  })
})

describe('SIWE when one visitor follows another', () => {
  /** The session cookie, as the server sets, reads & clears it. */
  let cookie: string | null
  const button = (name: string) => (
    [...document.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === name)!
  )
  const opened = async () => {
    const onerror = vi.fn()
    const screen = await render(SIWE, { onerror })
    await vi.waitFor(() => expect(remotes.whoami).toHaveBeenCalled())
    const { open } = screen.component as unknown as { open: () => Promise<void> }
    /** Presses to sign in, choosing the fake in the picker. */
    const press = async () => {
      const opening = open()
      await choose()
      await opening
    }
    return { press, onerror }
  }

  beforeEach(() => {
    cookie = null
    remotes.whoami.mockImplementation(async () => cookie)
    remotes.logout.mockImplementation(async () => {
      cookie = null
    })
    server.mockImplementation(async (url, init) => {
      const res = await answer(url, init)
      if(url === '/api/auth/verify' && res.ok) {
        const { address } = await res.clone().json() as { address: string }
        cookie = address.toLowerCase()
      }
      return res
    })
  })

  afterEach(() => {
    server.mockImplementation(answer)
  })

  it('signs the next visitor in after the first disconnects', async () => {
    const { press, onerror } = await opened()
    await press()
    const first = fake.address
    expect(session.me).toBe(first)
    button('Disconnect').click()
    await vi.waitFor(() => expect(session.me).toBeNull())
    expect(cookie).toBeNull()
    fake.switchTo(KEY_B)
    await press()
    expect(session.me).toBe(fake.address)
    expect(fake.address).not.toBe(first)
    expect(cookie).toBe(fake.address.toLowerCase())
    expect(signs()).toBe(2)
    expect(onerror).not.toHaveBeenCalled()
  })

  it('signs the next visitor in with one press, ending another account’s session', async () => {
    cookie = fake.address.toLowerCase()
    const { press, onerror } = await opened()
    await vi.waitFor(() => expect(session.me).toBe(cookie))
    fake.switchTo(KEY_B)
    await press()
    expect(session.me).toBe(fake.address)
    expect(cookie).toBe(fake.address.toLowerCase())
    expect(remotes.logout).toHaveBeenCalledOnce()
    expect(signs()).toBe(1)
    expect(onerror).not.toHaveBeenCalled()
  })

  it('asks the server afresh after a sign-out, not taking up the session just ended', async () => {
    cookie = fake.address.toLowerCase()
    await opened()
    await vi.waitFor(() => expect(session.me).toBe(cookie))
    button('Disconnect').click()
    await vi.waitFor(() => expect(session.me).toBeNull())
    fake.switchTo(KEY_B)
    const { press } = await opened()
    await press()
    expect(session.me).toBe(fake.address)
    expect(remotes.logout).toHaveBeenCalledOnce()
  })
})
