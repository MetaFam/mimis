import { afterEach, describe, expect, it, vi } from 'vitest'

const { moveSpot, spotId, refresh } = vi.hoisted(() => ({
  moveSpot: vi.fn(async () => {}),
  spotId: vi.fn(async () => 3),
  refresh: vi.fn(),
}))

vi.mock('#lib/remotes/moveSpot.remote.js', () => ({ moveSpot }))
vi.mock('#lib/remotes/moveContent.remote.js', () => ({ moveContent: vi.fn() }))
vi.mock('#lib/remotes/spotId.remote.js', () => ({ spotId }))
vi.mock('#lib/remotes/listing.remote.js', () => ({ listing: vi.fn(() => ({ refresh })) }))
vi.mock('#lib/ipfs.js', () => ({ addFiles: vi.fn() }))

const { dropGenerator } = await import('#lib')

afterEach(() => {
  document.body.innerHTML = ''
  moveSpot.mockClear()
  spotId.mockClear()
  refresh.mockClear()
})

/** Drags a Spot from `/a` & drops it on a target at `/a/b`. */
const dragSpot = (options: { moves?: boolean } = {}) => {
  const { source } = dropGenerator({ path: () => ['a'] })
  const { target } = dropGenerator({ path: () => ['a', 'b'], ...options })
  const dragged = document.createElement('img')
  Object.assign(dragged.dataset, { kind: 'spot', id: '5', from: '4' })
  const onto = document.createElement('li')
  document.body.appendChild(dragged)
  document.body.appendChild(onto)
  source(dragged)
  target(onto)
  dragged.dispatchEvent(new DragEvent('dragstart', { bubbles: true }))
  onto.dispatchEvent(new DragEvent('drop', {
    bubbles: true, cancelable: true, dataTransfer: new DataTransfer(),
  }))
}

describe('dropGenerator moves (FR-008)', () => {
  it('moves a Spot dropped on a target, as before', async () => {
    dragSpot()
    await vi.waitFor(() => expect(moveSpot).toHaveBeenCalledWith({ what: 5, from: 4, to: 3 }))
  })

  it('moves nothing dropped on a target that takes only files', async () => {
    dragSpot({ moves: false })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(spotId).not.toHaveBeenCalled()
    expect(moveSpot).not.toHaveBeenCalled()
  })
})
