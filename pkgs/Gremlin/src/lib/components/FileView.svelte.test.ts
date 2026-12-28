import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import FileView from './FileView.svelte'
import { relocate } from '#lib/relocations.svelte.js'
import settings from '#lib/settings.svelte.js'
import type { Listing } from '#lib/remotes/listing.remote.js'
import { published } from '#lib/remotes/published.remote.js'

type Listed = (where?: { path: Array<string> }) => Promise<Listing> & { refresh: () => void }

const { listing, searchSpots, renameSpot } = vi.hoisted(() => ({
  listing: vi.fn<Listed>(() => Object.assign(
    Promise.resolve<Listing>({ layers: [1], own: 1, contents: [], children: [] }),
    { refresh: vi.fn() },
  )),
  searchSpots: vi.fn(() => new Promise(() => {})),
  renameSpot: vi.fn(async ({ path, to }: { path: Array<string>, to: string }) => (
    { path: [...path, to] }
  )),
}))

vi.mock('#lib/remotes/listing.remote.js', () => ({ listing }))
vi.mock('#lib/remotes/published.remote.js', () => ({
  published: vi.fn(() => Promise.resolve({
    head: 'bafyH', layers: ['s'], own: null, contents: [], children: [], mounts: [], unresolved: [],
  })),
  publishedVersions: vi.fn(() => Promise.resolve([])),
}))
vi.mock('#lib/remotes/searchSpots.remote.js', () => ({ searchSpots }))
vi.mock('#lib/remotes/renameSpot.remote.js', () => ({ renameSpot }))
vi.mock('#lib/remotes/ranking.remote.js', () => ({
  ranking: vi.fn(() => Object.assign(Promise.resolve([]), { refresh: vi.fn() })),
  place: vi.fn(),
}))
vi.mock('#lib/ipfs.js', () => ({ addFiles: vi.fn() }))

afterEach(() => {
  document.body.innerHTML = ''
})

const browse = () => document.querySelector<HTMLElement>('section#browse')!

describe('FileView', () => {
  it('hides itself, despite its flex layout', async () => {
    await render(FileView, { props: { path: [], me: null, hidden: true } })
    await vi.waitFor(() => expect(browse()).not.toBeNull())
    expect(browse().hidden).toBe(true)
    expect(getComputedStyle(browse()).display).toBe('none')
  })

  it('shows itself by default', async () => {
    await render(FileView, { props: { path: [], me: null } })
    await vi.waitFor(() => expect(browse()).not.toBeNull())
    expect(browse().hidden).toBe(false)
    expect(getComputedStyle(browse()).display).toBe('flex')
  })

  it('passes the query on to its file browser', async () => {
    await render(FileView, { props: { path: [], me: null, query: 'emm' } })
    await vi.waitFor(() => (
      expect(document.querySelector('#search-results')).not.toBeNull()
    ))
  })
})

describe('the breadcrumbs', () => {
  const crumbs = () => [...document.querySelectorAll('#crumbs li')]

  it('offers no rename on any crumb, even when signed in: renames are in an entry’s menu', async () => {
    await render(FileView, { props: { path: ['media', 'book', 'by'], me: '0xme' } })
    await vi.waitFor(() => expect(crumbs()).toHaveLength(4))
    expect(document.querySelector('#crumbs button.rename')).toBeNull()
    expect(document.querySelector('#crumbs [title^="Rename"]')).toBeNull()
  })

  it('follows a relocation that covers its path, & ignores one that doesn’t (FR-016)', async () => {
    await render(FileView, { props: { path: ['a', 'b', 'x'], me: null } })
    await render(FileView, { props: { path: ['a'], me: null } })
    await vi.waitFor(() => expect(crumbs()).toHaveLength(6))
    relocate({ from: ['a', 'b'], to: ['a', 'c'] })
    await vi.waitFor(() => expect(crumbs().map((crumb) => crumb.textContent?.replace('⇨', '').trim()))
    .toEqual(['', 'a/', 'c/', 'x/', '', 'a/']))
  })
})

describe('which side of a Spot the breadcrumbs show', () => {
  const crumbs = () => [...document.querySelectorAll('#crumbs li')]
  const lastCrumb = () => crumbs().at(-1)!
  const facet = () => lastCrumb().querySelector<HTMLElement>('.facet')
  const name = () => lastCrumb().querySelector('span')!.textContent
  const picture = (cid: string) => (
    { id: cid, uuid: cid, cid, type: 'image/png', size: 1, spot: 2, versions: 1 }
  )
  const listed = (found: Listing) => (
    listing.mockImplementation(() => Object.assign(
      Promise.resolve(found), { refresh: vi.fn() },
    ))
  )
  const both = {
    layers: [1], own: 1,
    contents: [picture('bafyCover'), picture('bafyBack')],
    children: [{ name: 'notes', ids: [3], parents: [2], contents: [], container: true, childCount: 1 }],
  }

  beforeEach(() => {
    settings.detailsView = 'icons'
  })

  afterEach(() => {
    listing.mockReset()
    listed({ layers: [1], own: 1, contents: [], children: [] })
  })

  it('keeps a picture’s name & drag while it loads & once it’s broken (022 FR-006)', async () => {
    const { ipfsURLPattern } = settings
    settings.ipfsURLPattern = 'http://127.0.0.9/ipfs/{cid}{path}'
    const decode = HTMLImageElement.prototype.decode
    const { promise: gate, resolve: open } = Promise.withResolvers<void>()
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockImplementation(function(this: HTMLImageElement) {
      return gate.then(() => decode.call(this))
    })
    try {
      listed({ layers: [1], own: 1, contents: [picture('bafyHat')], children: [] })
      await render(FileView, { props: { path: ['a', 'hat'], me: null } })
      const img = await vi.waitFor(() => {
        const found = document.querySelector<HTMLImageElement>('#media img')
        expect(found?.dataset.image).toBe('loading')
        return found!
      })
      const kept = () => ({
        alt: img.alt, draggable: img.getAttribute('draggable'), kind: img.dataset.kind, id: img.dataset.id,
      })
      const loading = kept()
      expect(loading).toEqual({ alt: 'hat', draggable: 'true', kind: 'content', id: 'bafyHat' })
      open()
      await vi.waitFor(() => expect(img.dataset.image).toBe('broken'))
      expect(kept()).toEqual(loading)
    } finally {
      vi.mocked(HTMLImageElement.prototype.decode).mockRestore()
      settings.ipfsURLPattern = ipfsURLPattern
    }
  })

  it('marks no side of a Spot that has no Contents', async () => {
    await render(FileView, { props: { path: ['a'], me: null } })
    await vi.waitFor(() => expect(name()).toBe('a/'))
    expect(lastCrumb().classList.contains('contents')).toBe(false)
    expect(facet()).toBeNull()
  })

  it('shows a leaf’s Contents, & says so on its crumb', async () => {
    listed({ layers: [1], own: 1, contents: [picture('bafyHat')], children: [] })
    await render(FileView, { props: { path: ['a', 'hat'], me: null } })
    await vi.waitFor(() => expect(name()).toBe('hat'))
    expect(lastCrumb().classList.contains('contents')).toBe(true)
    expect(facet()!.tagName).toBe('SPAN')
    expect(facet()!.title).toBe('Showing the Content of “hat”')
    const img = document.querySelector<HTMLImageElement>('#media img')!
    expect(img.dataset.src).toContain('bafyHat')
    expect(img.dataset.image).toBeDefined()
  })

  it('shows what a Spot CONTAINS by default, & offers its Contents', async () => {
    listed(both)
    await render(FileView, { props: { path: ['a'], me: null } })
    await vi.waitFor(() => expect(facet()).not.toBeNull())
    expect(name()).toBe('a/')
    expect(facet()!.getAttribute('aria-pressed')).toBe('false')
    expect(facet()!.textContent).toBe('2')
    expect(facet()!.title).toBe('Show the 2 Contents of “a”')
    expect(document.querySelector('nav.details > ul li')).not.toBeNull()
    expect(document.querySelector('#media')).toBeNull()
  })

  it('switches between the sides from the crumb', async () => {
    listed(both)
    await render(FileView, { props: { path: ['a'], me: null } })
    await vi.waitFor(() => expect(facet()).not.toBeNull())
    facet()!.click()
    await vi.waitFor(() => expect(name()).toBe('a'))
    expect(lastCrumb().classList.contains('contents')).toBe(true)
    expect(facet()!.getAttribute('aria-pressed')).toBe('true')
    await vi.waitFor(() => expect(document.querySelector('[data-screen="C"]')).not.toBeNull())
    expect(document.querySelector('nav.details > ul')).toBeNull()
    facet()!.click()
    await vi.waitFor(() => expect(name()).toBe('a/'))
    expect(document.querySelector('[data-screen="A"]')).not.toBeNull()
  })

  it('opens on the Contents when asked', async () => {
    listed(both)
    await render(FileView, { props: { path: ['a'], view: { screen: 'contents' }, me: null } })
    await vi.waitFor(() => expect(name()).toBe('a'))
    expect(facet()!.getAttribute('aria-pressed')).toBe('true')
  })

  it('opens a leaf’s crumb on its best Content (US1)', async () => {
    listing.mockImplementation((where) => Object.assign(
      Promise.resolve<Listing>(
        where!.path.join('/') === 'a/hat'
        ? { layers: [2], own: 2, contents: [picture('bafyHat')], children: [] }
        : { layers: [3], own: 3, contents: [], children: [] }
      ),
      { refresh: vi.fn() },
    ))
    await render(FileView, { props: { path: ['a', 'hat', 'x'], me: null } })
    await vi.waitFor(() => expect(name()).toBe('x/'))
    crumbs()[2].querySelector('a')!.click()
    await vi.waitFor(() => expect(name()).toBe('hat'))
    await vi.waitFor(() => expect(document.querySelector('[data-screen="B"]')).not.toBeNull())
  })

  it('goes back to what a Spot CONTAINS when climbing the crumbs', async () => {
    listed(both)
    await render(FileView, { props: { path: ['a', 'b'], view: { screen: 'contents' }, me: null } })
    await vi.waitFor(() => expect(name()).toBe('b'))
    crumbs()[1].querySelector('a')!.click()
    await vi.waitFor(() => expect(crumbs()).toHaveLength(2))
    await vi.waitFor(() => expect(name()).toBe('a/'))
    expect(facet()!.getAttribute('aria-pressed')).toBe('false')
  })
})

describe('a published FileView (US2)', () => {
  const author = `0x${'a1'.repeat(20)}`
  const device = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
  const links = () => [...document.querySelectorAll<HTMLAnchorElement>('#crumbs a')]
  const shown = async (me: string | null = null) => {
    await render(FileView, { props: { path: ['docs', 'notes'], me, published: { author, device } } })
    await vi.waitFor(() => expect(links()).toHaveLength(4))
  }

  it('keeps the author & device in its crumbs’ links, after the user’s own root', async () => {
    await shown()
    for(const { href } of links().slice(1)) {
      expect(new URL(href).search).toBe(`?author=${author}&device=${device}`)
    }
    expect(document.querySelectorAll('#crumbs .rename, #crumbs [draggable="true"]')).toHaveLength(0)
    expect(listing).not.toHaveBeenCalled()
  })

  it('starts at two roots: the user’s own, then the author’s (US2)', async () => {
    const me = `0x${'c3'.repeat(20)}`
    await shown(me)
    const [own, theirs] = links()
    expect(`${new URL(own.href).pathname}${new URL(own.href).search}`).toBe('/')
    expect(own.title).toBe(`Your root: ${me}`)
    expect(own.querySelector('img')).not.toBeNull()
    expect(`${new URL(theirs.href).pathname}${new URL(theirs.href).search}`).toBe(`/?author=${author}&device=${device}`)
    expect(theirs.title).toBe(`${author} on ${device}`)
    expect(theirs.querySelector('img')).not.toBeNull()
    expect(theirs.querySelector('.author')!.textContent).toBe('0xA1A1…a1a1')
  })

  it('pictures each root by the image its tree holds at its root, or else as a root', async () => {
    const face = { id: 9, uuid: 'face', cid: 'bafyFace', type: 'image/png', size: 1, spot: 1, versions: 1 }
    const before = listing.getMockImplementation()!
    listing.mockImplementation((where) => {
      const listed: Listing = { layers: [1], own: 1, contents: where?.path.length === 0 ? [face] : [], children: [] }
      return Object.assign(Promise.resolve(listed), { refresh: vi.fn(), current: listed })
    })
    // The user’s own picture never arrives, so it stays loading.
    const decode = HTMLImageElement.prototype.decode
    vi.spyOn(HTMLImageElement.prototype, 'decode').mockImplementation(function(this: HTMLImageElement) {
      return /bafyface/i.test(this.src) ? new Promise(() => {}) : decode.call(this)
    })
    try {
      await shown(`0x${'c3'.repeat(20)}`)
      const [own, theirs] = links().map((link) => link.querySelector('img')!)
      await vi.waitFor(() => expect(own.dataset.src).toContain('bafyFace'))
      expect(listing).toHaveBeenCalledWith({ path: [] })
      expect(own.classList.contains('picture')).toBe(true)
      const asked = `?author=${author}&device=${device}`
      expect(new URL(theirs.dataset.src!, location.href).pathname).toBe(`/api/picture/users/${encodeURIComponent(asked)}`)
      // The author has published no picture: their root falls back to a root’s icon, drawn square.
      await vi.waitFor(() => expect(theirs.dataset.image).toBe('fallback'))
      expect(theirs.getAttribute('src')).toContain('root')
      expect(getComputedStyle(theirs).borderRadius).toBe('0px')
      expect(own.dataset.image).toBe('loading')
      expect(getComputedStyle(own).borderRadius).toBe('50%')
    } finally {
      vi.mocked(HTMLImageElement.prototype.decode).mockRestore()
      listing.mockImplementation(before)
    }
  })
})

describe('a path through a users list', () => {
  const answering = (answer: (path: Array<string>) => Listing) => (
    listing.mockImplementation((where) => Object.assign(
      Promise.resolve(answer(where?.path ?? [])), { refresh: vi.fn() },
    ))
  )
  const PERSON = `0x${'b2'.repeat(20)}`
  const empty = { layers: [], own: null, contents: [], children: [] }
  const before = listing.getMockImplementation()!

  beforeEach(() => {
    vi.mocked(published).mockClear()
    answering((path) => (
      path.length > 1 ? { ...empty, walks: true } : {
        ...empty, layers: [1], own: 1, script: 'users',
        children: [{ name: PERSON, ids: [], parents: [], contents: [], container: true, childCount: 0, by: 'users' }],
      }
    ))
  })

  afterEach(() => {
    listing.mockImplementation(before)
  })

  it('reads the tree it leads into as published, read-only', async () => {
    await render(FileView, { props: { path: ['users', PERSON, 'docs'], me: '0xme' } })
    await vi.waitFor(() => expect(published).toHaveBeenCalledWith({ path: ['users', PERSON, 'docs'] }))
    await vi.waitFor(() => expect(document.querySelectorAll('#crumbs li')).toHaveLength(4))
    expect(document.querySelector('menu.context')).toBeNull()
  })

  it('goes from the list into a tree, & back', async () => {
    await render(FileView, { props: { path: ['users'], me: '0xme' } })
    const link = await vi.waitFor(() => {
      const found = document.querySelector<HTMLAnchorElement>(`#files a[title="${PERSON}"]`)
      expect(found).not.toBeNull()
      return found!
    })
    expect(published).not.toHaveBeenCalled()
    expect(document.querySelector('menu.context')).not.toBeNull()
    link.click()
    await vi.waitFor(() => expect(document.querySelector('menu.context')).toBeNull())
    expect(published).toHaveBeenCalledWith({ path: ['users', PERSON] })
    document.querySelectorAll<HTMLAnchorElement>('#crumbs li a')[1].click()
    await vi.waitFor(() => expect(document.querySelector('menu.context')).not.toBeNull())
  })
})
