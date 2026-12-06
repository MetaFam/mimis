import { afterEach, describe, expect, it, vi } from 'vitest'
import { error } from '@sveltejs/kit'

const { moveSpot, moveContent, spotId, listing, refresh, addFiles } = vi.hoisted(() => {
  const refresh = vi.fn()
  return {
    moveSpot: vi.fn(async () => {}),
    moveContent: vi.fn(async () => {}),
    spotId: vi.fn(async () => 3),
    listing: vi.fn<(where: { path: Array<string> }) => { refresh: () => void }>(() => ({ refresh })),
    refresh,
    addFiles: vi.fn(async () => {}),
  }
})

vi.mock('#lib/remotes/moveSpot.remote.js', () => ({ moveSpot }))
vi.mock('#lib/remotes/moveContent.remote.js', () => ({ moveContent }))
vi.mock('#lib/remotes/spotId.remote.js', () => ({ spotId }))
vi.mock('#lib/remotes/listing.remote.js', () => ({ listing }))
vi.mock('#lib/ipfs.js', () => ({ addFiles }))

const { dropGenerator } = await import('#lib')

afterEach(() => {
  document.body.innerHTML = ''
  moveSpot.mockClear()
  moveContent.mockClear()
  spotId.mockClear()
  spotId.mockImplementation(async () => 3)
  listing.mockClear()
  refresh.mockClear()
  moveContent.mockReset()
  moveContent.mockImplementation(async () => {})
  addFiles.mockReset()
  addFiles.mockImplementation(async () => {})
})

type Options = Omit<Parameters<typeof dropGenerator>[0], 'path'>

/** Drags an item from `/a` & drops it on a target at `/a/b`. */
const drag = (data: Record<string, string>, options: Options = {}) => {
  const { source } = dropGenerator({ path: () => ['a'] })
  const { target } = dropGenerator({ path: () => ['a', 'b'], ...options })
  const dragged = document.createElement('img')
  Object.assign(dragged.dataset, data)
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
const dragSpot = (options: Options = {}) => drag({ kind: 'spot', id: '5', from: '4' }, options)
const dragContent = (options: Options = {}) => drag({ kind: 'content', id: '7', from: '4' }, options)
/** Lets a drop that does nothing finish doing it. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 50))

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

  it('reads a row dragged by its link from the row (R1)', async () => {
    const { source } = dropGenerator({ path: () => ['a'] })
    const { target } = dropGenerator({ path: () => ['a', 'b'] })
    const row = document.createElement('tr')
    Object.assign(row.dataset, { kind: 'spot', id: '5', from: '4' })
    const link = document.createElement('a')
    row.appendChild(link)
    const onto = document.createElement('li')
    document.body.appendChild(row)
    document.body.appendChild(onto)
    source(row)
    target(onto)
    link.dispatchEvent(new DragEvent('dragstart', { bubbles: true }))
    onto.dispatchEvent(new DragEvent('drop', {
      bubbles: true, cancelable: true, dataTransfer: new DataTransfer(),
    }))
    await vi.waitFor(() => expect(moveSpot).toHaveBeenCalledWith({ what: 5, from: 4, to: 3 }))
  })
})

describe('dropGenerator moves Contents (012 US1)', () => {
  it('moves a Content dropped on a target, & refreshes both listings', async () => {
    dragContent()
    await vi.waitFor(() => expect(moveContent).toHaveBeenCalledWith({ what: 7, from: 4, to: 3 }))
    await vi.waitFor(() => expect(listing.mock.calls.map(([{ path }]) => path)).toEqual(
      expect.arrayContaining([['a'], ['a', 'b']])
    ))
    expect(moveSpot).not.toHaveBeenCalled()
  })

  it('moves nothing dropped on a target that takes only files', async () => {
    dragContent({ moves: false })
    await settled()
    expect(spotId).not.toHaveBeenCalled()
    expect(moveContent).not.toHaveBeenCalled()
  })

  it.each([
    ['Content', dragContent],
    ['Spot', dragSpot],
  ])('does nothing with a %s dropped on the Spot it came from (FR-006)', async (_kind, dragged) => {
    const onerror = vi.fn()
    spotId.mockImplementation(async () => 4)
    dragged({ onerror })
    await vi.waitFor(() => expect(spotId).toHaveBeenCalled())
    await settled()
    expect(moveContent).not.toHaveBeenCalled()
    expect(moveSpot).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
    expect(onerror).not.toHaveBeenCalled()
  })
})

describe('dropGenerator reports what it can’t drop (012 US3, FR-009)', () => {
  const UNKNOWN = 'This can’t be dropped here.'
  /** Drops onto a target at `/a/b` once the last drag has ended. */
  const dropUnknown = (onerror?: (msg: string) => void) => {
    const { source } = dropGenerator({ path: () => ['a'] })
    const ended = document.createElement('img')
    source(ended)
    ended.dispatchEvent(new DragEvent('dragend'))
    const { target } = dropGenerator({ path: () => ['a', 'b'], ...(onerror ? { onerror } : {}) })
    const onto = document.createElement('li')
    document.body.appendChild(onto)
    target(onto)
    onto.dispatchEvent(new DragEvent('drop', {
      bubbles: true, cancelable: true, dataTransfer: new DataTransfer(),
    }))
  }
  const untouched = () => {
    expect(spotId).not.toHaveBeenCalled()
    expect(moveSpot).not.toHaveBeenCalled()
    expect(moveContent).not.toHaveBeenCalled()
  }

  it('says so for a drop with no drag source', async () => {
    const onerror = vi.fn()
    dropUnknown(onerror)
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith(UNKNOWN))
    untouched()
  })

  it.each([
    ['an unknown kind', { kind: 'link', id: '7', from: '4' }],
    ['an id that isn’t a number', { kind: 'content', id: 'seven', from: '4' }],
  ])('says so for %s', async (_case, data) => {
    const onerror = vi.fn()
    drag(data, { onerror })
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith(UNKNOWN))
    untouched()
  })

  it('gives the server’s reason for a move it refuses, & refreshes nothing', async () => {
    const onerror = vi.fn()
    moveContent.mockImplementation(async () => {
      throw error(403, 'Not yours.')
    })
    dragContent({ onerror })
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('Not yours.'))
    expect(refresh).not.toHaveBeenCalled()
  })

  it('gives a plain error’s message', async () => {
    const onerror = vi.fn()
    moveContent.mockImplementation(async () => {
      throw new Error('boom')
    })
    dragContent({ onerror })
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('boom'))
  })

  it('reports a file drop that fails', async () => {
    const onerror = vi.fn()
    addFiles.mockImplementation(async () => {
      throw new Error('IPFS is down.')
    })
    const { target } = dropGenerator({ path: () => ['a', 'b'], onerror })
    const onto = document.createElement('li')
    document.body.appendChild(onto)
    target(onto)
    const entry = {
      isDirectory: false,
      name: 'x.txt',
      file: (done: (file: File) => void) => done(new File(['x'], 'x.txt')),
    }
    const dropped = new DragEvent('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(dropped, 'dataTransfer', {
      value: { types: ['Files'], items: [{ kind: 'file', webkitGetAsEntry: () => entry }] },
    })
    onto.dispatchEvent(dropped)
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('IPFS is down.'))
  })

  it('rethrows without an `onerror`', async () => {
    const reasons: Array<unknown> = []
    const caught = (evt: PromiseRejectionEvent) => {
      evt.preventDefault()
      reasons.push(evt.reason)
    }
    window.addEventListener('unhandledrejection', caught)
    try {
      dropUnknown()
      await vi.waitFor(() => expect(reasons).toEqual([new Error(UNKNOWN)]))
    } finally {
      window.removeEventListener('unhandledrejection', caught)
    }
  })
})
