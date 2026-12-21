import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { verifyMessage } from 'viem'
import { parseSiweMessage } from 'viem/siwe'
import { noteFor } from '#lib/signin.js'
import { KEY_B, fakeWallet, removeAll, type FakeWallet } from './fakeWallet.js'
import { wallet } from './wallet.svelte.js'
import { session } from './session.svelte.js'

const remotes = vi.hoisted(() => ({ whoami: vi.fn(), logout: vi.fn() }))
vi.mock('#lib/remotes/whoami.remote.js', async () => ({
  whoami: (await import('#lib/wallet/fakeQuery.js')).fakeQuery(() => remotes.whoami()),
}))
vi.mock('#lib/remotes/logout.remote.js', () => ({ logout: remotes.logout }))

const NONCE = 'abcdefgh12345678'
const verified: Array<string> = []

/** The server’s nonce & verify endpoints, checking signatures for real. */
const server = vi.fn(async (url: string, init?: RequestInit) => {
  const body = JSON.parse(init?.body as string)
  if(url === '/api/auth/nonce') return Response.json({ nonce: NONCE })
  if(url === '/api/auth/verify') {
    const { address } = parseSiweMessage(body.message)
    const ok = await verifyMessage({ address: address!, message: body.message, signature: body.signature })
    verified.push(body.message)
    return ok ? Response.json({ address }) : new Response(null, { status: 401, statusText: 'Bad signature' })
  }
  throw new Error(`Unexpected fetch: ${url}`)
})

let fake: FakeWallet

const connect = async () => {
  const connecting = wallet.connect()
  await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
  wallet.picking!.choose('test.fake')
  return connecting
}

beforeEach(() => {
  vi.stubGlobal('fetch', server)
  remotes.whoami.mockReset().mockResolvedValue(null)
  remotes.logout.mockReset().mockResolvedValue(undefined)
  server.mockClear()
  verified.length = 0
  fake = fakeWallet()
  fake.announce()
})

afterEach(async () => {
  if(wallet.connection) await wallet.disconnect()
  await session.signOut()
  remotes.logout.mockClear()
  removeAll()
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('session.resume() (FR-006)', () => {
  it('takes up the server’s session with no wallet at all', async () => {
    remotes.whoami.mockResolvedValue('0x00000000000000000000000000000000000000aa')
    expect(await session.resume()).toBe('0x00000000000000000000000000000000000000aa')
    expect(session.me).toBe('0x00000000000000000000000000000000000000aa')
    expect(wallet.connection).toBeNull()
  })

  it('asks the server once, however many ask', async () => {
    remotes.whoami.mockResolvedValue('0x00000000000000000000000000000000000000aa')
    await Promise.all([session.resume(), session.resume()])
    await session.resume()
    expect(remotes.whoami).toHaveBeenCalledOnce()
  })

  it('keeps a sign-in made while the server was being asked', async () => {
    let answer!: (address: string | null) => void
    remotes.whoami.mockReturnValue(new Promise((resolve) => {
      answer = resolve
    }))
    const resuming = session.resume()
    await connect()
    await session.signIn()
    answer(null)
    await resuming
    expect(session.me).toBe(fake.address)
  })

  it('leaves no one signed in without a session', async () => {
    expect(await session.resume()).toBeNull()
    expect(session.me).toBeNull()
  })
})

describe('session.signIn() (FR-004)', () => {
  it('signs in as the connected wallet with a verified SIWE message', async () => {
    await connect()
    expect(await session.signIn()).toBe(fake.address)
    expect(session.me).toBe(fake.address)
    const message = parseSiweMessage(verified[0])
    expect(message).toMatchObject({
      address: fake.address,
      domain: location.host,
      uri: location.origin,
      chainId: 1,
      statement: 'Sign in to Mïmis.',
      nonce: NONCE,
      version: '1',
    })
    expect(fake.requests.filter((method) => method === 'personal_sign')).toHaveLength(1)
  })

  it('signs once, however many ask', async () => {
    await connect()
    await Promise.all([session.signIn(), session.signIn()])
    expect(fake.requests.filter((method) => method === 'personal_sign')).toHaveLength(1)
  })

  it('refuses without a wallet', async () => {
    await expect(session.signIn()).rejects.toThrow('No wallet is connected.')
  })

  it('says why the server refused', async () => {
    await connect()
    server.mockImplementationOnce(async () => Response.json({ nonce: NONCE }))
    server.mockImplementationOnce(async () => new Response(null, { status: 401, statusText: 'Bad signature' }))
    const failure = await session.signIn().catch((err) => err)
    expect(noteFor(failure)).toBe('Sign-in failed: “Bad signature”')
    expect(session.me).toBeNull()
  })

  it('says what the server’s error said', async () => {
    await connect()
    server.mockImplementationOnce(async () => Response.json({ nonce: NONCE }))
    server.mockImplementationOnce(async () => Response.json({ message: 'Invalid Signature' }, { status: 401 }))
    const failure = await session.signIn().catch((err) => err)
    expect(noteFor(failure)).toBe('Sign-in failed: “Invalid Signature”')
    expect(session.me).toBeNull()
  })

  it('says why no nonce was given, without asking for a signature', async () => {
    await connect()
    server.mockImplementationOnce(async () => Response.json({ message: 'Address Is Required' }, { status: 422 }))
    const failure = await session.signIn().catch((err) => err)
    expect(noteFor(failure)).toBe('Sign-in failed: “Address Is Required”')
    expect(fake.requests).not.toContain('personal_sign')
  })

  it('names the status when the server gives no reason', async () => {
    await connect()
    server.mockImplementationOnce(async () => Response.json({ nonce: NONCE }))
    server.mockImplementationOnce(async () => new Response('<h1>Bad Gateway</h1>', { status: 502 }))
    const failure = await session.signIn().catch((err) => err)
    expect(noteFor(failure)).toBe('Sign-in failed: “The server answered 502.”')
  })

  it('is cancelled when the wallet refuses to sign', async () => {
    await connect()
    fake.rejectNext(4001)
    const failure = await session.signIn().catch((err) => err)
    expect(noteFor(failure)).toBe('Sign-in was cancelled. Your wallet said: “User rejected the request.”')
    expect(session.me).toBeNull()
  })
})

describe('session.signOut()', () => {
  it('ends the session once', async () => {
    remotes.whoami.mockResolvedValue('0x00000000000000000000000000000000000000aa')
    await session.resume()
    await Promise.all([session.signOut(), session.signOut()])
    expect(remotes.logout).toHaveBeenCalledOnce()
    expect(session.me).toBeNull()
  })

  it('does nothing when no one is signed in', async () => {
    await session.signOut()
    expect(remotes.logout).not.toHaveBeenCalled()
  })

  it('asks the server again after signing out', async () => {
    remotes.whoami.mockResolvedValue('0x00000000000000000000000000000000000000aa')
    await session.resume()
    await session.signOut()
    remotes.whoami.mockResolvedValue(null)
    expect(await session.resume()).toBeNull()
    expect(remotes.whoami).toHaveBeenCalledTimes(2)
  })
})

describe('the session’s rules (contracts/session.md § Rules, US3)', () => {
  /** Signed in as the fake’s account, as the server vouches, lowercased. */
  const signedIn = async () => {
    remotes.whoami.mockResolvedValue(fake.address.toLowerCase())
    await session.resume()
    expect(session.me).toBe(fake.address.toLowerCase())
  }
  /** Lets the rules’ effect & any sign-out run. */
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))

  it('ends the session when the wallet switches accounts, keeping the wallet & asking no signature', async () => {
    await connect()
    await signedIn()
    fake.switchTo(KEY_B)
    await vi.waitFor(() => expect(session.me).toBeNull())
    expect(remotes.logout).toHaveBeenCalledOnce()
    expect(wallet.connection).not.toBeNull()
    expect(fake.requests).not.toContain('personal_sign')
  })

  it('ends the session when a wallet on another account connects', async () => {
    await signedIn()
    fake.switchTo(KEY_B)
    await connect()
    await vi.waitFor(() => expect(session.me).toBeNull())
    expect(remotes.logout).toHaveBeenCalledOnce()
  })

  it('ends the session when the connection is ended', async () => {
    await connect()
    await signedIn()
    await wallet.disconnect()
    await vi.waitFor(() => expect(session.me).toBeNull())
    expect(remotes.logout).toHaveBeenCalledOnce()
  })

  it('keeps the session when the wallet locks', async () => {
    await connect()
    await signedIn()
    fake.lock()
    await vi.waitFor(() => expect(wallet.lost).toBe('locked'))
    await settle()
    expect(remotes.logout).not.toHaveBeenCalled()
    expect(session.me).toBe(fake.address.toLowerCase())
  })

  it('keeps the session with no wallet connected', async () => {
    await signedIn()
    await settle()
    expect(remotes.logout).not.toHaveBeenCalled()
  })

  it('keeps a session taken up after an earlier disconnect', async () => {
    await connect()
    await wallet.disconnect()
    await signedIn()
    await settle()
    expect(remotes.logout).not.toHaveBeenCalled()
  })

  it('keeps the session while the wallet is on its account, however it’s cased', async () => {
    await connect()
    await signedIn()
    await settle()
    expect(wallet.connection?.address).not.toBe(session.me)
    expect(remotes.logout).not.toHaveBeenCalled()
  })

  it('logs out once for several changes at once', async () => {
    await connect()
    await signedIn()
    fake.switchTo(KEY_B)
    void wallet.disconnect()
    void session.signOut()
    await vi.waitFor(() => expect(session.me).toBeNull())
    await settle()
    expect(remotes.logout).toHaveBeenCalledOnce()
  })
})
