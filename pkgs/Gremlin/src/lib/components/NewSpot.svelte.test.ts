import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'

const { spotId, upsertSpot } = vi.hoisted(() => ({
  spotId: vi.fn(async () => 7),
  upsertSpot: vi.fn(async () => 8),
}))
vi.mock('#lib/remotes/spotId.remote.js', () => ({ spotId }))
vi.mock('#lib/remotes/upsertSpot.remote.js', () => ({ upsertSpot }))
vi.mock('#lib/remotes/listing.remote.js', () => ({
  listing: vi.fn(() => ({ refresh: vi.fn() })),
}))

const NewSpot = (await import('./NewSpot.svelte')).default

afterEach(() => {
  document.body.innerHTML = ''
})

describe('adding a directory', () => {
  it('makes the path it’s added at in the own tree, as from a published view', async () => {
    await render(NewSpot, { path: ['docs', 'notes'] })
    const input = document.querySelector<HTMLInputElement>('input[name="path"]')!
    input.value = 'drafts'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    document.querySelector<HTMLFormElement>('form')!.requestSubmit(
      document.querySelector<HTMLButtonElement>('button.add')!,
    )
    await vi.waitFor(() => expect(upsertSpot).toHaveBeenCalledWith({ containerId: 7, subdirectory: ['drafts'] }))
    expect(spotId).toHaveBeenCalledWith({ path: ['docs', 'notes'], create: true })
  })
})
