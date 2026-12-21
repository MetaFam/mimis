import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { verifyMessage } from 'viem'
import { parseSiweMessage } from 'viem/siwe'
import { pose } from '#lib/wallet/fakeWallet.js'
import { phone } from '#lib/wallet/fakePhone.js'
import { session } from '#lib/wallet/session.svelte.js'
import { wallet } from '#lib/wallet/wallet.svelte.js'
import SIWE from './SIWE.svelte'

vi.mock('$app/env/public', () => ({ PUBLIC_WALLETCONNECT_PROJECT_ID: 'test' }))
vi.mock('#lib/wallet/phone.js', async () => (await import('#lib/wallet/fakePhone.js')).phoneModule())
const remotes = vi.hoisted(() => ({ whoami: vi.fn(), logout: vi.fn() }))
vi.mock('#lib/remotes/whoami.remote.js', async () => ({
  whoami: (await import('#lib/wallet/fakeQuery.js')).fakeQuery(() => remotes.whoami()),
}))
vi.mock('#lib/remotes/logout.remote.js', () => ({ logout: remotes.logout }))

const server = vi.fn(async (url: string, init?: RequestInit) => {
  const body = JSON.parse(init?.body as string)
  if(url === '/api/auth/nonce') return Response.json({ nonce: 'abcdefgh12345678' })
  const { address } = parseSiweMessage(body.message)
  const ok = await verifyMessage({ address: address!, message: body.message, signature: body.signature })
  return ok ? Response.json({ address }) : new Response(null, { status: 401, statusText: 'Bad signature' })
})

beforeEach(() => {
  vi.stubGlobal('fetch', server)
  remotes.whoami.mockReset().mockResolvedValue(null)
  remotes.logout.mockReset().mockResolvedValue(undefined)
  phone.reset()
  pose({ mobile: false })
})

afterEach(async () => {
  wallet.picking?.close()
  if(wallet.connection) await wallet.disconnect()
  await session.signOut()
  pose()
  localStorage.clear()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

it('signs in through a paired phone, & out when the pairing ends in the app (US5-6)', async () => {
  const screen = await render(SIWE)
  const opening = (screen.component as unknown as { open: () => Promise<void> }).open()
  await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
  wallet.picking!.choose('phone')
  await vi.waitFor(() => expect(wallet.picking?.pairing?.uri).toBeTruthy())
  phone.approve()
  await opening
  expect(session.me).toBe(phone.paired.address)
  expect(phone.paired.requests.filter((method) => method === 'personal_sign')).toHaveLength(1)
  phone.paired.emit('disconnect')
  await vi.waitFor(() => expect(session.me).toBeNull())
  expect(remotes.logout).toHaveBeenCalledOnce()
})
