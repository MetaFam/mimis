import { afterEach, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { recoverTypedDataAddress, type Hex } from 'viem'
import { CID } from 'multiformats/cid'
import { identity } from 'multiformats/hashes/identity'
import settings from '#lib/settings.svelte.js'
import { typedDataFor } from '#lib/updates.js'
import { fakeWallet, pose, removeAll } from '#lib/wallet/fakeWallet.js'
import { wallet } from '#lib/wallet/wallet.svelte.js'
import PublishDialog from './PublishDialog.svelte'

const { pending, preparePublish, commitPublish } = vi.hoisted(() => ({
  pending: vi.fn(),
  preparePublish: vi.fn(),
  commitPublish: vi.fn(),
}))

vi.mock('#lib/remotes/pending.remote.js', () => ({ pending }))
vi.mock('#lib/remotes/stage.remote.js', () => ({ stage: vi.fn() }))
vi.mock('#lib/remotes/preparePublish.remote.js', () => ({ preparePublish }))
vi.mock('#lib/remotes/commitPublish.remote.js', () => ({ commitPublish }))
vi.mock('#lib/mirror.js', () => ({ mirror: vi.fn() }))

/** A real CID for `text`, as Updates hold. */
const cidOf = (text: string) => CID.create(1, 0x55, identity.digest(new TextEncoder().encode(text)))

afterEach(async () => {
  if(wallet.connection) await wallet.disconnect()
  removeAll()
  pose()
  localStorage.clear()
  document.body.innerHTML = ''
})

it('publishes an Update signed by the connected wallet, asking it once (US2)', async () => {
  settings.useKubo = false
  pose({ mobile: false })
  const fake = fakeWallet()
  fake.announce()
  const connecting = wallet.connect()
  await vi.waitFor(() => expect(Array.isArray(wallet.picking?.choices)).toBe(true))
  wallet.picking!.choose('test.fake')
  await connecting

  const signed = { author: fake.address, device: 'd1', sequence: 4, spots: cidOf('spots'), previous: cidOf('previous') }
  const { message, ...typedData } = typedDataFor(signed)
  // As the server sends it: JSON, so the sequence comes as a string.
  preparePublish.mockResolvedValue({
    nothing: false, plan: 'sealed', included: [], counts: { spots: 1, contents: 0 },
    typedData: { ...typedData, message: { ...message, sequence: String(message.sequence) } },
  })
  commitPublish.mockResolvedValue({ cid: 'bafyupdate', sequence: 4, device: 'd1' })
  pending.mockImplementation(() => Object.assign(
    Promise.resolve({ staged: [{ id: 1, uuid: 'u1', path: [], isNew: true, staged: true, added: 1, removed: 0 }], unstaged: [] }),
    { refresh: vi.fn() },
  ))

  await render(PublishDialog, { props: { me: fake.address } })
  document.querySelector<HTMLDialogElement>('dialog#publish')!.showModal()
  const publish = () => (
    [...document.querySelectorAll<HTMLButtonElement>('dialog#publish button')]
    .find((button) => button.textContent?.trim() === 'Publish')
  )
  await vi.waitFor(() => expect(publish()?.disabled).toBe(false))
  publish()!.click()
  await vi.waitFor(() => expect(commitPublish).toHaveBeenCalledOnce())

  const { signature } = commitPublish.mock.calls[0][0] as { signature: Hex }
  expect(await recoverTypedDataAddress({ ...typedDataFor(signed), signature })).toBe(fake.address)
  expect(fake.requests.filter((method) => method === 'eth_signTypedData_v4')).toHaveLength(1)
})
