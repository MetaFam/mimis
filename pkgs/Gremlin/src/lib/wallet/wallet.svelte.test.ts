import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Counts calls into the lazily loaded layer, which is otherwise real. */
const spies = vi.hoisted(() => ({ choices: 0, open: 0 }))
vi.mock('./browser.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('./browser.js')>()
  return {
    ...real,
    choices: (...args: Parameters<typeof real.choices>) => {
      spies.choices++
      return real.choices(...args)
    },
    open: (...args: Parameters<typeof real.open>) => {
      spies.open++
      return real.open(...args)
    },
  }
})

import { recoverTypedDataAddress, verifyMessage } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { typedDataFor } from '#lib/updates.js'
import { CID } from 'multiformats/cid'
import { identity } from 'multiformats/hashes/identity'
import { KEY_B, fakeWallet, pose, removeAll } from './fakeWallet.js'
import { AccountChanged, NoWallet, PhoneUnreachable, forget, isPhone, remember, remembered, wallet, type WalletChoice } from './wallet.svelte.js'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  pose()
})

describe('the wallet module’s static part', () => {
  it('starts with no connection, no loss & no picker', () => {
    expect(wallet.connection).toBeNull()
    expect(wallet.lost).toBeNull()
    expect(wallet.picking).toBeNull()
  })

  it('remembers, recalls & forgets a wallet', () => {
    expect(remembered()).toBeNull()
    remember('io.metamask')
    expect(localStorage.getItem('mimis.wallet')).toBe('io.metamask')
    expect(remembered()).toBe('io.metamask')
    forget()
    expect(localStorage.getItem('mimis.wallet')).toBeNull()
    expect(remembered()).toBeNull()
  })

  it.each([
    ['an Android phone', 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36', undefined, true],
    ['an iPhone', 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', undefined, true],
    ['desktop Chrome', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36', undefined, false],
    ['a client hint saying mobile', 'Mozilla/5.0 (X11; Linux x86_64)', true, true],
    ['a client hint saying not mobile', 'Mozilla/5.0 (Linux; Android 14)', false, false],
  ])('tells %s apart', (_, agent, mobile, phone) => {
    pose({ agent, mobile })
    expect(isPhone()).toBe(phone)
  })

  it.each(['signMessage', 'signTypedData'] as const)('refuses to %s with no wallet', async (method) => {
    await expect(
      method === 'signMessage'
        ? wallet.signMessage('hello')
        : wallet.signTypedData({ types: {}, primaryType: 'EIP712Domain', domain: {}, message: {} } as never)
    ).rejects.toThrow('No wallet is connected.')
  })

  it('has its own error for each failure', () => {
    const errors = [new NoWallet(), new AccountChanged(privateKeyToAccount(KEY_B).address), new PhoneUnreachable('Unreachable.', { cause: new Error('relay') })]
    for(const error of errors) expect(error).toBeInstanceOf(Error)
    expect(new Set(errors.map(({ name }) => name)).size).toBe(3)
    expect(errors[2].cause).toBeInstanceOf(Error)
  })
})

const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/124.0 Safari/537.36'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36'

/** Waits for the picker to have found its wallets. */
const found = async () => (
  vi.waitFor(() => {
    const choices = wallet.picking?.choices
    expect(Array.isArray(choices)).toBe(true)
    return choices as Array<WalletChoice>
  })
)
const announced = (options: Parameters<typeof fakeWallet>[0] = {}) => {
  const fake = fakeWallet(options)
  fake.announce()
  return fake
}
const injected = (provider?: unknown) => {
  Object.defineProperty(window, 'ethereum', { value: provider, configurable: true, writable: true })
}

describe('connect() & restore() with browser wallets (US1)', () => {
  beforeEach(() => {
    pose({ agent: DESKTOP, mobile: false })
  })

  afterEach(async () => {
    wallet.picking?.close()
    if(wallet.connection) await wallet.disconnect()
    removeAll()
    injected(undefined)
    localStorage.clear()
  })

  it('loads nothing for wallets while none is remembered or asked for', async () => {
    expect(await wallet.restore()).toBeNull()
    expect(spies.choices).toBe(0)
    expect(spies.open).toBe(0)
  })

  it('opens the picker at once, before the wallets are found (R13)', async () => {
    announced()
    const connecting = wallet.connect()
    expect(wallet.picking?.choices).toBe('loading')
    await found()
    wallet.picking!.close()
    expect(await connecting).toBeNull()
  })

  it('lists each announced wallet once, in order, by name & icon', async () => {
    announced({ rdns: 'io.a', name: 'Wallet A', icon: 'data:image/svg+xml,a' })
    announced({ rdns: 'io.b', name: 'Wallet B', icon: 'data:image/svg+xml,b' })
    announced({ rdns: 'io.a', name: 'Wallet A', icon: 'data:image/svg+xml,a' })
    void wallet.connect()
    const choices = await found()
    expect(choices.map(({ id, name, icon }) => ({ id, name, icon }))).toEqual([
      { id: 'io.a', name: 'Wallet A', icon: 'data:image/svg+xml,a' },
      { id: 'io.b', name: 'Wallet B', icon: 'data:image/svg+xml,b' },
    ])
  })

  it('falls back to the browser’s default wallet only when none announces itself', async () => {
    injected(fakeWallet().provider)
    void wallet.connect()
    expect((await found()).map(({ id, name }) => ({ id, name }))).toEqual([{ id: 'injected', name: 'Browser wallet' }])
    wallet.picking!.close()
    await vi.waitFor(() => expect(wallet.picking).toBeNull())
    announced({ rdns: 'io.a' })
    void wallet.connect()
    expect((await found()).map(({ id }) => id)).toEqual(['io.a'])
  })

  it('connects the chosen wallet & remembers it', async () => {
    const fake = announced({ rdns: 'io.a' })
    announced({ rdns: 'io.b', key: KEY_B })
    const connecting = wallet.connect()
    await found()
    wallet.picking!.choose('io.a')
    const connection = await connecting
    expect(connection).toMatchObject({ id: 'io.a', address: fake.address, chainId: 1 })
    expect(wallet.connection).toBe(connection)
    expect(wallet.lost).toBeNull()
    expect(wallet.picking).toBeNull()
    expect(remembered()).toBe('io.a')
    expect(fake.requests).toEqual(['eth_requestAccounts', 'eth_chainId'])
  })

  it('shows the picker on a desktop even for one wallet (FR-003)', async () => {
    announced()
    void wallet.connect()
    expect(await found()).toHaveLength(1)
  })

  it('connects nothing when the picker is closed', async () => {
    const fake = announced()
    const connecting = wallet.connect()
    await found()
    wallet.picking!.close()
    expect(await connecting).toBeNull()
    expect(wallet.connection).toBeNull()
    expect(remembered()).toBeNull()
    expect(fake.requests).toEqual([])
  })

  it('asks a phone’s one wallet directly, with no picker', async () => {
    pose({ agent: ANDROID })
    const fake = announced()
    const seen: Array<unknown> = []
    const stop = $effect.root(() => {
      $effect(() => {
        seen.push(wallet.picking)
      })
    })
    const connection = await wallet.connect()
    stop()
    expect(connection?.address).toBe(fake.address)
    expect(seen.every((picking) => picking === null)).toBe(true)
  })

  it('shows the picker on a phone with two wallets', async () => {
    pose({ agent: ANDROID })
    announced({ rdns: 'io.a' })
    announced({ rdns: 'io.b' })
    void wallet.connect()
    expect(await found()).toHaveLength(2)
  })

  it('signs a message that verifies as the connected account', async () => {
    const fake = announced()
    const connecting = wallet.connect()
    await found()
    wallet.picking!.choose('test.fake')
    await connecting
    const signature = await wallet.signMessage('hello')
    expect(await verifyMessage({ address: fake.address, message: 'hello', signature })).toBe(true)
  })

  it('restores a remembered wallet without asking for accounts', async () => {
    const fake = announced()
    fake.connected = true
    remember('test.fake')
    const connection = await wallet.restore()
    expect(connection).toMatchObject({ id: 'test.fake', address: fake.address })
    expect(wallet.connection).toBe(connection)
    expect(fake.requests).not.toContain('eth_requestAccounts')
  })

  it('restores nothing from a locked wallet, without error', async () => {
    announced()
    remember('test.fake')
    expect(await wallet.restore()).toBeNull()
    expect(wallet.connection).toBeNull()
    expect(remembered()).toBe('test.fake')
  })

  it('restores nothing from a wallet that’s gone, without error', async () => {
    const fake = announced()
    fake.connected = true
    fake.remove()
    remember('test.fake')
    expect(await wallet.restore()).toBeNull()
  })

  it('shares one restore between callers', async () => {
    const fake = announced()
    fake.connected = true
    remember('test.fake')
    const before = spies.open
    const [a, b] = await Promise.all([wallet.restore(), wallet.restore()])
    expect(a).toBe(b)
    expect(spies.open - before).toBe(1)
    expect(fake.requests.filter((method) => method === 'eth_accounts')).toHaveLength(1)
  })
})

/** A real CID for `text`, as Updates hold. */
const cidOf = (text: string) => CID.create(1, 0x55, identity.digest(new TextEncoder().encode(text)))

describe('signTypedData (US2)', () => {
  let fake: ReturnType<typeof fakeWallet>

  beforeEach(async () => {
    pose({ agent: DESKTOP, mobile: false })
    fake = announced()
    const connecting = wallet.connect()
    await found()
    wallet.picking!.choose('test.fake')
    await connecting
  })

  afterEach(async () => {
    if(wallet.connection) await wallet.disconnect()
    removeAll()
    localStorage.clear()
  })

  const update = () => typedDataFor({
    author: fake.address, device: 'd1', sequence: 3, spots: cidOf('spots'), previous: undefined,
  })

  it('signs an Update that recovers to the connected account', async () => {
    const signature = await wallet.signTypedData(update())
    expect(await recoverTypedDataAddress({ ...update(), signature })).toBe(fake.address)
    expect(fake.requests.filter((method) => method === 'eth_signTypedData_v4')).toHaveLength(1)
  })

  it('refuses a signature made after the account switched (R5)', async () => {
    fake.hold()
    const signing = wallet.signTypedData(update())
    fake.switchTo(KEY_B)
    fake.release()
    const refused = await signing.catch((err) => err)
    expect(refused).toBeInstanceOf(AccountChanged)
    expect(refused.address).toBe(privateKeyToAccount(KEY_B).address)
  })
})

describe('following the wallet (US3)', () => {
  /** Connects a newly announced fake through the picker. */
  const connected = async (options: Parameters<typeof fakeWallet>[0] = {}) => {
    const fake = announced(options)
    const connecting = wallet.connect()
    await found()
    wallet.picking!.choose(options.rdns ?? 'test.fake')
    await connecting
    return fake
  }
  const B = privateKeyToAccount(KEY_B).address

  beforeEach(() => {
    pose({ agent: DESKTOP, mobile: false })
  })

  afterEach(async () => {
    wallet.picking?.close()
    if(wallet.connection) await wallet.disconnect()
    removeAll()
    localStorage.clear()
  })

  it('follows an account switch, signing as the new account', async () => {
    const fake = await connected()
    fake.switchTo(KEY_B)
    await vi.waitFor(() => expect(wallet.connection?.address).toBe(B))
    const signature = await wallet.signMessage('hello')
    expect(await verifyMessage({ address: B, message: 'hello', signature })).toBe(true)
  })

  it('lets a locked wallet go, remembering it, & takes it back silently once unlocked', async () => {
    const fake = await connected()
    fake.lock()
    await vi.waitFor(() => expect(wallet.connection).toBeNull())
    expect(wallet.lost).toBe('locked')
    expect(remembered()).toBe('test.fake')
    fake.connected = true
    fake.requests.length = 0
    expect((await wallet.restore())?.address).toBe(fake.address)
    expect(wallet.lost).toBeNull()
    expect(fake.requests).not.toContain('eth_requestAccounts')
  })

  it.each([
    ['', undefined],
    [', even when the wallet can’t revoke', 4200],
  ])('ends the connection on disconnect, forgetting the wallet%s', async (_, code) => {
    const fake = await connected()
    if(code) fake.rejectNext(code)
    await wallet.disconnect()
    expect(fake.requests).toContain('wallet_revokePermissions')
    expect(wallet.connection).toBeNull()
    expect(wallet.lost).toBe('ended')
    expect(remembered()).toBeNull()
  })

  it('revokes the accounts permission, as EIP-2255 has it', async () => {
    const fake = await connected()
    const request = vi.spyOn(fake.provider, 'request')
    await wallet.disconnect()
    expect(request).toHaveBeenCalledWith({ method: 'wallet_revokePermissions', params: [{ eth_accounts: {} }] })
  })

  it('stops following a wallet once another is connected', async () => {
    const first = await connected({ rdns: 'io.first' })
    const second = await connected({ rdns: 'io.second', key: KEY_B })
    first.switchTo(KEY_B)
    first.lock()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(wallet.connection?.id).toBe('io.second')
    expect(wallet.connection?.address).toBe(second.address)
  })
})

describe('without a WalletConnect project id (US5, FR-010)', () => {
  beforeEach(() => {
    pose({ agent: DESKTOP, mobile: false })
  })

  afterEach(() => {
    wallet.picking?.close()
    removeAll()
  })

  it('offers no phone wallet', async () => {
    announced()
    const connecting = wallet.connect()
    expect((await found()).map(({ id }) => id)).toEqual(['test.fake'])
    wallet.picking!.close()
    expect(await connecting).toBeNull()
  })

  it('has no wallet at all to offer with no browser wallet', async () => {
    await expect(wallet.connect()).rejects.toBeInstanceOf(NoWallet)
  })
})
