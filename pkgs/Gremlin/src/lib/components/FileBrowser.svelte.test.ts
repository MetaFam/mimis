import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import FileBrowser from './FileBrowser.svelte'
import type { Listing } from '#lib/remotes/listing.remote.js'
import settings from '#lib/settings.svelte.js'
import { ranking } from '#lib/remotes/ranking.remote.js'
import { addFiles } from '#lib/ipfs.js'
import { moveContent } from '#lib/remotes/moveContent.remote.js'
import type { View } from '#lib/views.js'
import { versions } from '#lib/remotes/versions.remote.js'
import { Refreshable } from '#lib/fixtures/refreshable.svelte.js'
import People from '#assets/users.svg?url'
import Folder from '#assets/folder.svg?url'
import Placeholder from '#assets/image.svg?url'
import Broken from '#assets/image.broken.svg?url'

type Listed = (where?: { path: Array<string> }) => Promise<Listing> & { refresh: () => void }

const { published, publishedVersions } = vi.hoisted(() => ({
  published: vi.fn<(where: { author: string, device?: string, path: Array<string> }) => Promise<unknown>>(),
  publishedVersions: vi.fn(() => Promise.resolve([])),
}))

const {
  listing, refresh, searchSpots, deleteSpot, renameSpot, drops,
} = vi.hoisted(() => {
  const refresh = vi.fn()
  return {
    refresh,
    drops: [] as Array<{
      path: () => Array<string>, placement?: () => unknown, named?: string | null, moves?: boolean,
    }>,
    listing: vi.fn<Listed>(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{
          name: 'listed',
          ids: [2],
          parents: [1],
          contents: [],
          container: true,
          childCount: 1,
        }],
      }),
      { refresh },
    )),
    searchSpots: vi.fn(() => new Promise(() => {})),
    deleteSpot: vi.fn(async () => true),
    renameSpot: vi.fn(async ({ path, to }: { path: Array<string>, to: string }) => (
      { path: [...path, to] }
    )),
  }
})

const { goto } = vi.hoisted(() => ({ goto: vi.fn() }))
// Every export stands in, since the real module, imported from its own
// mock, comes back around to the mock & never settles.
vi.mock('$app/navigation', () => ({
  goto,
  ...Object.fromEntries([
    'afterNavigate', 'beforeNavigate', 'disableScrollHandling', 'invalidate', 'invalidateAll', 'refreshAll',
    'onNavigate', 'preloadCode', 'preloadData', 'pushState', 'replaceState',
  ].map((name) => [name, vi.fn()])),
  snapshot: {},
}))
vi.mock('#lib/remotes/listing.remote.js', () => ({ listing }))
vi.mock('#lib/remotes/published.remote.js', () => ({ published, publishedVersions }))
vi.mock('#lib/remotes/searchSpots.remote.js', () => ({ searchSpots }))
vi.mock('#lib/remotes/deleteSpot.remote.js', () => ({ deleteSpot }))
vi.mock('#lib/remotes/renameSpot.remote.js', () => ({ renameSpot }))
vi.mock('#lib/remotes/notices.remote.js', () => ({
  notices: vi.fn(() => Object.assign(Promise.resolve([{
    mount: 'm1', uuid: 'u1', name: 'listed', from: ['a'], to: ['old'], ownerPath: ['old'], owner: '0xs',
  }]), { refresh: vi.fn() })),
}))
vi.mock('#lib/remotes/resolveMount.remote.js', () => ({
  removeMount: vi.fn(), followMount: vi.fn(), keepMount: vi.fn(),
}))
vi.mock('#lib/remotes/ranking.remote.js', () => ({
  ranking: vi.fn(() => Object.assign(Promise.resolve([]), { refresh: vi.fn() })),
  place: vi.fn(),
}))
vi.mock('#lib/ipfs.js', () => ({ addFiles: vi.fn() }))
vi.mock('#lib/remotes/spotId.remote.js', () => ({ spotId: vi.fn(async () => 3) }))
vi.mock('#lib/remotes/moveContent.remote.js', () => ({ moveContent: vi.fn() }))
vi.mock('#lib/remotes/versions.remote.js', () => ({
  versions: vi.fn(() => Promise.resolve([
    {
      cid: 'bafyc1', size: 1, createdAt: '2026-11-03T00:00:00.000Z',
      published: false, current: true, authors: ['0xaaa'],
    },
    {
      cid: 'bafyOld', size: 1, createdAt: '2026-11-01T00:00:00.000Z',
      published: true, current: false, authors: ['0xaaa'],
    },
  ])),
}))
// Records each drop target’s options, so their placements can be asked.
vi.mock('#lib/drops.js', async (original) => {
  const lib = await original<typeof import('#lib/drops.js')>()
  return {
    ...lib,
    dropGenerator: (options: Parameters<typeof lib.dropGenerator>[0]) => {
      drops.push(options)
      return lib.dropGenerator(options)
    },
  }
})

afterEach(() => {
  // Unmounted first, so resetting the settings re-renders nothing.
  cleanup()
  document.body.innerHTML = ''
  drops.length = 0
  settings.detailsView = 'icons'
  localStorage.removeItem('mimis-setting-details-view')
  vi.restoreAllMocks()
  refresh.mockClear()
  deleteSpot.mockClear()
  renameSpot.mockClear()
})

const showing = async (query: string) => {
  await render(FileBrowser, { props: { path: ['a'], query } })
  await vi.waitFor(() => (
    expect(
      document.querySelector('#search-results')
      ?? document.querySelector('nav.details li')
    ).not.toBeNull()
  ))
  return {
    results: document.querySelector('#search-results') != null,
    listing: document.body.textContent?.includes('listed') ?? false,
  }
}

describe('FileBrowser', () => {
  it.each(['', '   ', '//'])(
    'shows the normal listing for the query %j',
    async (query) => {
      expect(await showing(query)).toEqual({ results: false, listing: true })
    },
  )

  it('shows search results in place of the listing', async () => {
    expect(await showing('emm')).toEqual({ results: true, listing: false })
  })
})

describe('tiles (FR-015)', () => {
  const content = (cid: string, type: string) => (
    { id: cid, uuid: cid, cid, type, size: 1, spot: 2, versions: 1 }
  )
  const tileWith = async (contents: Array<ReturnType<typeof content>>) => {
    listing.mockImplementationOnce(() => Object.assign(
      Promise.resolve({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'hat', ids: [2], parents: [1], contents, container: false, childCount: 0 }],
      }),
      { refresh },
    ))
    await render(FileBrowser, { props: { path: ['a'] } })
    return vi.waitFor(() => {
      const tile = document.querySelector('nav.details li')
      expect(tile).not.toBeNull()
      return tile!
    })
  }

  it('shows the best Content & how many there are', async () => {
    const tile = await tileWith([content('bafyBest', 'image/png'), content('bafyNext', 'image/png')])
    expect(tile.querySelector('img')!.dataset.src).toContain('bafyBest')
    expect(tile.querySelector('.choices')!.textContent).toBe('2')
  })

  it.each(['icons', 'table'])('shows a picture’s placeholder until it loads, lazily, in the %s layout (022 FR-001)', async (layout) => {
    settings.detailsView = layout as 'icons' | 'table'
    // Its picture never arrives.
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockImplementation(() => new Promise(() => {}))
    listing.mockImplementationOnce(() => Object.assign(
      Promise.resolve({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'hat', ids: [2], parents: [1], contents: [content('bafyLate', 'image/png')], container: false, childCount: 0 }],
      }),
      { refresh },
    ))
    await render(FileBrowser, { props: { path: ['a'] } })
    const img = await vi.waitFor(() => {
      const found = document.querySelector<HTMLImageElement>('nav.details li img, nav.details tbody tr img')
      expect(found).not.toBeNull()
      return found!
    })
    expect(img.getAttribute('src')).toBe(Placeholder)
    expect(img.dataset.image).toBe('loading')
    expect(img.dataset.src).toContain('bafyLate')
    expect(img.getAttribute('loading')).toBe('lazy')
  })

  it('shows no count for a single Content', async () => {
    const tile = await tileWith([content('bafyOnly', 'image/png')])
    expect(tile.querySelector('.choices')).toBeNull()
  })

  it('shows a file’s failed picture as broken, with no fallback (019 R4, 022 FR-003)', async () => {
    const { ipfsURLPattern } = settings
    settings.ipfsURLPattern = 'http://127.0.0.9/ipfs/{cid}{path}'
    try {
      const tile = await tileWith([content('bafyBroken', 'image/png')])
      const img = tile.querySelector('img')!
      await vi.waitFor(() => expect(img.dataset.image).toBe('broken'))
      expect(img.getAttribute('src')).toBe(Broken)
      expect(img.dataset.src).toContain('bafyBroken')
    } finally {
      settings.ipfsURLPattern = ipfsURLPattern
    }
  })

  it('displays a Spot’s best Content only (FR-015)', async () => {
    listing.mockImplementationOnce(() => Object.assign(
      Promise.resolve({
        layers: [1], own: 1,
        contents: [content('bafyFirst', 'image/png'), content('bafySecond', 'image/png')],
        children: [],
      }),
      { refresh },
    ))
    await render(FileBrowser, { props: { path: ['a'] } })
    const shown = await vi.waitFor(() => {
      const found = [...document.querySelectorAll<HTMLImageElement>('#media img')]
      expect(found).toHaveLength(1)
      return found
    })
    expect(shown[0].dataset.src).toContain('bafyFirst')
    expect(document.querySelector('.alternatives')).toBeNull()
  })

  it('shows the best Content’s icon when it can’t be shown, & ignores the rest', async () => {
    const tile = await tileWith([content('bafyText', 'text/html'), content('bafyPic', 'image/png')])
    const img = tile.querySelector('img')!
    expect(img.getAttribute('alt')).toBe('🌏')
    expect(img.getAttribute('src')).not.toContain('bafy')
    expect(img.dataset.image).toBeUndefined()
  })

  it('shows a folder’s icon on a Spot with no Contents, as the table does', async () => {
    const tile = await tileWith([])
    expect(tile.querySelector('img')!.getAttribute('alt')).toBe('📁')
    expect(tile.querySelector('aside')).toBeNull()
  })
})

describe('while its picture loads (022 US3)', () => {
  const loadingTile = async (layout: 'icons' | 'table') => {
    settings.detailsView = layout
    // Its picture never arrives.
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockImplementation(() => new Promise(() => {}))
    listing.mockImplementationOnce(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{
          name: 'hat', ids: [2], parents: [1], container: false, childCount: 0,
          contents: [{ id: 5, uuid: 'hat', cid: 'bafyHat', type: 'image/png', size: 1, spot: 2, versions: 1 }],
        }],
      }),
      { refresh },
    ))
    await render(FileBrowser, { props: { path: ['a'], me: '0xme' } })
    const entry = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('nav.details li, nav.details tbody tr')
      expect(found?.querySelector('img')?.dataset.image).toBe('loading')
      return found!
    })
    return { entry, img: entry.querySelector('img')! }
  }

  it.each(['icons', 'table'] as const)('keeps its name as its alternative text in the %s layout (FR-006)', async (layout) => {
    const { img } = await loadingTile(layout)
    expect(img.alt).toBe('hat')
  })

  it('drags as the Spot it is (FR-006)', async () => {
    const { img } = await loadingTile('icons')
    expect(img.getAttribute('draggable')).toBe('true')
    const { kind, id, from } = img.dataset
    expect({ kind, id, from }).toEqual({ kind: 'spot', id: '2', from: '1' })
  })

  it('opens its menu (FR-006)', async () => {
    const { entry } = await loadingTile('icons')
    entry.dispatchEvent(new MouseEvent('contextmenu', {
      ctrlKey: true, bubbles: true, cancelable: true, clientX: 5, clientY: 5,
    }))
    const menu = document.querySelector<HTMLElement>('menu.context')!
    await vi.waitFor(() => expect(menu.matches(':popover-open')).toBe(true))
    expect([...menu.querySelectorAll('button')].some((button) => button.textContent?.includes('Rename “hat”'))).toBe(true)
  })

  it('opens on a click (FR-006)', async () => {
    const { entry } = await loadingTile('icons')
    entry.querySelector<HTMLAnchorElement>('a')!.click()
    await vi.waitFor(() => expect(listing).toHaveBeenCalledWith({ path: ['a', 'hat'] }))
  })
})

describe('the context menu', () => {
  const onerror = vi.fn()

  const menuOn = async (selector: string, { me = '0xme' as string | null } = {}) => {
    onerror.mockClear()
    await render(FileBrowser, { props: { path: ['a'], onerror, me } })
    const target = await vi.waitFor(() => {
      const found = document.querySelector(selector)
      expect(found).not.toBeNull()
      return found!
    })
    target.dispatchEvent(new MouseEvent('contextmenu', {
      ctrlKey: true, bubbles: true, cancelable: true, clientX: 5, clientY: 5,
    }))
    const menu = document.querySelector<HTMLElement>('menu.context')!
    await vi.waitFor(() => expect(menu.matches(':popover-open')).toBe(true))
    return {
      menu,
      items: () => [...menu.querySelectorAll('button')].map((button) => (
        button.textContent?.trim()
      )),
      button: (text: string) => (
        [...menu.querySelectorAll('button')]
        .find((button) => button.textContent?.includes(text))!
      ),
    }
  }

  it('offers to delete a tile', async () => {
    const { items } = await menuOn('nav.details li')
    await vi.waitFor(() => (
      expect(items()).toEqual([
        'Edit /a/listed in VS Code', 'Rename “listed”…', 'Delete “listed”',
      ])
    ))
  })

  it('renames a tile through the dialog, & refreshes the listing (FR-001)', async () => {
    const { button } = await menuOn('nav.details li')
    button('Rename').click()
    const dialog = await vi.waitFor(() => {
      const found = document.querySelector<HTMLDialogElement>('dialog')
      expect(found?.open).toBe(true)
      return found!
    })
    const input = dialog.querySelector('input')!
    expect(input.value).toBe('listed')
    input.value = 'renamed'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    ;[...dialog.querySelectorAll('button')].find(({ textContent }) => textContent === 'Rename')!.click()
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(renameSpot).toHaveBeenCalledWith({ path: ['a'], from: 'listed', to: 'renamed' })
    await vi.waitFor(() => expect(document.querySelector('dialog')).toBeNull())
  })

  it('marks a moved tile, & offers to resolve its move (FR-022)', async () => {
    listing.mockImplementationOnce(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{
          name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1, moved: 'm1',
        }],
      }),
      { refresh },
    ))
    const { items, button } = await menuOn('nav.details li')
    const tile = document.querySelector('nav.details li')!
    expect(tile.classList.contains('moved')).toBe(true)
    expect(tile.querySelector<HTMLElement>('.moved-badge')!.title).toBe('Moved by its owner')
    await vi.waitFor(() => expect(items()).toContain('Resolve move…'))
    button('Resolve move').click()
    const dialog = await vi.waitFor(() => {
      const found = document.querySelector<HTMLDialogElement>('dialog')
      expect(found?.open).toBe(true)
      expect(found!.textContent).toContain('0xs moved “listed”')
      return found!
    })
    expect(dialog.querySelectorAll('li.notice')).toHaveLength(1)
  })

  it('offers no move to resolve on a tile that hasn’t moved', async () => {
    const { items } = await menuOn('nav.details li')
    await vi.waitFor(() => expect(items()).toContain('Delete “listed”'))
    expect(items()).not.toContain('Resolve move…')
    expect(document.querySelector('nav.details li.moved')).toBeNull()
  })

  it('offers no rename when signed out (FR-009)', async () => {
    const { items } = await menuOn('nav.details li', { me: null })
    await vi.waitFor(() => expect(items()).toContain('Delete “listed”'))
    expect(items().some((item) => item?.startsWith('Rename'))).toBe(false)
  })

  it('offers no delete on the folder’s background', async () => {
    const { items } = await menuOn('nav.details')
    expect(items()).toEqual(['Edit /a in VS Code'])
  })

  it('deletes the tile’s link once confirmed, & refreshes the listing', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const { menu, button } = await menuOn('nav.details li')
    await vi.waitFor(() => expect(button('Delete')).toBeDefined())
    button('Delete').click()
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(confirm).toHaveBeenCalledWith('Delete “listed” from /a?')
    expect(deleteSpot).toHaveBeenCalledWith({ what: 2, from: 1, name: 'listed' })
    expect(menu.matches(':popover-open')).toBe(false)
    expect(onerror).not.toHaveBeenCalled()
  })

  it('deletes nothing when the confirmation is declined', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { button } = await menuOn('nav.details li')
    await vi.waitFor(() => expect(button('Delete')).toBeDefined())
    button('Delete').click()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(deleteSpot).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()
  })

  it('reports a failed delete', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    deleteSpot.mockRejectedValueOnce(new Error('Nope.'))
    const { button } = await menuOn('nav.details li')
    await vi.waitFor(() => expect(button('Delete')).toBeDefined())
    button('Delete').click()
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('Nope.'))
    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('where the menu opens (013)', () => {
  let original: [number, number] | null = null
  const sized = async (width: number, height: number) => {
    original ??= [window.innerWidth, window.innerHeight]
    await page.viewport(width, height)
  }
  afterEach(async () => {
    if(original) await page.viewport(...original)
    original = null
  })

  const shown = async (selector: string) => vi.waitFor(() => {
    const found = document.querySelector(selector)
    expect(found).not.toBeNull()
    return found!
  })
  /** Opens the menu at the point, measuring it in the same task (SC-003). */
  const openAt = async (x: number, y: number, selector = 'nav.details li') => {
    const target = await shown(selector)
    target.dispatchEvent(new MouseEvent('contextmenu', {
      ctrlKey: true, bubbles: true, cancelable: true, clientX: x, clientY: y,
    }))
    const menu = document.querySelector<HTMLElement>('menu.context')!
    expect(menu.matches(':popover-open')).toBe(true)
    return menu.getBoundingClientRect()
  }
  const near = (actual: number, expected: number) => (
    expect(Math.abs(actual - expected)).toBeLessThanOrEqual(2)
  )
  const showing = () => render(FileBrowser, { props: { path: ['a'], me: '0xme' } })

  describe('as before, with room (FR-001, SC-004)', () => {
    it('opens below & to the right of the point, already in place', async () => {
      await sized(1200, 800)
      await showing()
      const { left, top } = await openAt(100, 100)
      near(left, 100)
      near(top, 100)
    })

    it('anchors each file browser’s menu to its own point (R4)', async () => {
      await showing()
      await showing()
      await vi.waitFor(() => expect(document.querySelectorAll('menu.context')).toHaveLength(2))
      const names = [...document.querySelectorAll<HTMLElement>('menu.context')].map((menu) => {
        const anchor = menu.parentElement!.querySelector<HTMLElement>('.menu-at')!
        const name = anchor.style.getPropertyValue('anchor-name')
        expect(name).toMatch(/^--menu-at-/)
        expect(menu.style.getPropertyValue('position-anchor')).toBe(name)
        return name
      })
      expect(new Set(names).size).toBe(2)
    })

    it('places the menu itself where anchors aren’t supported (FR-008)', async () => {
      vi.spyOn(CSS, 'supports').mockReturnValue(false)
      await showing()
      await openAt(100, 120)
      const menu = document.querySelector<HTMLElement>('menu.context')!
      expect([menu.style.left, menu.style.top]).toEqual(['100px', '120px'])
      expect(document.querySelector<HTMLElement>('.menu-at')!.style.left).toBe('')
    })
  })

  const inside = ({ left, top, right, bottom }: DOMRect) => {
    expect(left).toBeGreaterThanOrEqual(0)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(right).toBeLessThanOrEqual(window.innerWidth)
    expect(bottom).toBeLessThanOrEqual(window.innerHeight)
  }

  describe('near the bottom edge (US2, FR-003, FR-004)', () => {
    it('opens above the point', async () => {
      await sized(1200, 800)
      await showing()
      const box = await openAt(100, 790)
      near(box.bottom, 790)
      near(box.left, 100)
      inside(box)
    })

    it('opens above & to the left near the bottom-right corner', async () => {
      await sized(1200, 800)
      await showing()
      const box = await openAt(1190, 790)
      near(box.bottom, 790)
      near(box.right, 1190)
      inside(box)
    })
  })

  describe('with room on neither side (FR-005)', () => {
    /** The menu’s size where it has all the room it wants. */
    const natural = async () => {
      await sized(1200, 800)
      await showing()
      const { width, height } = await openAt(100, 100)
      cleanup()
      return { width, height }
    }

    it('keeps it inside a window too narrow for either side', async () => {
      const { width } = await natural()
      await sized(Math.ceil(width) + 40, 800)
      await showing()
      const box = await openAt(Math.round((width + 40) / 2), 100)
      inside(box)
      near(box.top, 100)
    })

    it('keeps it inside a window too short for either side', async () => {
      const { height } = await natural()
      await sized(1200, Math.ceil(height) + 20)
      await showing()
      const box = await openAt(100, Math.round((height + 20) / 2))
      inside(box)
      near(box.top, 0)
      near(box.left, 100)
    })
  })

  describe('from every opener (FR-007)', () => {
    afterEach(() => {
      vi.mocked(ranking).mockImplementation((() => (
        Object.assign(Promise.resolve([]), { refresh: vi.fn() })
      )) as never)
      listing.mockReset()
      listing.mockImplementation(() => Object.assign(
        Promise.resolve<Listing>({
          layers: [1],
          own: 1,
          contents: [],
          children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
        }),
        { refresh },
      ))
    })

    it('opens the listing’s own menu to the left near the right edge', async () => {
      await sized(1200, 800)
      await showing()
      await shown('nav.details li')
      near((await openAt(1190, 100, 'nav.details')).right, 1190)
    })

    it('opens a Content’s menu in the Contents table to the left near the right edge', async () => {
      await sized(1200, 800)
      const hat = { id: 'c1', uuid: 'c1', cid: 'bafyHat', type: 'image/png', size: 1, spot: 1, versions: 1 }
      listing.mockImplementation(() => Object.assign(
        Promise.resolve<Listing>({ layers: [1], own: 1, contents: [hat], children: [] }),
        { refresh },
      ))
      vi.mocked(ranking).mockImplementation((() => Object.assign(
        Promise.resolve([{ ...hat, own: true }]),
        { refresh: vi.fn() },
      )) as never)
      await render(FileBrowser, { props: { path: ['a', 'hat'], me: '0xme', view: { screen: 'contents' } } })
      near((await openAt(1190, 100, '[data-screen="C"] table.choices tbody tr')).right, 1190)
    })
  })

  describe('near the right edge (US1, FR-002)', () => {
    it('opens to the left of the point', async () => {
      await sized(1200, 800)
      await showing()
      const { left, right, top } = await openAt(1190, 100)
      near(right, 1190)
      near(top, 100)
      expect(left).toBeGreaterThanOrEqual(0)
    })

    it('opens to the left on a long press too (FR-007)', async () => {
      await sized(1200, 800)
      await showing()
      const tile = await shown('nav.details li')
      tile.dispatchEvent(new PointerEvent('pointerdown', {
        pointerType: 'touch', bubbles: true, clientX: 1190, clientY: 100,
      }))
      const menu = document.querySelector<HTMLElement>('menu.context')!
      await vi.waitFor(() => expect(menu.matches(':popover-open')).toBe(true), { timeout: 2000 })
      const { right, top } = menu.getBoundingClientRect()
      near(right, 1190)
      near(top, 100)
    })

    it('chooses afresh each time it opens', async () => {
      await sized(1200, 800)
      await showing()
      near((await openAt(1190, 100)).right, 1190)
      document.querySelector<HTMLElement>('menu.context')!.hidePopover()
      const { left, top } = await openAt(100, 100)
      near(left, 100)
      near(top, 100)
    })
  })
})

describe('the table view (FR-016)', () => {
  const content = (cid: string, type: string, size = 1) => (
    { id: cid, uuid: cid, cid, type, size, spot: 2, versions: 1 }
  )
  const listed = (listed: Listing) => listing.mockImplementation(() => (
    Object.assign(Promise.resolve(listed), { refresh })
  ))
  const toTable = async () => {
    await vi.waitFor(() => expect(document.querySelector('.views')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.views button[title="Table"]')!.click()
    return vi.waitFor(() => {
      const table = document.querySelector('nav.details > .table')
      expect(table).not.toBeNull()
      return table!
    })
  }

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
  })

  it('switches between icons & a table, & remembers the choice', async () => {
    await render(FileBrowser, { props: { path: ['a'] } })
    await toTable()
    expect(document.querySelector('nav.details > ul')).toBeNull()
    expect(document.querySelector('.views button[title="Table"]')!.getAttribute('aria-pressed'))
    .toBe('true')
    expect(localStorage.getItem('mimis-setting-details-view')).toBe('table')
    document.querySelector<HTMLButtonElement>('.views button[title="Icons"]')!.click()
    await vi.waitFor(() => expect(document.querySelector('nav.details > ul')).not.toBeNull())
    expect(localStorage.getItem('mimis-setting-details-view')).toBe('icons')
  })

  it('lists each entry as a row of its name, type, choices, & size', async () => {
    listed({
      layers: [1], own: 1,
      contents: [],
      children: [
        { name: 'docs', ids: [2], parents: [1], contents: [], container: true, childCount: 12 },
        {
          name: 'hat', ids: [3], parents: [1], container: false, childCount: 0,
          contents: [content('bafyHat', 'image/svg+xml', 1536), content('bafyAlt', 'image/png')],
        },
      ],
    })
    await render(FileBrowser, { props: { path: ['a'] } })
    const table = await toTable()
    const rows = [...table.querySelectorAll('table.entries tbody tr')]
    expect(rows.map((row) => [...row.querySelectorAll('td')].slice(1).map(({ textContent }) => textContent)))
    .toEqual([['docs', 'folder', '0', '12', ''], ['hat', 'image/svg+xml', '2', '0', '1.5 KiB']])
    expect(rows[1].querySelector('img')!.dataset.src).toContain('bafyHat')
    expect(rows.map((row) => row.getAttribute('data-kind'))).toEqual(['spot', 'spot'])
  })

  describe('the Children column (US1, FR-001, FR-005, FR-006)', () => {
    const children = [
      { name: 'docs', ids: [2], parents: [1], contents: [], container: true, childCount: 1_000 },
      { name: 'hat', ids: [3], parents: [1], contents: [content('bafyHat', 'image/png')], container: false, childCount: 0 },
    ]
    const headers = (within: Element) => (
      [...within.querySelectorAll('th')].map(({ textContent }) => textContent!.trim())
    )

    it('heads a column of how many each Spot contains, after its choices', async () => {
      listed({ layers: [1], own: 1, contents: [], children })
      await render(FileBrowser, { props: { path: ['a'] } })
      const table = await toTable()
      expect(headers(table)).toEqual(['Icon', 'Name', 'Type', 'Choices', 'Children', 'Size'])
      const cells = [...table.querySelectorAll('tbody tr')].map((row) => row.querySelectorAll('td')[4])
      expect(cells.map(({ textContent }) => textContent)).toEqual(['1000', '0'])
      expect(cells.every((cell) => cell.classList.contains('count'))).toBe(true)
    })

    it('adds nothing to the icons layout', async () => {
      settings.detailsView = 'icons'
      listed({ layers: [1], own: 1, contents: [], children })
      await render(FileBrowser, { props: { path: ['a'] } })
      await vi.waitFor(() => expect(document.querySelectorAll('[data-screen="A"] > li')).toHaveLength(2))
      expect(document.querySelector('nav.details')!.textContent).not.toContain('Children')
      expect(document.querySelector('nav.details')!.textContent).not.toContain('1000')
    })

    it('adds nothing to a Spot’s Contents (screen C)', async () => {
      listed({ layers: [1], own: 1, contents: [content('bafyHat', 'image/png')], children: [] })
      await render(FileBrowser, { props: { path: ['a', 'hat'], view: { screen: 'contents' } } })
      const choices = await vi.waitFor(() => {
        const found = document.querySelector('[data-screen="C"] .alternatives')
        expect(found).not.toBeNull()
        return found!
      })
      expect(headers(choices)).not.toContain('Children')
    })
  })

  it('offers a row’s rename in its context menu (FR-001)', async () => {
    await render(FileBrowser, { props: { path: ['a'], me: '0xme' } })
    const table = await toTable()
    const row = await vi.waitFor(() => {
      const found = table.querySelector('table.entries tbody tr')
      expect(found).not.toBeNull()
      return found!
    })
    row.dispatchEvent(new MouseEvent('contextmenu', {
      ctrlKey: true, bubbles: true, cancelable: true, clientX: 5, clientY: 5,
    }))
    const menu = document.querySelector<HTMLElement>('menu.context')!
    await vi.waitFor(() => (
      expect([...menu.querySelectorAll('button')].map(({ textContent }) => textContent?.trim()))
      .toContain('Rename “listed”…')
    ))
  })

  it('heads a file’s page with its best Content, in the table layout too (US1)', async () => {
    listed({ layers: [1], own: 1, contents: [content('bafyHat', 'image/svg+xml')], children: [] })
    settings.detailsView = 'table'
    await render(FileBrowser, { props: { path: ['a', 'hat'] } })
    await vi.waitFor(() => expect(document.querySelector('[data-screen="B"]')).not.toBeNull())
    expect(document.querySelector<HTMLImageElement>('[data-screen="B"] img')!.dataset.src).toContain('bafyHat')
    expect(document.querySelector('.alternatives')).toBeNull()
    expect(document.querySelector('table.entries')).toBeNull()
  })
})

describe('where dropped files go (FR-007, FR-017)', () => {
  const content = { id: 'c', uuid: 'c', cid: 'bafyC', type: 'image/png', size: 1, spot: 2, versions: 1 }
  const both: Listing = {
    layers: [1], own: 1,
    contents: [content],
    children: [
      { name: 'hat', ids: [3], parents: [1], contents: [content], container: false, childCount: 0 },
      { name: 'docs', ids: [4], parents: [1], contents: [content], container: true, childCount: 1 },
    ],
  }
  /** The page’s drop target & each entry’s, in order, as each was made. */
  const targets = async (listed: Listing, { path = ['a'], layout = 'icons' } = {}) => {
    settings.detailsView = layout as 'icons' | 'table'
    listing.mockImplementation(() => Object.assign(Promise.resolve(listed), { refresh }))
    await render(FileBrowser, { props: { path } })
    await vi.waitFor(() => expect(drops.length).toBe(listed.children.length + 2))
    return Promise.all(drops.map(async ({ path, placement, named, moves }) => (
      { path: path().join('/'), placement: await placement?.(), named, moves }
    )))
  }

  it.each(['icons', 'table'])('places drops on each entry by name, in the %s layout', async (layout) => {
    expect(await targets(both, { layout })).toEqual([
      { path: 'a', placement: 'nest', named: undefined, moves: undefined },
      { path: 'a', placement: 'entry', named: 'a', moves: false },
      { path: 'a/hat', placement: 'entry', named: 'hat', moves: undefined },
      { path: 'a/docs', placement: 'entry', named: 'docs', moves: undefined },
    ])
  })

  it('names the root’s ⨷ nothing, so only ext.ext lands on the root', async () => {
    const [, own] = await targets(both, { path: [] })
    expect(own).toEqual({ path: '', placement: 'entry', named: null, moves: false })
  })

  it.each(['icons', 'table'])('places a file dropped on ⨷ by the folder shown now, not the last, in the %s layout', async (layout) => {
    settings.detailsView = layout as 'icons' | 'table'
    listing.mockImplementation(() => Object.assign(Promise.resolve(both), { refresh }))
    const { rerender } = await render(FileBrowser, { props: { path: ['art'] } })
    const own = () => vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('nav.details .own')
      expect(found).not.toBeNull()
      return found!
    })
    await own()
    await rerender({ path: ['media'] })
    await vi.waitFor(async () => expect((await own()).querySelector('a')!.getAttribute('href')).toMatch(/^\/media\//))
    vi.mocked(addFiles).mockClear()
    // A made-up drop has no entries to read, so it’s given one.
    const file = new File(['x'], 'media.png', { type: 'image/png' })
    const entry = { name: file.name, isFile: true, isDirectory: false, file: (found: (file: File) => void) => found(file) }
    const evt = new DragEvent('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(evt, 'dataTransfer', { value: {
      types: ['Files'], items: [{ kind: 'file', webkitGetAsEntry: () => entry }],
    } })
    ;(await own()).dispatchEvent(evt)
    await vi.waitFor(() => expect(addFiles).toHaveBeenCalledTimes(1))
    expect(addFiles).toHaveBeenCalledWith({ files: [file], path: ['media'], onto: true, alternative: true })
  })

  it.each(['icons', 'table'])('drags ⨷ in a folder reached from one whose ⨷ can’t be, in the %s layout', async (layout) => {
    settings.detailsView = layout as 'icons' | 'table'
    const [best, ...rest] = both.contents
    listing.mockImplementation((({ path }: { path: Array<string> }) => Object.assign(
      Promise.resolve({ ...both, contents: [{ ...best, id: 5, spot: path[0] === 'art' ? 9 : both.own! }, ...rest] }),
      { refresh },
    )) as never)
    const { rerender } = await render(FileBrowser, { props: { path: ['art'] } })
    await vi.waitFor(() => expect(document.querySelector('nav.details .own')).not.toBeNull())
    expect(document.querySelector('[data-kind="content"]')).toBeNull()
    await rerender({ path: ['media'] })
    const dragged = await vi.waitFor(() => {
      const found = document.querySelector('[data-kind="content"]')
      expect(found).not.toBeNull()
      return found!
    })
    dragged.dispatchEvent(new DragEvent('dragstart', { bubbles: true }))
    document.querySelector('nav.details [data-screen="A"] :is(li, tbody tr):not(.own)')!
    .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true }))
    await vi.waitFor(() => (
      expect(moveContent).toHaveBeenLastCalledWith({ what: 5, from: 1, to: 3 })
    ))
    dragged.dispatchEvent(new DragEvent('dragend', { bubbles: true }))
    vi.mocked(moveContent).mockClear()
  })

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
  })

  it('takes files dropped on a file’s page as alternatives', async () => {
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [1], own: 1, contents: [content], children: [] }),
      { refresh },
    ))
    await render(FileBrowser, { props: { path: ['a', 'hat'] } })
    await vi.waitFor(() => expect(document.querySelector('#media')).not.toBeNull())
    const [page] = drops
    expect(await page.placement?.()).toBe('alternative')
  })
})

describe('drops it can’t take (012 FR-009)', () => {
  const dropOn = (element: Element) => element.dispatchEvent(new DragEvent('drop', {
    bubbles: true, cancelable: true, dataTransfer: new DataTransfer(),
  }))

  it.each([
    ['a child’s row', () => document.querySelector('nav.details tbody tr')],
    ['the listing’s background', () => document.querySelector('nav.details')],
  ])('tells the page about one on %s', async (_where, onto) => {
    settings.detailsView = 'table'
    const onerror = vi.fn()
    await render(FileBrowser, { props: { path: ['a'], onerror } })
    const target = await vi.waitFor(() => {
      expect(document.querySelector('nav.details tbody tr')).not.toBeNull()
      return onto()!
    })
    dropOn(target)
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('This can’t be dropped here.'))
  })
})

describe('the own-Contents entry (US1)', () => {
  const picture = (uuid: string, { type = 'image/png', spot = 7 } = {}) => (
    { id: uuid, uuid, cid: `bafy${uuid}`, type, size: 2048, spot, versions: 1 }
  )
  const child = (name: string) => (
    { name, ids: [name], parents: [7], contents: [], container: true, childCount: 1 }
  )
  const show = async (
    listed: Partial<Listing>,
    { path = ['art'], layout = 'icons' as 'icons' | 'table' } = {},
  ) => {
    settings.detailsView = layout
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [7], own: 7, contents: [], children: [], ...listed }),
      { refresh },
    ))
    await render(FileBrowser, { props: { path } })
    return vi.waitFor(() => {
      const shown = document.querySelector('[data-screen]')
      expect(shown).not.toBeNull()
      return shown!
    })
  }
  const art = {
    contents: [picture('a1'), picture('a2')],
    children: [child('sketches'), child('prints')],
  }
  const entries = () => (
    [...document.querySelectorAll('[data-screen="A"] > li, [data-screen="A"] tbody tr')]
  )
  const names = () => (
    entries().map((entry) => entry.querySelector('.resource, td:not(.icon) > a')!.textContent!.trim())
  )

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
  })

  it('lists ⨷ first among the tiles, showing the best Content & its choices (FR-001–FR-003)', async () => {
    await show(art)
    await vi.waitFor(() => expect(names()).toEqual(['⨷', 'sketches', 'prints']))
    const [own] = entries()
    expect(own.classList.contains('own')).toBe(true)
    const link = own.querySelector('a')!
    expect(link.getAttribute('title')).toBe('Its own Contents')
    expect(link.getAttribute('aria-label')).toBe('Its own Contents')
    expect(own.querySelector('img')!.dataset.src).toContain('bafya1')
    expect(own.querySelector('b.choices')!.textContent).toBe('2')
  })

  it('lists ⨷ first among the rows, with its type, choices, & size, but no children', async () => {
    await show(art, { layout: 'table' })
    await vi.waitFor(() => expect(names()).toEqual(['⨷', 'sketches', 'prints']))
    const [own] = entries()
    expect(own.classList.contains('own')).toBe(true)
    expect([...own.querySelectorAll('td')].slice(1).map(({ textContent }) => textContent!.trim()))
    .toEqual(['⨷', 'image/png', '2', '', '2.0 KiB'])
  })

  it('lists no ⨷ for a Spot without Contents (FR-004)', async () => {
    await show({ children: art.children })
    await vi.waitFor(() => expect(names()).toEqual(['sketches', 'prints']))
    expect(document.querySelector('.own')).toBeNull()
  })

  it('opens a Spot with Contents & no children on its best, with no ⨷ (FR-004)', async () => {
    const shown = await show({ contents: art.contents })
    expect(shown.getAttribute('data-screen')).toBe('B')
    expect(document.querySelector('.own')).toBeNull()
  })

  it('lists ⨷ for Contents that only a mounted layer holds (US1-5)', async () => {
    await show({ layers: [7, 9], own: 7, contents: [picture('m1', { spot: 9 })], children: art.children })
    await vi.waitFor(() => expect(names()).toEqual(['⨷', 'sketches', 'prints']))
  })

  const ownEntry = () => vi.waitFor(() => {
    const found = document.querySelector('.own')
    expect(found).not.toBeNull()
    return found!
  })
  const dragged = (entry: Element) => (
    [entry, ...entry.querySelectorAll('*')].filter((element) => element.hasAttribute('data-kind'))
  )

  it.each(['table', 'icons'] as const)(
    'drags ⨷ in the %s layout as its best Content, never as a Spot (012 FR-001, FR-011)',
    async (layout) => {
      await show(art, { layout })
      const [source, ...others] = dragged(await ownEntry())
      expect(others).toEqual([])
      expect(source.tagName).toBe(layout === 'table' ? 'TR' : 'IMG')
      expect(source.getAttribute('draggable')).toBe('true')
      const { kind, id, from } = (source as HTMLElement).dataset
      expect({ kind, id, from }).toEqual({ kind: 'content', id: 'a1', from: '7' })
    },
  )

  it('keeps ⨷ from being dragged when its best Content is a mounted layer’s (012 FR-008)', async () => {
    await show({ layers: [7, 9], contents: [picture('m1', { spot: 9 }), picture('a1')], children: art.children }, { layout: 'table' })
    const own = await ownEntry()
    expect(dragged(own)).toEqual([])
    for(const element of [own, ...own.querySelectorAll('*')]) {
      expect(element.getAttribute('draggable')).not.toBe('true')
    }
    own.querySelector<HTMLAnchorElement>('a')!.click()
    await vi.waitFor(() => expect(document.querySelector('[data-screen="B"]')).not.toBeNull())
  })

  it('drags a child named ⨷ as a Spot', async () => {
    await show({ ...art, children: [child('⨷'), ...art.children] }, { layout: 'table' })
    await vi.waitFor(() => expect(names()).toEqual(['⨷', '⨷', 'sketches', 'prints']))
    const [, named] = entries()
    expect(named.getAttribute('data-kind')).toBe('spot')
  })

  it('lists ⨷ beside a child named ⨷, first (FR-009)', async () => {
    await show({ ...art, children: [child('⨷'), ...art.children] })
    await vi.waitFor(() => expect(names()).toEqual(['⨷', '⨷', 'sketches', 'prints']))
    const [own, named] = entries()
    expect(own.classList.contains('own')).toBe(true)
    expect(named.classList.contains('own')).toBe(false)
    expect(named.querySelector('a')!.getAttribute('aria-label')).not.toBe('Its own Contents')
  })

  it('lists ⨷ at the root too', async () => {
    await show(art, { path: [] })
    await vi.waitFor(() => expect(names()).toEqual(['⨷', 'sketches', 'prints']))
  })

  it('shows the icon of a best Content that can’t be shown inline', async () => {
    await show({ ...art, contents: [picture('p1', { type: 'application/pdf' })] })
    await vi.waitFor(() => expect(names()[0]).toBe('⨷'))
    const img = document.querySelector<HTMLImageElement>('.own img')!
    expect(img.getAttribute('src')).not.toContain('bafyp1')
    expect(img.dataset.image).toBeUndefined()
    expect(img.getAttribute('alt')).toBe('🗐')
  })

  describe('opening it (US2)', () => {
    const ownLink = () => vi.waitFor(() => {
      const found = document.querySelector<HTMLAnchorElement>('.own a')
      expect(found).not.toBeNull()
      return found!
    })
    const screen = () => document.querySelector('[data-screen]')?.getAttribute('data-screen')

    it('links ⨷ to its Spot’s best (FR-005)', async () => {
      await show(art)
      expect((await ownLink()).getAttribute('href')).toMatch(/\/art\/\?best$/)
    })

    it('shows the best Content alone on a click, at the same path', async () => {
      await show(art)
      ;(await ownLink()).click()
      await vi.waitFor(() => expect(screen()).toBe('B'))
      expect(document.querySelector<HTMLImageElement>('[data-screen="B"] img')!.dataset.src).toContain('bafya1')
      expect(listing.mock.calls.every(([where]) => where!.path.join('/') === 'art')).toBe(true)
    })

    it('goes on from the best to all the Contents', async () => {
      await show(art)
      ;(await ownLink()).click()
      const best = await vi.waitFor(() => {
        const found = document.querySelector<HTMLAnchorElement>('[data-screen="B"] a')
        expect(found).not.toBeNull()
        return found!
      })
      best.click()
      await vi.waitFor(() => expect(screen()).toBe('C'))
    })

    it('shows the best straight away when asked for it', async () => {
      settings.detailsView = 'icons'
      listing.mockImplementation(() => Object.assign(
        Promise.resolve<Listing>({ layers: [7], own: 7, ...art }),
        { refresh },
      ))
      await render(FileBrowser, { props: { path: ['art'], view: { screen: 'best' } } })
      await vi.waitFor(() => expect(screen()).toBe('B'))
    })

    it('offers Contents & Versions on Ctrl+click, & nothing a Spot has (FR-006)', async () => {
      await show(art)
      ;(await ownLink()).dispatchEvent(new MouseEvent('click', {
        ctrlKey: true, button: 0, bubbles: true, cancelable: true, clientX: 5, clientY: 5,
      }))
      const menu = document.querySelector<HTMLElement>('menu.context')!
      await vi.waitFor(() => expect(menu.matches(':popover-open')).toBe(true))
      const items = [...menu.querySelectorAll('button')].map(({ textContent }) => textContent!.trim())
      expect(items).toEqual(expect.arrayContaining(['Contents', 'Versions']))
      expect(items.filter((item) => /^(Rename|Resolve move|Delete)/.test(item))).toEqual([])
    })
  })
})

describe('landing screens (US1)', () => {
  const picture = (uuid: string) => (
    { id: uuid, uuid, cid: `bafy${uuid}`, type: 'image/png', size: 1, spot: 2, versions: 1 }
  )
  const spot = (name: string, { container = true, contents = [] as Array<ReturnType<typeof picture>> } = {}) => (
    { name, ids: [name], parents: [1], contents, container, childCount: container ? 1 : 0 }
  )
  const tree: Record<string, Listing> = {
    '': { layers: [1], own: 1, contents: [], children: [spot('image')] },
    image: {
      layers: [2], own: 2,
      contents: [],
      children: [
        spot('hat', { container: false, contents: [picture('h1'), picture('h2')] }),
        spot('docs'),
        spot('empty', { container: false }),
        spot('mixed', { contents: [picture('m1')] }),
      ],
    },
    'image/hat': { layers: [3], own: 3, contents: [picture('h1'), picture('h2')], children: [] },
    'image/docs': { layers: [4], own: 4, contents: [], children: [spot('notes')] },
    'image/empty': { layers: [5], own: 5, contents: [], children: [] },
    'image/mixed': { layers: [6], own: 6, contents: [picture('m1')], children: [spot('sub')] },
  }
  const screen = () => document.querySelector('[data-screen]')?.getAttribute('data-screen')
  const open = async (name: string) => {
    const link = await vi.waitFor(() => {
      const found = [...document.querySelectorAll<HTMLAnchorElement>('nav.details a')]
      .find((anchor) => anchor.title === name || anchor.textContent === name)
      expect(found).toBeDefined()
      return found!
    })
    link.click()
  }

  beforeEach(() => {
    listing.mockImplementation((where) => Object.assign(
      Promise.resolve(tree[where!.path.join('/')]),
      { refresh },
    ))
  })

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
    searchSpots.mockReset()
    searchSpots.mockImplementation(() => new Promise(() => {}))
  })

  it('opens the root on its Spots, as icons by default', async () => {
    await render(FileBrowser, { props: { path: [] } })
    await vi.waitFor(() => expect(screen()).toBe('A'))
    expect(document.querySelector('ul[data-screen="A"]')).not.toBeNull()
  })

  it('opens the root on its Spots in the table layout once chosen', async () => {
    settings.detailsView = 'table'
    await render(FileBrowser, { props: { path: [] } })
    await vi.waitFor(() => expect(document.querySelector('.table[data-screen="A"]')).not.toBeNull())
  })

  it.each([['docs', 'notes'], ['mixed', 'sub']])(
    'opens %s, which CONTAINS Spots, on its Spots',
    async (name, inside) => {
      await render(FileBrowser, { props: { path: ['image'] } })
      await open(name)
      await vi.waitFor(() => expect(document.querySelector(`nav.details a[title="${inside}"]`)).not.toBeNull())
      expect(screen()).toBe('A')
    },
  )

  it('opens an empty Spot on its Spots, still nesting what’s dropped', async () => {
    await render(FileBrowser, { props: { path: ['image'] } })
    await open('empty')
    await vi.waitFor(() => expect(document.querySelector('nav.details a[title="hat"]')).toBeNull())
    expect(screen()).toBe('A')
    expect(drops[0].path()).toEqual(['image', 'empty'])
    expect(await drops[0].placement?.()).toBe('nest')
  })

  it.each(['icons', 'table'] as const)(
    'opens a leaf on its best Content, in the %s layout',
    async (layout) => {
      settings.detailsView = layout
      await render(FileBrowser, { props: { path: ['image'] } })
      await open('hat')
      await vi.waitFor(() => expect(screen()).toBe('B'))
      expect(document.querySelector<HTMLImageElement>('[data-screen="B"] img')!.dataset.src).toContain('bafyh1')
      expect(document.querySelectorAll('[data-screen="B"] img')).toHaveLength(1)
    },
  )

  it('opens a leaf found by searching on its best Content', async () => {
    searchSpots.mockImplementation(() => Promise.resolve({
      results: [{ id: 3, names: ['hat'], thumb: null, types: ['image/png'] }],
      more: false,
    }) as never)
    await render(FileBrowser, { props: { path: ['image'], query: 'hat' } })
    const result = await vi.waitFor(() => {
      const found = document.querySelector<HTMLAnchorElement>('#search-results a')
      expect(found).not.toBeNull()
      return found!
    })
    result.click()
    await vi.waitFor(() => expect(screen()).toBe('B'))
  })

  it('keeps the table layout for the next Spot opened', async () => {
    await render(FileBrowser, { props: { path: ['image'] } })
    await vi.waitFor(() => expect(document.querySelector('.views')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.views button[title="Table"]')!.click()
    await vi.waitFor(() => expect(document.querySelector('.table[data-screen="A"]')).not.toBeNull())
    await open('docs')
    await vi.waitFor(() => (
      expect(document.querySelector('.table[data-screen="A"] table.entries')?.textContent).toContain('notes')
    ))
  })

  it('opens a row’s Spot from its icon too, by the same link as its name', async () => {
    await render(FileBrowser, { props: { path: ['image'] } })
    await vi.waitFor(() => expect(document.querySelector('.views')).not.toBeNull())
    document.querySelector<HTMLButtonElement>('.views button[title="Table"]')!.click()
    const row = await vi.waitFor(() => {
      const found = [...document.querySelectorAll('table.entries tbody tr')]
      .find((tr) => tr.querySelector('td:nth-of-type(2)')?.textContent === 'docs')
      expect(found).toBeDefined()
      return found!
    })
    const icon = row.querySelector<HTMLAnchorElement>('td.icon a')!
    const name = row.querySelector<HTMLAnchorElement>('td:nth-of-type(2) a')!
    expect(icon.getAttribute('href')).toBe(name.getAttribute('href'))
    expect(icon.getAttribute('aria-hidden')).toBe('true')
    expect(icon.tabIndex).toBe(-1)
    icon.click()
    await vi.waitFor(() => (
      expect(document.querySelector('.table[data-screen="A"] table.entries')?.textContent).toContain('notes')
    ))
  })
})

describe('Contents & one Content (US2)', () => {
  const file = (uuid: string, type = 'image/png', size = 1) => (
    { id: uuid, uuid, cid: `bafy${uuid}`, type, size, spot: 2, versions: 1 }
  )
  const three = [file('c1'), file('c2'), file('c3')]
  const screen = () => document.querySelector('[data-screen]')?.getAttribute('data-screen')
  const at = async (contents: Array<ReturnType<typeof file>>, view?: View) => {
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [2], own: 2, contents, children: [] }),
      { refresh },
    ))
    vi.mocked(ranking).mockImplementation((() => Object.assign(
      Promise.resolve(contents.map((content) => ({ ...content, own: true }))),
      { refresh: vi.fn() },
    )) as never)
    await render(FileBrowser, { props: { path: ['a', 'hat'], ...(view ? { view } : {}) } })
  }
  const link = (selector: string) => vi.waitFor(() => {
    const found = document.querySelector<HTMLAnchorElement>(selector)
    expect(found).not.toBeNull()
    return found!
  })
  const rows = () => [...document.querySelectorAll('[data-screen="C"] .choices tbody tr')]

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
    vi.mocked(ranking).mockImplementation((() => (
      Object.assign(Promise.resolve([]), { refresh: vi.fn() })
    )) as never)
    vi.mocked(addFiles).mockClear()
  })

  it('goes from the best Content to the Contents, to one, & back (B → C → D → C)', async () => {
    await at(three)
    ;(await link('[data-screen="B"] a')).click()
    await vi.waitFor(() => expect(rows()).toHaveLength(3))
    expect(screen()).toBe('C')
    expect(rows().map((row) => row.querySelector('img')!.dataset.src))
    .toEqual([expect.stringContaining('bafyc1'), expect.stringContaining('bafyc2'), expect.stringContaining('bafyc3')])
    expect([...document.querySelectorAll('[data-screen="C"] .choices th')].map(({ textContent }) => textContent))
    .toContain('Versions')
    rows()[2].querySelector('a')!.click()
    await vi.waitFor(() => expect(screen()).toBe('D'))
    expect(document.querySelector<HTMLImageElement>('[data-screen="D"] img')!.dataset.src).toContain('bafyc3')
    ;(await link('[data-screen="D"] a')).click()
    await vi.waitFor(() => expect(screen()).toBe('C'))
  })

  it('shows the newest version of the best Content on B (FR-005)', async () => {
    await at(three)
    const shown = await vi.waitFor(() => {
      const found = document.querySelector<HTMLImageElement>('[data-screen="B"] img')
      expect(found).not.toBeNull()
      return found!
    })
    expect(shown.dataset.src).toContain('bafyc1')
  })

  it('links each step to its address, so it can open in a new tab (FR-019)', async () => {
    await at(three)
    expect((await link('[data-screen="B"] a')).getAttribute('href')).toMatch(/\/a\/hat\/\?contents$/)
    document.querySelector<HTMLAnchorElement>('[data-screen="B"] a')!.click()
    await vi.waitFor(() => expect(rows()).toHaveLength(3))
    expect(rows()[2].querySelector('a')!.getAttribute('href')).toMatch(/\/a\/hat\/\?content=c3$/)
  })

  it('links a video by its caption, leaving its own clicks to its controls', async () => {
    await at([file('v1', 'video/mp4'), ...three])
    const video = await vi.waitFor(() => {
      const found = document.querySelector<HTMLVideoElement>('[data-screen="B"] video')
      expect(found).not.toBeNull()
      return found!
    })
    expect(video.closest('a')).toBeNull()
    video.click()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen()).toBe('B')
    ;(await link('[data-screen="B"] figcaption a')).click()
    await vi.waitFor(() => expect(screen()).toBe('C'))
  })

  it('shows what can’t be shown inline by its icon & details, which open the Contents (FR-017)', async () => {
    await at([file('p1', 'application/pdf', 2048), ...three])
    const shown = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-screen="B"]')
      expect(found).not.toBeNull()
      return found!
    })
    expect(shown.textContent).toContain('hat')
    expect(shown.textContent).toContain('application/pdf')
    expect(shown.textContent).toContain('2.0 KiB')
    expect(shown.querySelector('a[rel="external"]')!.getAttribute('href')).toContain('bafyp1')
    shown.querySelector<HTMLAnchorElement>('a.icon')!.click()
    await vi.waitFor(() => expect(screen()).toBe('C'))
  })

  it('shows what can’t be shown inline on D the same way', async () => {
    await at([...three, file('p1', 'application/pdf')], { screen: 'content', content: 'p1' })
    const shown = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-screen="D"]')
      expect(found).not.toBeNull()
      return found!
    })
    expect(shown.textContent).toContain('application/pdf')
    shown.querySelector<HTMLAnchorElement>('a.icon')!.click()
    await vi.waitFor(() => expect(screen()).toBe('C'))
  })

  it.each<[string, View | undefined]>([
    ['B', undefined],
    ['C', { screen: 'contents' }],
    ['D', { screen: 'content', content: 'c2' }],
  ])('takes files dropped on %s as alternatives (FR-018)', async (expected, view) => {
    await at(three, view)
    await vi.waitFor(() => expect(screen()).toBe(expected))
    expect(await drops[0].placement?.()).toBe('alternative')
  })

  it('redraws the Contents when its listing & ranking refresh together, as a move does', async () => {
    let held = three
    const listed = new Refreshable<Listing>(() => ({ layers: [2], own: 2, contents: held, children: [] }))
    const ranked = new Refreshable(() => held.map((content) => ({ ...content, own: true })))
    listing.mockImplementation(() => listed as never)
    vi.mocked(ranking).mockImplementation((() => ranked) as never)
    await render(FileBrowser, { props: { path: ['a', 'hat'], view: { screen: 'contents' } } })
    const cids = () => rows().map((row) => row.querySelector('img')?.dataset.src ?? '')
    await vi.waitFor(() => expect(cids()).toHaveLength(3))
    held = [three[2], three[0], three[1], file('c4')]
    await Promise.all([listed.refresh(), ranked.refresh()])
    await vi.waitFor(() => (
      expect(cids().map((src) => src.match(/bafy(c\d)/)?.[1])).toEqual(['c3', 'c1', 'c2', 'c4'])
    ))
  })
})

describe('versions (US4)', () => {
  const file = (uuid: string) => (
    { id: uuid, uuid, cid: `bafy${uuid}`, type: 'image/png', size: 1, spot: 2, versions: 2 }
  )
  const screen = () => document.querySelector('[data-screen]')?.getAttribute('data-screen')
  const rows = () => [...document.querySelectorAll<HTMLTableRowElement>('[data-screen="E"] tbody tr')]
  const shown = () => document.querySelector<HTMLImageElement>('[data-screen="D"] img')

  beforeEach(async () => {
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [2], own: 2, contents: [file('c1'), file('c2')], children: [] }),
      { refresh },
    ))
    await render(FileBrowser, {
      props: { path: ['a', 'hat'], view: { screen: 'versions', content: 'c1' } },
    })
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
  })

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
  })

  it('lists a Content’s versions on E', () => {
    expect(screen()).toBe('E')
    expect(rows()[1].querySelector('a')!.getAttribute('href')).toMatch(/\/a\/hat\/\?content=c1&version=bafyOld$/)
  })

  it('shows an older version on D, marked, & goes back to E from it (E → D → E)', async () => {
    rows()[1].querySelector('a')!.click()
    await vi.waitFor(() => expect(screen()).toBe('D'))
    expect(shown()!.dataset.src).toContain('bafyOld')
    expect(document.querySelector('[data-screen="D"] .older')).not.toBeNull()
    const back = document.querySelector<HTMLAnchorElement>('[data-screen="D"] a')!
    expect(back.getAttribute('href')).toMatch(/\/a\/hat\/\?versions=c1$/)
    back.click()
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
    expect(screen()).toBe('E')
  })

  it('shows the current version on D unmarked, still going back to E', async () => {
    rows()[0].querySelector('a')!.click()
    await vi.waitFor(() => expect(screen()).toBe('D'))
    expect(shown()!.dataset.src).toContain('bafyc1')
    expect(document.querySelector('[data-screen="D"] .older')).toBeNull()
    document.querySelector<HTMLAnchorElement>('[data-screen="D"] a')!.click()
    await vi.waitFor(() => expect(screen()).toBe('E'))
  })

  it('takes files dropped on E as alternatives (FR-018)', async () => {
    expect(await drops[0].placement?.()).toBe('alternative')
  })
})

describe('the item menu reaches C & E (US3)', () => {
  const file = (uuid: string) => (
    { id: uuid, uuid, cid: `bafy${uuid}`, type: 'image/png', size: 1, spot: 2, versions: 1 }
  )
  const spot = (name: string, contents: Array<ReturnType<typeof file>>, container = false) => (
    { name, ids: [name], parents: [1], contents, container, childCount: container ? 1 : 0 }
  )
  const tree: Record<string, Listing> = {
    a: {
      layers: [1], own: 1,
      contents: [],
      children: [
        spot('hat', [file('h1'), file('h2')]),
        spot('mixed', [file('m1')], true),
        spot('bare', [], true),
      ],
    },
    'a/hat': { layers: [2], own: 2, contents: [file('h1'), file('h2')], children: [] },
    'a/mixed': { layers: [3], own: 3, contents: [file('m1')], children: [spot('sub', [], true)] },
    'a/bare': { layers: [4], own: 4, contents: [], children: [] },
  }
  const screen = () => document.querySelector('[data-screen]')?.getAttribute('data-screen')
  const menu = () => document.querySelector<HTMLElement>('menu.context')!
  const items = () => [...menu().querySelectorAll('button')].map(({ textContent }) => textContent?.trim())
  const choose = (text: string) => (
    [...menu().querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === text)!.click()
  )
  const found = <T extends Element>(selector: string) => vi.waitFor(() => {
    const element = document.querySelector<T>(selector)
    expect(element).not.toBeNull()
    return element! as T
  })
  const ctrlClick = (element: Element) => {
    element.dispatchEvent(new MouseEvent('click', {
      ctrlKey: true, button: 0, bubbles: true, cancelable: true, clientX: 5, clientY: 5,
    }))
  }
  const opened = () => vi.waitFor(() => expect(menu().matches(':popover-open')).toBe(true))
  const at = async (path: Array<string>, view?: View) => {
    await render(FileBrowser, { props: { path, me: '0xme', ...(view ? { view } : {}) } })
  }

  beforeEach(() => {
    listing.mockImplementation((where) => Object.assign(
      Promise.resolve(tree[where!.path.join('/')]),
      { refresh },
    ))
    vi.mocked(ranking).mockImplementation((({ path }: { path: Array<string> }) => Object.assign(
      Promise.resolve(tree[path.join('/')].contents.map((content) => ({ ...content, own: true }))),
      { refresh: vi.fn() },
    )) as never)
    vi.mocked(versions).mockClear()
  })

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
    vi.mocked(ranking).mockImplementation((() => (
      Object.assign(Promise.resolve([]), { refresh: vi.fn() })
    )) as never)
  })

  it('offers a tile’s Contents & Versions on Ctrl+click, beside its other entries', async () => {
    await at(['a'])
    ctrlClick(await found('nav.details li a[title="mixed"]'))
    await opened()
    expect(items()).toEqual([
      'Edit /a/mixed in VS Code', 'Contents', 'Versions', 'Rename “mixed”…', 'Delete “mixed”',
    ])
    expect(screen()).toBe('A')
  })

  it('opens a tile’s Contents, even of a Spot with children (A → C)', async () => {
    await at(['a'])
    ctrlClick(await found('nav.details li a[title="mixed"]'))
    await opened()
    choose('Contents')
    await vi.waitFor(() => expect(screen()).toBe('C'))
    expect(listing).toHaveBeenCalledWith({ path: ['a', 'mixed'] })
    expect(menu().matches(':popover-open')).toBe(false)
  })

  it('opens the versions of a tile’s best Content (A → E)', async () => {
    await at(['a'])
    ctrlClick(await found('nav.details li a[title="hat"]'))
    await opened()
    choose('Versions')
    await vi.waitFor(() => expect(screen()).toBe('E'))
    expect(versions).toHaveBeenCalledWith({ path: ['a', 'hat'], content: 'h1' })
  })

  it('offers the same from a row of the table layout', async () => {
    settings.detailsView = 'table'
    await at(['a'])
    const row = await vi.waitFor(() => {
      const link = [...document.querySelectorAll('table.entries a')].find(({ textContent }) => textContent === 'hat')
      expect(link).toBeDefined()
      return link!
    })
    ctrlClick(row)
    await opened()
    expect(items()).toContain('Contents')
    expect(items()).toContain('Versions')
  })

  it('offers neither for a Spot with no Contents', async () => {
    await at(['a'])
    ctrlClick(await found('nav.details li a[title="bare"]'))
    await opened()
    expect(items()).not.toContain('Contents')
    expect(items()).not.toContain('Versions')
  })

  it('opens a Contents row’s versions (C → E)', async () => {
    await at(['a', 'hat'], { screen: 'contents' })
    const rows = await vi.waitFor(() => {
      const all = document.querySelectorAll('[data-screen="C"] .choices tbody tr')
      expect(all).toHaveLength(2)
      return all
    })
    ctrlClick(rows[1].querySelector('a')!)
    await opened()
    expect(items()).toContain('Versions')
    choose('Versions')
    await vi.waitFor(() => expect(screen()).toBe('E'))
    expect(versions).toHaveBeenCalledWith({ path: ['a', 'hat'], content: 'h2' })
  })

  it('opens a Contents row’s menu on a Ctrl+contextmenu too, as macOS sends', async () => {
    await at(['a', 'hat'], { screen: 'contents' })
    const row = await found('[data-screen="C"] .choices tbody tr')
    row.dispatchEvent(new MouseEvent('contextmenu', {
      ctrlKey: true, bubbles: true, cancelable: true, clientX: 5, clientY: 5,
    }))
    await opened()
    expect(items()).toContain('Versions')
  })

  it.each<[string, View | undefined, string]>([
    ['B', undefined, 'h1'],
    ['D', { screen: 'content', content: 'h2' }, 'h2'],
  ])('offers the shown Content’s Versions & the Contents on %s', async (expected, view, uuid) => {
    await at(['a', 'hat'], view)
    ctrlClick(await found(`[data-screen="${expected}"] a`))
    await opened()
    expect(items()).toEqual(['Edit /a/hat in VS Code', 'Contents', 'Versions'])
    choose('Versions')
    await vi.waitFor(() => expect(screen()).toBe('E'))
    expect(versions).toHaveBeenCalledWith({ path: ['a', 'hat'], content: uuid })
  })

  it('opens the Contents from B’s menu (B → C)', async () => {
    await at(['a', 'hat'])
    ctrlClick(await found('[data-screen="B"] a'))
    await opened()
    choose('Contents')
    await vi.waitFor(() => expect(screen()).toBe('C'))
  })

  it('opens the same menu on a long press', async () => {
    await at(['a'])
    const tile = await found('nav.details li:has(a[title="hat"])')
    tile.dispatchEvent(new PointerEvent('pointerdown', {
      pointerType: 'touch', bubbles: true, cancelable: true, clientX: 5, clientY: 5,
    }))
    await new Promise((resolve) => setTimeout(resolve, 700))
    await opened()
    expect(items()).toContain('Versions')
  })

  it('reaches an alternative in 3 actions, & an old version of it in 5 (SC-002)', async () => {
    await at(['a'])
    let actions = 0
    const act = async (step: () => void | Promise<void>) => {
      actions++
      await step()
    }
    await act(async () => (await found<HTMLAnchorElement>('nav.details li a[title="hat"]')).click())
    await act(async () => (await found<HTMLAnchorElement>('[data-screen="B"] a')).click())
    const row = async () => {
      const rows = await vi.waitFor(() => {
        const all = document.querySelectorAll('[data-screen="C"] .choices tbody tr')
        expect(all).toHaveLength(2)
        return all
      })
      return rows[1].querySelector<HTMLAnchorElement>('a')!
    }
    await act(async () => (await row()).click())
    await vi.waitFor(() => expect(screen()).toBe('D'))
    expect(document.querySelector<HTMLImageElement>('[data-screen="D"] img')!.dataset.src).toContain('bafyh2')
    expect(actions).toBe(3)

    actions = 0
    document.body.innerHTML = ''
    await at(['a'])
    await act(async () => (await found<HTMLAnchorElement>('nav.details li a[title="hat"]')).click())
    await act(async () => (await found<HTMLAnchorElement>('[data-screen="B"] a')).click())
    await act(async () => {
      ctrlClick(await row())
      await opened()
    })
    await act(() => choose('Versions'))
    await act(async () => (await found<HTMLAnchorElement>('[data-screen="E"] tbody tr:last-child a')).click())
    await vi.waitFor(() => expect(document.querySelector('[data-screen="D"] .older')).not.toBeNull())
    expect(actions).toBe(5)
  })

  it('leaves a ⌘ click to the browser (FR-019)', async () => {
    await at(['a'])
    const link = await found('nav.details li a[title="hat"]')
    let prevented: boolean | null = null
    const watch = (evt: Event) => {
      prevented = evt.defaultPrevented
      evt.preventDefault()
    }
    window.addEventListener('click', watch)
    link.dispatchEvent(new MouseEvent('click', { metaKey: true, button: 0, bubbles: true, cancelable: true }))
    window.removeEventListener('click', watch)
    expect(prevented).toBe(false)
    expect(menu().matches(':popover-open')).toBe(false)
    expect(screen()).toBe('A')
  })
})

const AUTHOR = `0x${'a1'.repeat(20)}`
const DEVICE = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
const OTHER = '0190a1b2-0000-7000-8000-000000000002'
const file = (uuid: string, extra = {}) => (
  { id: uuid, uuid, cid: `bafy${uuid}`, type: 'text/plain', size: 1, spot: 's3', versions: 1, ...extra }
)
const publishedListing = () => ({
  head: 'bafyHead',
  layers: ['s1'],
  own: null,
  contents: [],
  children: [
    { name: 'notes', ids: ['s2'], parents: ['s1'], contents: [], container: true, childCount: 1 },
    { name: 'readme', ids: ['s3'], parents: ['s1'], contents: [file('c1')], container: false, childCount: 0 },
  ],
  mounts: [{ target: 't1', creator: '0xbbb' }, { name: 'kittens', target: 't2', creator: '0xccc' }],
  unresolved: [{ uuid: 'p1', type: 'image/png', target: 't3', creator: '0xddd' }],
})
const showPublished = async (
  { result = publishedListing() as unknown, path = ['docs'], device = DEVICE as string | null } = {},
) => {
  published.mockResolvedValue(result)
  await render(FileBrowser, {
    props: { path, published: { author: AUTHOR, ...(device ? { device } : {}) } },
  })
  await vi.waitFor(() => expect(published).toHaveBeenCalled())
  await vi.waitFor(() => expect(document.querySelector('nav.details')!.textContent!.trim()).not.toBe(''))
}

describe('a published listing (US2, R6)', () => {
  beforeEach(() => {
    published.mockReset()
    listing.mockClear()
  })

  it('reads what’s published, never the working listing', async () => {
    await showPublished()
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    expect(published).toHaveBeenCalledWith({ author: AUTHOR, device: DEVICE, path: ['docs'] })
    expect(listing).not.toHaveBeenCalled()
  })

  it('offers nothing to drag, no menu & no rename or delete', async () => {
    await showPublished()
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    expect(document.querySelectorAll('[draggable="true"]')).toHaveLength(0)
    const tile = document.querySelector<HTMLElement>('nav.details li')!
    const opened = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    tile.dispatchEvent(opened)
    expect(opened.defaultPrevented).toBe(false)
    expect(document.querySelector('menu.context')).toBeNull()
    expect(document.body.textContent).not.toMatch(/Rename|Delete/)
  })

  it('offers no ⨷ to drag (012 FR-008)', async () => {
    await showPublished({ result: { ...publishedListing(), contents: [file('c0', { spot: 's1' })] } })
    await vi.waitFor(() => expect(document.querySelector('.own')).not.toBeNull())
    expect(document.querySelectorAll('[draggable="true"], [data-kind]')).toHaveLength(0)
  })

  it('lists mounts & unresolved proxies with their creators, as text', async () => {
    await showPublished()
    await vi.waitFor(() => expect(document.querySelector('.elsewhere')).not.toBeNull())
    const mounts = [...document.querySelectorAll('.mounts li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim())
    expect(mounts).toEqual(['A layer, from 0xbbb', 'kittens, from 0xccc'])
    expect(document.querySelector('.unresolved li')!.textContent).toMatch(/image\/png of 0xddd’s/)
    expect(document.querySelectorAll('.elsewhere a')).toHaveLength(0)
  })

  it('keeps the author & device in its links', async () => {
    await showPublished()
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    const hrefs = [...document.querySelectorAll<HTMLAnchorElement>('nav.details a[href]')].map(({ href }) => href)
    expect(hrefs.length).toBeGreaterThan(0)
    for(const href of hrefs) expect(href).toContain(`?author=${AUTHOR}&device=${DEVICE}`)
  })

  it.each([
    [{ missing: 'author' }, 'Nothing has been published by this address.'],
    [{ missing: 'updates' }, 'Nothing has been published from this device.'],
    [{ missing: 'path', nearest: ['docs'] }, '“docs/nope” isn’t in this author’s published files.'],
  ])('says what’s missing for %j', async (result, message) => {
    await showPublished({ result, path: ['docs', 'nope'] })
    await vi.waitFor(() => expect(document.querySelector('.missing')).not.toBeNull())
    expect(document.querySelector('.missing')!.textContent!.replace(/\s+/g, ' ')).toContain(message)
    const nearest = document.querySelector<HTMLAnchorElement>('.missing a')
    if(result.missing === 'path') {
      expect(new URL(nearest!.href).pathname + new URL(nearest!.href).search)
      .toBe(`/docs/?author=${AUTHOR}&device=${DEVICE}`)
    } else {
      expect(nearest).toBeNull()
    }
  })
})

describe('a conglomeration (US6)', () => {
  const conglomeration = (extra = {}) => ({
    conglomeration: true,
    devices: [
      { device: OTHER, head: 'bafy2', at: '2026-12-02T00:00:00.000Z' },
      { device: DEVICE, head: 'bafy1', at: '2026-12-01T00:00:00.000Z' },
    ],
    children: [
      { name: 'notes', ids: ['n2'], parents: ['d2'], contents: [], container: true, childCount: 1, devices: [OTHER] },
      {
        name: 'same', ids: ['s2', 's1'], parents: ['d2'], container: false, childCount: 0, devices: [OTHER, DEVICE],
        contents: [file('c2', { device: OTHER }), file('c1', { device: DEVICE })],
      },
    ],
    contents: [],
    mounts: [],
    unresolved: [],
    ...extra,
  })
  const rows = () => [...document.querySelectorAll<HTMLTableRowElement>('.conglomeration table.files tbody tr')]

  beforeEach(() => {
    published.mockReset()
  })

  it('names a device the author doesn’t have, & only then', async () => {
    await showPublished({ result: conglomeration({ unknown: DEVICE }), device: DEVICE })
    await vi.waitFor(() => expect(document.querySelector('.conglomeration')).not.toBeNull())
    expect(document.querySelector('.conglomeration .note')!.textContent!.replace(/\s+/g, ' ').trim())
    .toBe(`This address has no device ${DEVICE}; showing everything it has published here.`)
    cleanup()
    published.mockClear()
    await showPublished({ result: conglomeration(), device: null })
    await vi.waitFor(() => expect(document.querySelector('.conglomeration')).not.toBeNull())
    expect(document.querySelector('.conglomeration .note')).toBeNull()
    expect(published).toHaveBeenCalledWith({ author: AUTHOR, path: ['docs'] })
  })

  it('lists each folder once, opening its conglomeration', async () => {
    await showPublished({ result: conglomeration(), device: null })
    await vi.waitFor(() => expect(document.querySelector('.folders')).not.toBeNull())
    const folders = [...document.querySelectorAll<HTMLAnchorElement>('.folders a')]
    expect(folders.map(({ textContent }) => textContent)).toEqual(['notes/'])
    expect(new URL(folders[0].href).pathname + new URL(folders[0].href).search).toBe(`/docs/notes/?author=${AUTHOR}`)
  })

  it('gives each device’s file its own row, opening that device’s view', async () => {
    await showPublished({ result: conglomeration(), device: null })
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
    const [first, second] = rows()
    const cells = (row: HTMLTableRowElement) => [...row.cells].map(({ textContent }) => textContent!.trim())
    expect(cells(first).slice(0, 3)).toEqual(['same', 'text/plain', OTHER.slice(0, 8)])
    expect(first.querySelector('.device')!.getAttribute('title')).toBe(OTHER)
    expect(first.querySelector('time')!.getAttribute('datetime')).toBe('2026-12-02T00:00:00.000Z')
    expect(cells(second)[2]).toBe(DEVICE.slice(0, 8))
    const link = new URL(first.querySelector<HTMLAnchorElement>('a')!.href)
    expect(link.pathname + link.search).toBe(`/docs/same/?author=${AUTHOR}&device=${OTHER}&content=c2`)
  })

  it('offers nothing to drag & no menu', async () => {
    await showPublished({ result: conglomeration(), device: null })
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
    expect(document.querySelectorAll('[draggable="true"]')).toHaveLength(0)
    expect(document.querySelector('menu.context')).toBeNull()
  })

  it('shows a users list’s entries as a listing does, each with its picture', async () => {
    settings.detailsView = 'icons'
    const address = `0xabc${'1'.repeat(37)}`
    const name = `?author=${address}&device=${DEVICE}`
    const person = { name, ids: [], parents: [], contents: [], container: true, childCount: 0, by: 'users', devices: [] }
    await showPublished({ result: conglomeration({ script: 'users', children: [person] }), path: ['people'], device: null })
    const tile = await vi.waitFor(() => {
      const tile = document.querySelector<HTMLElement>('nav.details ul[data-screen="A"] > li')
      expect(tile).not.toBeNull()
      return tile!
    })
    expect(document.querySelector('.conglomeration')).toBeNull()
    expect(tile.querySelector('.resource')!.textContent!.trim()).toBe('0xabC1…1111\n0190a…-…a5b')
    const link = new URL(tile.querySelector<HTMLAnchorElement>('a')!.href)
    expect(`${link.pathname}${link.search}`).toBe(`/${name}`)
    expect(new URL(tile.querySelector('img')!.dataset.src!, location.href).pathname)
    .toBe(`/api/picture/users/${encodeURIComponent(name)}`)
  })
})

describe('a script’s entries (017 US1)', () => {
  const ADDRESS = `0xAbC${'1'.repeat(37)}`
  const pathOf = (anchor: HTMLAnchorElement) => decodeURI(new URL(anchor.href).pathname) + new URL(anchor.href).search


  const { ipfsURLPattern } = settings

  beforeEach(() => {
    // A picture that loads, so it isn’t swapped for the folder before it’s checked.
    settings.ipfsURLPattern = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" id="{cid}"/>'
    published.mockReset()
    listing.mockClear()
  })

  afterEach(() => {
    settings.ipfsURLPattern = ipfsURLPattern
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [1], own: 1,
        contents: [],
        children: [{ name: 'listed', ids: [2], parents: [1], contents: [], container: true, childCount: 1 }],
      }),
      { refresh },
    ))
  })

  const ROWS = 'nav.details ul[data-screen="A"] > li, nav.details tbody tr'
  /** The one entry a program lists at `path`, once shown. */
  const entryAt = async (path: Array<string>, name: string, held: object = {}) => {
    published.mockResolvedValue({ entries: [{ name, ...held }] })
    await render(FileBrowser, { props: { path, published: {} } })
    const row = await vi.waitFor(() => {
      const rows = document.querySelectorAll<HTMLElement>(ROWS)
      expect(rows).toHaveLength(1)
      return rows[0]
    })
    // A row’s icon links too: its name’s is the one after.
    const link = row.querySelector<HTMLAnchorElement>('li > a, td:not(.icon) > a')!
    return {
      row, link, img: row.querySelector('img')!,
      text: (row.querySelector('.resource') ?? link).textContent!.trim(),
    }
  }

  it.each(['icons', 'table'])('lists a program’s entries as inert tiles, in the %s layout', async (layout) => {
    settings.detailsView = layout as 'icons' | 'table'
    const { link, img, text } = await entryAt(['people', 'users'], ADDRESS)
    expect(published).toHaveBeenCalledWith({ path: ['people', 'users'] })
    expect(listing).not.toHaveBeenCalled()
    expect(text).toBe('0xAbC1…1111')
    expect(link.title).toBe(ADDRESS)
    expect(pathOf(link)).toBe(`/people/users/${ADDRESS}/`)
    expect(img.getAttribute('loading')).toBe('lazy')
    expect(document.querySelectorAll('[draggable="true"]')).toHaveLength(0)
    const opened = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    link.dispatchEvent(opened)
    expect(opened.defaultPrevented).toBe(false)
    expect(document.querySelector('menu.context')).toBeNull()
    expect(drops.map(({ path }) => path().join('/'))).not.toContain(`people/users/${ADDRESS}`)
    expect([...document.querySelectorAll('.views button')].map(({ textContent }) => textContent))
    .toEqual(['▦', '☰'])
  })

  it('shows an entry that isn’t an address whole', async () => {
    const { link, text } = await entryAt(['people', 'users'], 'plain')
    expect(text).toBe('plain')
    expect(link.title).toBe('plain')
  })

  it.each(['icons', 'table'])('pictures an entry by the picture endpoint, lazily, in the %s layout (019 FR-007)', async (layout) => {
    settings.detailsView = layout as 'icons' | 'table'
    const { img } = await entryAt(['people', 'users'], ADDRESS)
    expect(decodeURI(new URL(img.dataset.src!, location.href).pathname)).toBe(`/api/picture/people/users/${ADDRESS}`)
    expect(img.getAttribute('loading')).toBe('lazy')
  })

  it('falls back to the folder icon when an entry’s picture fails, then to broken once (019 R4, 022 FR-004)', async () => {
    const { img } = await entryAt(['people', 'users'], ADDRESS)
    await vi.waitFor(() => expect(img.dataset.image).toBe('fallback'))
    expect(img.getAttribute('src')).toBe(Folder)
    img.dispatchEvent(new Event('error'))
    expect(img.dataset.image).toBe('broken')
    expect(img.getAttribute('src')).toBe(Broken)
    img.dispatchEvent(new Event('error'))
    expect(img.getAttribute('src')).toBe(Broken)
  })
})

describe('a users list', () => {
  const ADDRESS = `0xAbC${'1'.repeat(37)}`
  const at = async (path: Array<string>, children: Listing['children'], rest: Partial<Listing> = {}) => {
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [1], own: 1, contents: [], children, ...rest }), { refresh },
    ))
    await render(FileBrowser, { props: { path, me: '0xme' } })
    return vi.waitFor(() => {
      const row = document.querySelector<HTMLElement>('nav.details ul[data-screen="A"] > li, nav.details tbody tr')
      expect(row).not.toBeNull()
      return row!
    })
  }
  const opened = (row: HTMLElement) => {
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ctrlKey: true })
    row.dispatchEvent(evt)
    return evt.defaultPrevented
  }

  it('is an entry like any other, with the people as its icon until it has Content', async () => {
    const list = { name: 'users', ids: [5], parents: [1], contents: [], container: true, childCount: 0, script: 'users' }
    const row = await at([], [list])
    expect(row.querySelector('img')!.getAttribute('src')).toBe(People)
    expect(row.querySelector('img')!.dataset.image).toBeUndefined()
    expect(row.querySelector('[draggable="true"]') ?? row.getAttribute('draggable')).toBeTruthy()
    expect(opened(row)).toBe(true)
  })

  it('lists users who can’t be moved or renamed, each with their picture', async () => {
    const person = { name: ADDRESS, ids: [], parents: [], contents: [], container: true, childCount: 0, by: 'users' }
    const row = await at(['people', 'all'], [person], { script: 'users' })
    const link = row.querySelector<HTMLAnchorElement>('a')!
    expect(link.title).toBe(ADDRESS)
    expect(new URL(link.href).pathname).toBe(`/people/all/${ADDRESS}/`)
    expect(new URL(row.querySelector('img')!.dataset.src!, location.href).pathname).toBe(`/api/picture/users/${ADDRESS}`)
    expect(row.querySelector('[draggable="true"]')).toBeNull()
  })
})

describe('a users list’s devices', () => {
  const ADDRESS = `0xabc${'1'.repeat(37)}`
  const DEVICE = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
  /** The row of the one entry, `name`, a users list at /people/all lists. */
  const rowOf = async (name: string, layout: 'icons' | 'table') => {
    settings.detailsView = layout
    const person = { name, ids: [], parents: [], contents: [], container: true, childCount: 0, by: 'users' }
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [1], own: 1, contents: [], children: [person], script: 'users' }), { refresh },
    ))
    await render(FileBrowser, { props: { path: ['people', 'all'], me: '0xme' } })
    return vi.waitFor(() => {
      const row = document.querySelector<HTMLElement>('nav.details ul[data-screen="A"] > li, nav.details tbody tr')
      expect(row).not.toBeNull()
      return row!
    })
  }
  const linkOf = (row: HTMLElement) => row.querySelector<HTMLAnchorElement>('li > a, td:not(.icon) > a')!
  const addressOf = ({ href }: HTMLAnchorElement) => `${new URL(href).pathname}${new URL(href).search}`

  beforeEach(() => {
    goto.mockClear()
  })

  it.each<'icons' | 'table'>(['icons', 'table'])('titles each by its query, shows its address over its device, & links it to the root of that device’s tree, in the %s layout', async (layout) => {
    const name = `?author=${ADDRESS}&device=${DEVICE}`
    const row = await rowOf(name, layout)
    const link = linkOf(row)
    expect(link.title).toBe(name)
    const shown = row.querySelector<HTMLElement>('.resource') ?? link
    expect(shown.textContent!.trim()).toBe('0xabC1…1111\n0190a…-…a5b')
    expect(shown.innerText.split('\n')).toEqual(['0xabC1…1111', '0190a…-…a5b'])
    expect(addressOf(link)).toBe(`/${name}`)
    expect(new URL(row.querySelector('img')!.dataset.src!, location.href).pathname).toBe(`/api/picture/users/${encodeURIComponent(name)}`)
    link.click()
    expect(goto).toHaveBeenCalledWith(`/${name}`)
  })

  it('links a user named by their address alone to the root of every device’s tree', async () => {
    const name = `?author=${ADDRESS}`
    const link = linkOf(await rowOf(name, 'icons'))
    expect(addressOf(link)).toBe(`/${name}`)
  })

  it('opens an entry whose query names no author by its path, as any other', async () => {
    const name = `?device=${DEVICE}`
    const link = linkOf(await rowOf(name, 'icons'))
    expect(new URL(link.href).pathname).toBe(`/people/all/${encodeURIComponent(name)}/`)
    expect(goto).not.toHaveBeenCalled()
  })
})

describe('walking into a user’s tree (017 US2)', () => {
  const B = `0x${'b2'.repeat(20)}`
  const at = ['people', 'users', B, 'docs']
  const pathOf = (anchor: HTMLAnchorElement) => decodeURI(new URL(anchor.href).pathname) + new URL(anchor.href).search
  const showing = async (result: unknown) => {
    published.mockReset()
    published.mockResolvedValue(result)
    await render(FileBrowser, { props: { path: at, published: {} } })
    await vi.waitFor(() => expect(published).toHaveBeenCalledWith({ path: at }))
  }

  it.each([
    [{ refused: `No user ${B} is known.` }, `No user ${B} is known.`],
    [{ missing: 'spot' }, 'That place isn’t in this author’s published files.'],
  ])('says why for %j', async (result, message) => {
    await showing(result)
    const status = await vi.waitFor(() => {
      const status = document.querySelector('[role="status"]')
      expect(status).not.toBeNull()
      return status!
    })
    expect(status.textContent!.replace(/\s+/g, ' ').trim()).toBe(message)
  })

  it('keeps a conglomeration’s links in the walk, with no author', async () => {
    await showing({
      conglomeration: true,
      devices: [{ device: DEVICE, head: 'bafy1', at: '2026-12-01T00:00:00.000Z' }],
      children: [
        { name: 'x', ids: ['x1'], parents: ['d1'], contents: [], container: true, childCount: 1, devices: [DEVICE] },
        {
          name: 'f', ids: ['f1'], parents: ['d1'], container: false, childCount: 0, devices: [DEVICE],
          contents: [file('c1', { device: DEVICE })],
        },
      ],
      contents: [],
      mounts: [],
      unresolved: [],
    })
    await vi.waitFor(() => expect(document.querySelector('.conglomeration')).not.toBeNull())
    expect([...document.querySelectorAll<HTMLAnchorElement>('.folders a')].map(pathOf))
    .toEqual([`/people/users/${B}/docs/x/`])
    expect([...document.querySelectorAll<HTMLAnchorElement>('.conglomeration table.files a')].map(pathOf))
    .toEqual([`/people/users/${B}/docs/f/?device=${DEVICE}&content=c1`])
  })
})
