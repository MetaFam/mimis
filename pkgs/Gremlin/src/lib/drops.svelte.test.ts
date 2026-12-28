import { afterEach, describe, expect, it, vi } from 'vitest'
import { error } from '@sveltejs/kit'
import settings from '#lib/settings.svelte.js'

const { moveSpot, moveContent, spotId, listing, refresh, addFiles } = vi.hoisted(() => {
  const refresh = vi.fn()
  return {
    moveSpot: vi.fn(async () => {}),
    moveContent: vi.fn(async () => {}),
    spotId: vi.fn(async () => 3),
    listing: vi.fn<(where: { path: Array<string> }) => { refresh: () => void }>(() => ({ refresh })),
    refresh,
    addFiles: vi.fn<(added: Added) => Promise<void>>(async () => {}),
  }
})

interface Added {
  files: Array<File>
  path: Array<string>
  onto?: boolean
  alternative?: boolean
}

vi.mock('#lib/remotes/moveSpot.remote.js', () => ({ moveSpot }))
vi.mock('#lib/remotes/moveContent.remote.js', () => ({ moveContent }))
vi.mock('#lib/remotes/spotId.remote.js', () => ({ spotId }))
vi.mock('#lib/remotes/listing.remote.js', () => ({ listing }))
vi.mock('#lib/ipfs.js', () => ({ addFiles }))

const { dropGenerator } = await import('#lib/drops.js')
const { default: uploads, dismiss, stop } = await import('#lib/uploads.svelte.js')

afterEach(() => {
  for(const drop of uploads.drops) drop.settle()
  dismiss()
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

/** A promise & the functions that settle it. */
const deferred = () => {
  let resolve: (value?: unknown) => void = () => {}
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

/** A dropped file, as `webkitGetAsEntry()` gives it, unreadable if it `fails`. */
const fileEntry = (
  (name: string, { contents = 'x', fails }: { contents?: string, fails?: string } = {}) => ({
    isFile: true,
    isDirectory: false,
    name,
    file: (done: (file: File) => void, fail: (err: unknown) => void) => (
      fails ? fail(new DOMException(fails, 'NotReadableError')) : done(new File([contents], name))
    ),
  })
)
/** A dropped folder of `children`, unreadable if it `fails`. */
const dirEntry = (
  (
    name: string,
    children: Array<object>,
    { fails, held, reads }: { fails?: string, held?: Promise<unknown>, reads?: () => void } = {},
  ) => ({
    isFile: false,
    isDirectory: true,
    name,
    createReader: () => {
      let read = false
      return {
        readEntries: async (done: (entries: Array<object>) => void, fail: (err: unknown) => void) => {
          reads?.()
          await held
          if(fails) return fail(new DOMException(fails, 'NotReadableError'))
          done(read ? [] : children)
          read = true
        },
      }
    },
  })
)
/** Each `addFiles` call’s release, as it’s made. */
const holdEach = () => {
  const releases: Array<() => void> = []
  addFiles.mockImplementation(() => new Promise<void>((resolve) => releases.push(resolve)))
  return releases
}
/** Drops `entries` from the file system on `target`. */
const dropEntries = (target: Element, ...entries: Array<object>) => {
  const dropped = new DragEvent('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(dropped, 'dataTransfer', {
    value: {
      types: ['Files'],
      items: entries.map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry })),
    },
  })
  target.dispatchEvent(dropped)
}
/** A drop target at `/a/b`. */
const filesOnto = (options: Options = {}) => {
  const { target } = dropGenerator({ path: () => ['a', 'b'], ...options })
  const onto = document.createElement('li')
  document.body.appendChild(onto)
  target(onto)
  return onto
}
/** Where each `addFiles` call put its files. */
const placed = () => (
  addFiles.mock.calls.map(([{ files, path, onto, alternative }]) => ({
    names: files.map(({ name }) => name), path, onto, alternative,
  }))
)
/** The paths & outcomes of the items of the only drop. */
const outcomes = () => {
  expect(uploads.drops).toHaveLength(1)
  return uploads.drops[0].items.map(({ path, outcome }) => [path, outcome])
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

  it('reports a file that fails on its item, not to `onerror` (014 US2)', async () => {
    const onerror = vi.fn()
    addFiles.mockImplementation(async () => {
      throw new Error('IPFS is down.')
    })
    dropEntries(filesOnto({ onerror }), fileEntry('x.txt'))
    await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
    expect(outcomes()).toEqual([['x.txt', 'failed']])
    expect(uploads.drops[0].items[0].reason).toBe('IPFS is down.')
    expect(onerror).not.toHaveBeenCalled()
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

describe('dropGenerator reports file drops (014 US1)', () => {
  it('begins a drop before uploading, gathers it all, then adds each file (FR-001, R3)', async () => {
    const held = deferred()
    const seen: Array<{ items: number, reading: boolean }> = []
    addFiles.mockImplementation(async () => {
      const [drop] = uploads.drops
      seen.push({ items: drop.items.length, reading: drop.reading })
      await held.promise
    })
    dropEntries(filesOnto(), fileEntry('a.txt'), fileEntry('b.txt'))
    await vi.waitFor(() => expect(addFiles).toHaveBeenCalledOnce())
    const [drop] = uploads.drops
    expect(drop.destination).toEqual(['a', 'b'])
    expect(drop.state).toBe('uploading')
    expect(outcomes()).toEqual([['a.txt', 'uploading'], ['b.txt', 'waiting']])
    held.resolve()
    await vi.waitFor(() => expect(drop.state).toBe('finished'))
    expect(outcomes()).toEqual([['a.txt', 'added'], ['b.txt', 'added']])
    expect(seen).toEqual([{ items: 2, reading: false }, { items: 2, reading: false }])
  })

  it('names nested files by their path within the drop, adding each in its own folder', async () => {
    dropEntries(
      filesOnto(),
      dirEntry('trip', [dirEntry('day 1', [fileEntry('🏖 beach.jpg')]), fileEntry('map.png')]),
    )
    await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
    expect(outcomes()).toEqual([
      ['trip/day 1/🏖 beach.jpg', 'added'],
      ['trip/map.png', 'added'],
    ])
    expect(placed()).toEqual([
      { names: ['🏖 beach.jpg'], path: ['a', 'b', 'trip', 'day 1'], onto: false, alternative: false },
      { names: ['map.png'], path: ['a', 'b', 'trip'], onto: false, alternative: false },
    ])
  })

  it('places top-level files as the target places them', async () => {
    dropEntries(filesOnto({ placement: () => 'alternative' }), fileEntry('hat.svg'))
    await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
    expect(placed()).toEqual([
      { names: ['hat.svg'], path: ['a', 'b'], onto: true, alternative: true },
    ])
  })

  it('finishes a drop of an empty folder with nothing in it', async () => {
    dropEntries(filesOnto(), dirEntry('none', []))
    await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
    expect(outcomes()).toEqual([])
    expect(uploads.drops[0].reading).toBe(false)
    expect(addFiles).not.toHaveBeenCalled()
  })

  it('refreshes the destination once per dropped folder, & once at the end (R7)', async () => {
    dropEntries(
      filesOnto(),
      dirEntry('x', [fileEntry('1.txt'), fileEntry('2.txt')]),
      dirEntry('y', [fileEntry('3.txt'), fileEntry('4.txt')]),
    )
    await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
    await settled()
    const here = listing.mock.calls.filter(([{ path }]) => path.join('/') === 'a/b')
    expect(here).toHaveLength(3)
  })

  it('refreshes the destination once for files dropped straight in', async () => {
    dropEntries(filesOnto(), fileEntry('1.txt'), fileEntry('2.txt'))
    await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
    await settled()
    const here = listing.mock.calls.filter(([{ path }]) => path.join('/') === 'a/b')
    expect(here).toHaveLength(1)
  })

  it.each([
    ['Spot', dragSpot, moveSpot],
    ['Content', dragContent, moveContent],
  ])('reports no upload for a %s moved (FR-015)', async (_kind, dragged, move) => {
    dragged()
    await vi.waitFor(() => expect(move).toHaveBeenCalled())
    await settled()
    expect(uploads.drops).toEqual([])
  })

  it('joins a drop made while another is uploading (FR-014)', async () => {
    const held = deferred()
    addFiles.mockImplementation(() => held.promise as Promise<void>)
    dropEntries(filesOnto(), fileEntry('a.txt'))
    await vi.waitFor(() => expect(addFiles).toHaveBeenCalledOnce())
    const { target } = dropGenerator({ path: () => ['c'] })
    const other = document.createElement('li')
    document.body.appendChild(other)
    target(other)
    dropEntries(other, fileEntry('b.txt'))
    await vi.waitFor(() => expect(uploads.drops).toHaveLength(2))
    expect(uploads.drops.map(({ destination }) => destination)).toEqual([['a', 'b'], ['c']])
    held.resolve()
    await vi.waitFor(() => (
      expect(uploads.drops.map(({ state }) => state)).toEqual(['finished', 'finished'])
    ))
  })
})

describe('dropGenerator keeps going past failures (014 US2)', () => {
  /** Drops `entries` on `/a/b` & waits for the drop to finish. */
  const dropped = async (...entries: Array<object>) => {
    const onerror = vi.fn()
    dropEntries(filesOnto({ onerror }), ...entries)
    await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
    expect(onerror).not.toHaveBeenCalled()
    return uploads.drops[0].items.map(({ path, outcome, reason }) => (
      reason == null ? [path, outcome] : [path, outcome, reason]
    ))
  }

  it('adds the rest around a file that can’t be read (FR-007)', async () => {
    const items = await dropped(
      fileEntry('a.txt'),
      fileEntry('b.txt'),
      fileEntry('c.txt', { fails: 'Can’t read c.txt' }),
      fileEntry('d.txt'),
      fileEntry('e.txt'),
    )
    expect(items).toEqual([
      ['a.txt', 'added'],
      ['b.txt', 'added'],
      ['c.txt', 'failed', 'Can’t read c.txt'],
      ['d.txt', 'added'],
      ['e.txt', 'added'],
    ])
    expect(addFiles).toHaveBeenCalledTimes(4)
  })

  it('gives the server’s reason for a file it refuses, & adds the rest', async () => {
    addFiles.mockImplementation(async ({ files: [{ name }] }) => {
      if(name === 'b.txt') error(500, 'Graph down.')
    })
    const items = await dropped(fileEntry('a.txt'), fileEntry('b.txt'), fileEntry('c.txt'))
    expect(items).toEqual([
      ['a.txt', 'added'],
      ['b.txt', 'failed', 'Graph down.'],
      ['c.txt', 'added'],
    ])
  })

  it('names the IPFS daemon it can’t reach (FR-006)', async () => {
    addFiles.mockImplementation(async () => {
      throw new TypeError('Failed to fetch')
    })
    const items = await dropped(fileEntry('a.txt'))
    expect(items).toEqual([
      ['a.txt', 'failed', `Unable to connect to IPFS daemon @ ${settings.ipfsAPI}.`],
    ])
  })

  it('fails a folder that can’t be read, & adds what’s beside it (R3)', async () => {
    const items = await dropped(
      dirEntry('🔒 locked', [], { fails: 'Permission denied' }),
      fileEntry('ok.txt'),
    )
    expect(items).toEqual([
      ['🔒 locked', 'failed', 'Permission denied'],
      ['ok.txt', 'added'],
    ])
  })
})

describe('dropGenerator stops (014 US3)', () => {
  it('starts no file after Stop, & keeps those added (SC-005)', async () => {
    const releases = holdEach()
    dropEntries(filesOnto(), ...['a', 'b', 'c', 'd', 'e'].map((name) => fileEntry(`${name}.txt`)))
    await vi.waitFor(() => expect(releases).toHaveLength(1))
    releases[0]()
    await vi.waitFor(() => expect(releases).toHaveLength(2))
    stop()
    releases[1]()
    await vi.waitFor(() => expect(uploads.drops[0].state).toBe('stopped'))
    expect(outcomes()).toEqual([
      ['a.txt', 'added'],
      ['b.txt', 'added'],
      ['c.txt', 'waiting'],
      ['d.txt', 'waiting'],
      ['e.txt', 'waiting'],
    ])
    expect(addFiles).toHaveBeenCalledTimes(2)
  })

  it('reads no more folders after Stop, & uploads nothing', async () => {
    const held = deferred()
    const inner = vi.fn()
    dropEntries(
      filesOnto(),
      dirEntry('big', [fileEntry('a.txt'), dirEntry('inner', [fileEntry('z.txt')], { reads: inner })], { held: held.promise }),
    )
    await vi.waitFor(() => expect(uploads.drops).toHaveLength(1))
    stop()
    held.resolve()
    await vi.waitFor(() => expect(uploads.drops[0].state).toBe('stopped'))
    expect(inner).not.toHaveBeenCalled()
    expect(outcomes()).toEqual([['big/a.txt', 'waiting']])
    expect(addFiles).not.toHaveBeenCalled()
  })

  it('stops every drop uploading', async () => {
    const releases = holdEach()
    dropEntries(filesOnto(), fileEntry('a.txt'), fileEntry('b.txt'))
    const { target } = dropGenerator({ path: () => ['c'] })
    const other = document.createElement('li')
    document.body.appendChild(other)
    target(other)
    dropEntries(other, fileEntry('c.txt'), fileEntry('d.txt'))
    await vi.waitFor(() => expect(releases).toHaveLength(2))
    stop()
    for(const release of releases) release()
    await vi.waitFor(() => (
      expect(uploads.drops.map(({ state }) => state)).toEqual(['stopped', 'stopped'])
    ))
    expect(addFiles).toHaveBeenCalledTimes(2)
  })
})
