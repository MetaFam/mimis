import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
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

describe('names in the breadcrumbs', () => {
  it.each(['100%', 'a%41', 'a?b#c&d', '𝕏 é', 'https:'])('shows %j as it is, & links to it (023 R9)', async (name) => {
    await render(FileView, { props: { path: [name], me: null } })
    await vi.waitFor(() => (
      expect(document.querySelector('#crumbs li:last-child a span')?.textContent).toBe(`${name}/`)
    ))
    const crumb = document.querySelector<HTMLAnchorElement>('#crumbs li:last-child a')!
    expect(crumb.title).toBe(name)
    expect(crumb.getAttribute('href')).toBe(`/${encodeURIComponent(name)}/`)
  })
})

describe('editing the breadcrumbs (023 US1)', () => {
  const DEVICE = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
  const AUTHOR = `0x${'a1'.repeat(20)}`
  const file = { id: 'c1', uuid: 'c1', cid: 'bafyHat', type: 'text/plain', size: 1, spot: 2, versions: 1 }
  const child = { name: 'notes', ids: [3], parents: [2], contents: [], container: true, childCount: 1 }
  const listed = (found: Partial<Listing>) => (
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [1], own: 1, contents: [], children: [], ...found }),
      { refresh: vi.fn() },
    ))
  )
  const pane = (idx = 0) => document.querySelectorAll<HTMLElement>('section#browse')[idx]
  const bar = (idx = 0) => pane(idx)?.querySelector<HTMLElement>('#crumbs ol')
  const input = (idx = 0) => pane(idx)?.querySelector<HTMLInputElement>('#crumbs input')
  const names = (idx = 0) => (
    [...pane(idx).querySelectorAll('#crumbs li a')].slice(1).map(({ textContent }) => textContent!.trim())
  )
  const opened = async (idx = 0) => {
    await vi.waitFor(() => expect(bar(idx)).toBeTruthy())
    bar(idx)!.click()
    return vi.waitFor(() => {
      expect(input(idx)).toBeTruthy()
      return input(idx)!
    })
  }
  const shown = (props: Record<string, unknown>) => render(FileView, { props: { me: null, ...props } })

  beforeEach(() => {
    listing.mockClear()
    vi.mocked(published).mockClear()
    listed({})
  })

  it.each([
    [['docs', 'notes'], '/docs/notes/'],
    [[], '/'],
    [['100%', '𝕏 é'], '/100%/𝕏 é/'],
  ])('turns the bar at %j into an input holding %j', async (path, text) => {
    await shown({ path })
    expect((await opened()).value).toBe(text)
    expect(bar()).toBeNull()
  })

  it('puts no “/” after a leaf, or a Spot showing its own Contents', async () => {
    listed({ contents: [file] })
    const { unmount } = await shown({ path: ['docs', 'hat'] })
    expect((await opened()).value).toBe('/docs/hat')
    await unmount()
    listed({ contents: [file], children: [child] })
    await shown({ path: ['docs'], view: { screen: 'contents' } })
    expect((await opened()).value).toBe('/docs')
  })

  it('holds the whole of a name the crumbs shorten', async () => {
    const name = `?author=${AUTHOR}&device=${DEVICE}`
    await shown({ path: ['users', name] })
    expect((await opened()).value).toBe(`/users/${name}/`)
  })

  it.each([
    ['a crumb’s link', 'a'],
    ['a crumb’s ⇨', 'button:not(.facet)'],
    ['a crumb’s facet', '.facet'],
    ['a crumb itself', null],
  ])('stays as crumbs on a click on %s (FR-003)', async (_, part) => {
    listed({ contents: [file], children: [child] })
    await shown({ path: ['docs'] })
    const crumb = await vi.waitFor(() => {
      const found = pane().querySelector<HTMLElement>('#crumbs li:last-child')
      expect(found?.querySelector('.facet')).toBeTruthy()
      return found!
    })
    ;(part ? crumb.querySelector<HTMLElement>(part)! : crumb).click()
    await new Promise((done) => setTimeout(done, 50))
    expect(input()).toBeNull()
    expect(bar()).toBeTruthy()
  })

  it('stays as crumbs on a right-click', async () => {
    await shown({ path: ['docs'] })
    await vi.waitFor(() => expect(bar()).toBeTruthy())
    await userEvent.click(bar()!, { button: 'right', position: { x: bar()!.clientWidth - 5, y: 5 } })
    await new Promise((done) => setTimeout(done, 50))
    expect(input()).toBeNull()
  })

  it('goes where Enter says, showing what’s in it', async () => {
    listed({ contents: [file], children: [child] })
    await shown({ path: ['docs'], view: { screen: 'contents' } })
    await userEvent.fill(await opened(), '/media/book')
    await userEvent.keyboard('{Enter}')
    await vi.waitFor(() => expect(names()).toEqual(['media/', 'book/']))
    expect(input()).toBeNull()
    expect(listing).toHaveBeenCalledWith({ path: ['media', 'book'] })
    expect(document.querySelector('[data-screen="A"]')).not.toBeNull()
  })

  it('leaves a Spot’s Contents showing when Enter changes nothing (SC-005)', async () => {
    listed({ contents: [file], children: [child] })
    await shown({ path: ['docs'], view: { screen: 'contents' } })
    await opened()
    await userEvent.keyboard('{Enter}')
    await vi.waitFor(() => expect(names()).toEqual(['docs']))
    expect(document.querySelector('[data-screen="C"]')).not.toBeNull()
  })

  it('goes back to crumbs on Escape, going nowhere', async () => {
    await shown({ path: ['docs'] })
    await userEvent.fill(await opened(), '/media')
    // Once for any suggestions, & once for the input.
    await userEvent.keyboard('{Escape}{Escape}')
    await vi.waitFor(() => expect(names()).toEqual(['docs/']))
  })

  it('goes back to crumbs when the pane moves, & stays so when it moves back', async () => {
    await shown({ path: ['a', 'b'] })
    await opened()
    relocate({ from: ['a', 'b'], to: ['a', 'c'] })
    await vi.waitFor(() => expect(names()).toEqual(['a/', 'c/']))
    relocate({ from: ['a', 'c'], to: ['a', 'b'] })
    await vi.waitFor(() => expect(names()).toEqual(['a/', 'b/']))
    expect(input()).toBeNull()
  })

  it('stays in a published tree', async () => {
    await shown({ path: ['docs'], published: { author: AUTHOR, device: DEVICE } })
    await userEvent.fill(await opened(), '/docs/notes')
    await userEvent.keyboard('{Enter}')
    await vi.waitFor(() => (
      expect(published).toHaveBeenCalledWith({ author: AUTHOR, device: DEVICE, path: ['docs', 'notes'] })
    ))
    await vi.waitFor(() => expect(bar()).toBeTruthy())
    expect(listing).not.toHaveBeenCalled()
  })

  it('moves only its own pane', async () => {
    await shown({ path: ['a'] })
    await shown({ path: ['b'] })
    await userEvent.fill(await opened(1), '/c')
    expect(names(0)).toEqual(['a/'])
    await userEvent.keyboard('{Enter}')
    await vi.waitFor(() => expect(names(1)).toEqual(['c/']))
    expect(names(0)).toEqual(['a/'])
  })

  it('goes to a name with a “%”', async () => {
    await shown({ path: [] })
    await userEvent.fill(await opened(), '/100%/')
    await userEvent.keyboard('{Enter}')
    await vi.waitFor(() => expect(names()).toEqual(['100%/']))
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
