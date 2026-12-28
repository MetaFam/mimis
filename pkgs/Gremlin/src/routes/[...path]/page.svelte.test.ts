import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from 'vitest-browser-svelte'
import { userEvent } from 'vitest/browser'
import { flushSync } from 'svelte'
import { error } from '@sveltejs/kit'
import type { Listing } from '#lib/remotes/listing.remote.js'

const { listing, searchSpots, receiveUpdate, moved, published, myDevice, pending, changes, state } = vi.hoisted(() => {
  const changes = { staged: 1, unstaged: 0 }
  const spots = (count: number) => Array.from({ length: count }, (_, idx) => ({ path: [`p${idx}`] }))
  return {
  changes,
  pending: vi.fn(() => {
    const now = { staged: spots(changes.staged), unstaged: spots(changes.unstaged) }
    return Object.assign(Promise.resolve(now), { refresh: vi.fn(async () => {}) })
  }),
  state: { page: { params: { path: 'a' }, url: new URL('http://localhost/a/') } },
  published: vi.fn<(where: { author: string, device?: string, path: Array<string> }) => Promise<unknown>>(() => Promise.resolve({
    head: 'bafyHead',
    layers: ['s1'],
    own: null,
    contents: [],
    children: [{ name: 'readme', ids: ['s2'], parents: ['s1'], contents: [], container: false, childCount: 0 }],
    mounts: [],
    unresolved: [],
  })),
  myDevice: vi.fn(() => Promise.resolve({ device: '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', published: true })),
  moved: { count: 0 },
  receiveUpdate: vi.fn(),
  listing: vi.fn<(where?: { path: Array<string> }) => Promise<Listing> & { refresh: () => void }>(() => Object.assign(
    Promise.resolve<Listing>({ layers: [1], own: 1, contents: [], children: [] }),
    { refresh: vi.fn() },
  )),
  searchSpots: vi.fn(() => Promise.resolve({
    results: [
      { id: 2, names: ['b', 'emma'], thumb: null, types: [] },
      { id: 3, names: ['b', 'c', 'gemma'], thumb: null, types: [] },
    ],
    more: false,
  })),
}
})

vi.mock('#lib/components/SIWE.svelte', () => import('#lib/components/SIWE.stub.svelte'))
vi.mock('#lib/remotes/listing.remote.js', () => ({ listing }))
vi.mock('#lib/remotes/published.remote.js', () => ({ published, publishedVersions: vi.fn(() => Promise.resolve([])) }))
vi.mock('#lib/remotes/addUsersList.remote.js', () => ({ addUsersList: vi.fn() }))
vi.mock('#lib/remotes/myDevice.remote.js', () => ({ myDevice }))
vi.mock('#lib/remotes/searchSpots.remote.js', () => ({ searchSpots }))
vi.mock('#lib/remotes/receiveUpdate.remote.js', () => ({ receiveUpdate }))
vi.mock('#lib/remotes/pending.remote.js', () => ({ pending }))
vi.mock('#lib/remotes/notices.remote.js', () => ({
  notices: vi.fn(() => Object.assign(
    Promise.resolve(Array.from({ length: moved.count }, (_, idx) => ({
      mount: `m${idx}`, uuid: `u${idx}`, name: `n${idx}`, from: [], to: ['old'], ownerPath: ['old'], owner: '0xs',
    }))),
    { refresh: vi.fn() },
  )),
}))
vi.mock('#lib/remotes/resolveMount.remote.js', () => ({
  removeMount: vi.fn(), followMount: vi.fn(), keepMount: vi.fn(),
}))
vi.mock('#lib/components/PublishDialog.svelte', () => import('./PublishDialog.stub.svelte'))
vi.mock('#lib/janus2CSV.js', () => ({ graphToCSV: vi.fn() }))
vi.mock('#lib/ipfs.js', () => ({ addFiles: vi.fn(), kuboUpload: vi.fn() }))
vi.mock('#lib/remotes/ranking.remote.js', () => ({
  ranking: vi.fn(() => Object.assign(Promise.reject(new Error('Unranked.')), { refresh: vi.fn() })),
  place: vi.fn(),
}))
vi.mock('#lib/remotes/versions.remote.js', () => ({
  versions: vi.fn(() => Promise.resolve([
    { cid: 'bafyh2', size: 1, createdAt: '2026-11-02T00:00:00.000Z', published: false, current: true, authors: ['0xa'] },
    { cid: 'bafyOld', size: 1, createdAt: '2026-11-01T00:00:00.000Z', published: true, current: false, authors: ['0xa'] },
  ])),
}))
vi.mock('$app/navigation', () => ({ goto: vi.fn(), afterNavigate: vi.fn(), refreshAll: vi.fn(async () => {}) }))
vi.mock('$app/state', () => state)

const Page = (await import('./+page.svelte')).default
const Bounded = (await import('./Bounded.stub.svelte')).default
const { wallet: session } = await import('#lib/components/SIWE.stub.svelte')

const field = () => (
  document.querySelector<HTMLInputElement>('#actions input[type="search"]')!
)
const panes = () => [...document.querySelectorAll<HTMLElement>('section#browse')]
const crumbs = (pane: HTMLElement) => pane.querySelectorAll('#crumbs ol > li').length
const results = () => document.querySelector('#search-results')
const dualPanes = () => [...document.querySelectorAll<HTMLInputElement>(
  '#actions input[type="checkbox"]',
)].find((box) => box.parentElement?.textContent?.includes('Dual Panes'))!

const type = (text: string) => {
  field().value = text
  field().dispatchEvent(new Event('input', { bubbles: true }))
  flushSync()
}

const toggleDualPanes = () => {
  dualPanes().click()
  flushSync()
}

/** Moves the second pane to the root through its own breadcrumbs. */
const moveSecondPaneToRoot = async () => {
  panes()[1].querySelector<HTMLAnchorElement>('#crumbs ol > li a')!.click()
  flushSync()
  await vi.waitFor(() => expect(crumbs(panes()[1])).toBe(1))
}

beforeEach(async () => {
  Object.assign(session, { me: '0xabc', mounted: 0, opened: 0 })
  await render(Page)
  // The first render waits on the listing, so it lands a tick later.
  await vi.waitFor(() => expect(field()).not.toBeNull())
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('the actions menu', () => {
  it('offers to add a users list, opening its dialog', async () => {
    const button = [...document.querySelectorAll<HTMLButtonElement>('#actions button')]
    .find(({ textContent }) => textContent?.trim() === 'Add Users List')!
    await vi.waitFor(() => expect(button.disabled).toBe(false))
    button.click()
    await vi.waitFor(() => expect(document.querySelector<HTMLDialogElement>('dialog#add-users')!.open).toBe(true))
  })
})

describe('the welcome view (US1)', () => {
  it('shows in place of a 401, before SvelteKit’s route boundary shows the error', async () => {
    document.body.innerHTML = ''
    session.me = null
    const resolving = listing.getMockImplementation()!
    listing.mockImplementation(() => Object.assign(
      Promise.reject(error(401, 'Unauthorized: No valid session cookie or bearer token found.')),
      { refresh: vi.fn() },
    ))
    try {
      await render(Bounded)
      await vi.waitFor(() => expect(document.querySelector('.welcome')).not.toBeNull())
      expect(document.body.textContent).not.toMatch(/Unauthorized/)
      expect(document.querySelector('.route-error')).toBeNull()
    } finally {
      listing.mockImplementation(resolving)
    }
  })

  it('never shows with a session (FR-006)', async () => {
    document.body.innerHTML = ''
    await render(Bounded)
    await vi.waitFor(() => expect(field()).not.toBeNull())
    expect(document.querySelector('.welcome')).toBeNull()
  })
})

describe('searching from the actions menu', () => {
  it('shows results in the first pane as you type, without submitting', async () => {
    type('emm')
    await vi.waitFor(() => expect(panes()[0].querySelector('#search-results')).not.toBeNull())
  })

  it('keeps the results when the actions menu closes', async () => {
    const actions = document.getElementById('actions')!
    actions.showPopover()
    type('emm')
    actions.hidePopover()
    flushSync()
    await vi.waitFor(() => expect(results()).not.toBeNull())
  })

  it('suspends the split while searching, then restores both panes', async () => {
    toggleDualPanes()
    await vi.waitFor(() => expect(panes()).toHaveLength(2))
    await moveSecondPaneToRoot()
    type('emm')
    expect(panes()[1].hidden).toBe(true)
    expect(getComputedStyle(panes()[1]).display).toBe('none')
    type('')
    // Leaving the search re-awaits the listing, & Svelte holds the
    // whole update, this pane’s `hidden` included, until it settles.
    await vi.waitFor(() => expect(panes()[1].hidden).toBe(false))
    expect(crumbs(panes()[1])).toBe(1)
    expect(crumbs(panes()[0])).toBe(2)
  })

  it('applies a Dual Panes change made while searching once the search ends', async () => {
    toggleDualPanes()
    await vi.waitFor(() => expect(panes()).toHaveLength(2))
    type('emm')
    toggleDualPanes()
    type('')
    expect(panes()).toHaveLength(1)
  })
})

describe('going to a result from the keyboard', () => {
  it('reaches the results from the search field & opens one with Enter', async () => {
    toggleDualPanes()
    await vi.waitFor(() => expect(panes()).toHaveLength(2))
    await moveSecondPaneToRoot()
    const actions = document.getElementById('actions')!
    actions.showPopover()
    field().focus()
    type('emm')
    await vi.waitFor(() => (
      expect(document.querySelector('#search-results a')).not.toBeNull()
    ))
    await userEvent.keyboard('{ArrowDown}')
    expect(document.activeElement)
    .toBe(document.querySelector('#search-results a'))
    await userEvent.keyboard('{Enter}')
    flushSync()
    expect(actions.matches(':popover-open')).toBe(false)
    expect(field().value).toBe('')
    await vi.waitFor(() => expect(crumbs(panes()[0])).toBe(4))
    expect(panes()[1].hidden).toBe(false)
    expect(crumbs(panes()[1])).toBe(1)
  })
})

describe('the actions menu', () => {
  const item = (name: string) => (
    [...document.querySelectorAll<HTMLButtonElement>('#actions button')]
    .find((button) => button.textContent?.trim() === name)
  )

  it('opens the publish dialog from “Publish…”', () => {
    const publish = item('Publish…')!
    expect(publish.getAttribute('commandfor')).toBe('publish')
    expect(publish.getAttribute('command')).toBe('show-modal')
    expect(publish.disabled).toBe(false)
    expect(document.querySelector('dialog#publish')).not.toBeNull()
  })

  it('no longer exports to CAR or CBOR-DAG', () => {
    expect(item('Export to CAR')).toBeUndefined()
    expect(item('Export to CBOR-DAG')).toBeUndefined()
    expect(item('Export to CSV')).toBeDefined()
  })

  it('disables “Publish…” with nothing to publish', async () => {
    document.body.innerHTML = ''
    Object.assign(changes, { staged: 0, unstaged: 0 })
    try {
      await render(Page)
      await vi.waitFor(() => expect(item('Publish…')!.disabled).toBe(true))
      expect(item('Add Directory')!.disabled).toBe(false)
    } finally {
      Object.assign(changes, { staged: 1, unstaged: 0 })
    }
  })

  it('offers “Publish…” for unstaged changes too', async () => {
    document.body.innerHTML = ''
    Object.assign(changes, { staged: 0, unstaged: 2 })
    try {
      await render(Page)
      await vi.waitFor(() => expect(item('Publish…')!.disabled).toBe(false))
    } finally {
      Object.assign(changes, { staged: 1, unstaged: 0 })
    }
  })

  it('offers “Publish…” once entries are added after the page loads', async () => {
    document.body.innerHTML = ''
    Object.assign(changes, { staged: 0, unstaged: 0 })
    try {
      await render(Page)
      await vi.waitFor(() => expect(item('Publish…')!.disabled).toBe(true))
      changes.unstaged = 1
      document.querySelector<HTMLElement>('#actions')!.showPopover()
      await vi.waitFor(() => expect(item('Publish…')!.disabled).toBe(false))
    } finally {
      Object.assign(changes, { staged: 1, unstaged: 0 })
    }
  })

  it('offers “Publish…” when what’s pending can’t be read', async () => {
    document.body.innerHTML = ''
    pending.mockImplementationOnce(() => Object.assign(
      Promise.reject(new Error('Pending: down')), { refresh: vi.fn(async () => {}) },
    ))
    Object.assign(changes, { staged: 0, unstaged: 0 })
    try {
      await render(Page)
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(item('Publish…')!.disabled).toBe(false)
    } finally {
      Object.assign(changes, { staged: 1, unstaged: 0 })
    }
  })

  it('disables “Publish…” without a session', async () => {
    document.body.innerHTML = ''
    session.me = null
    try {
      await render(Page)
      await vi.waitFor(() => expect(item('Publish…')!.disabled).toBe(true))
    } finally {
      session.me = '0xabc'
    }
  })
})

describe('recording an Update', () => {
  const submit = (cid: string) => {
    const input = document.querySelector<HTMLInputElement>('input[aria-label="Update CID"]')!
    input.value = cid
    input.form!.requestSubmit()
  }
  const logged = () => (
    [...document.querySelectorAll('dialog#logs li')].map((li) => li.textContent)
  )

  it('records it & logs who it’s from', async () => {
    receiveUpdate.mockResolvedValue({ recorded: true, author: '0xa11', device: 'd7', sequence: 4 })
    submit('bafyupdate')
    await vi.waitFor(() => expect(logged()).toEqual(['Recorded Update 4 from 0xa11 (device d7).']))
    expect(receiveUpdate).toHaveBeenCalledWith({ cid: 'bafyupdate' })
  })

  it('says when it was already recorded', async () => {
    receiveUpdate.mockResolvedValue({ recorded: false, author: '0xa11', device: 'd7', sequence: 4 })
    submit('bafyupdate')
    await vi.waitFor(() => expect(logged()).toEqual(['Already recorded.']))
  })

  it('shows a received device as text, never as markup', async () => {
    const device = '<img src="x" onerror="globalThis.pwned = true">'
    receiveUpdate.mockResolvedValue({ recorded: true, author: '0xa11', device, sequence: 1 })
    submit('bafyupdate')
    await vi.waitFor(() => expect(logged()).toEqual([`Recorded Update 1 from 0xa11 (device ${device}).`]))
    expect(document.querySelector('dialog#logs img')).toBeNull()
  })

  it('sends a failure to the error dialog', async () => {
    receiveUpdate.mockImplementation(async () => error(400, '“x” isn’t a CID.'))
    submit('x')
    await vi.waitFor(() => expect(
      [...document.querySelectorAll('dialog p')].map((p) => p.textContent)
    ).toContain('“x” isn’t a CID.'))
  })
})

describe('moved links (FR-022)', () => {
  const action = () => (
    [...document.querySelectorAll<HTMLButtonElement>('#actions button')]
    .find((button) => button.textContent?.includes('Moved links'))
  )

  afterEach(() => {
    moved.count = 0
  })

  it('offers no action when no link has moved', async () => {
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(action()).toBeUndefined()
  })

  it('counts the moved links, & opens their notices', async () => {
    document.body.innerHTML = ''
    moved.count = 2
    await render(Page)
    await vi.waitFor(() => expect(action()?.textContent?.trim()).toBe('Moved links (2)'))
    action()!.click()
    await vi.waitFor(() => (
      expect(document.querySelectorAll('dialog[open] li.notice')).toHaveLength(2)
    ))
  })
})

describe('the side of a Spot in the address', () => {
  it('asks for the Contents in the query', async () => {
    const { goto } = await import('$app/navigation')
    vi.mocked(goto).mockClear()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve({
        layers: [1], own: 1,
        contents: [{ id: 'c', uuid: 'c', cid: 'bafyC', type: 'image/png', size: 1, spot: 2, versions: 1 }],
        children: [{ name: 'b', ids: [3], parents: [2], contents: [], container: true, childCount: 1 }],
      }),
      { refresh: vi.fn() },
    ))
    document.body.innerHTML = ''
    await render(Page)
    const facet = () => panes()[0].querySelector<HTMLButtonElement>('#crumbs button.facet')
    await vi.waitFor(() => expect(facet()).not.toBeNull())
    facet()!.click()
    await vi.waitFor(() => expect(goto).toHaveBeenLastCalledWith('/a/?contents', { reset: false }))
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve({ layers: [1], own: 1, contents: [], children: [] }),
      { refresh: vi.fn() },
    ))
  })
})

describe('addresses (US5)', () => {
  const file = (uuid: string) => (
    { id: uuid, uuid, cid: `bafy${uuid}`, type: 'image/png', size: 1, spot: 2, versions: 2 }
  )
  const screenIn = (pane = 0) => (
    panes()[pane]?.querySelector('[data-screen]')?.getAttribute('data-screen')
  )
  const at = async (address: string) => {
    const { page } = await import('$app/state')
    const url = new URL(address, 'http://localhost')
    Object.assign(page, { url, params: { path: url.pathname.slice(1) } })
    document.body.innerHTML = ''
    await render(Page)
  }

  beforeEach(() => {
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [2], own: 2, contents: [file('h1'), file('h2')], children: [] }),
      { refresh: vi.fn() },
    ))
  })

  afterEach(async () => {
    const { page } = await import('$app/state')
    Object.assign(page, { url: new URL('http://localhost/a/'), params: { path: 'a' } })
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [1], own: 1, contents: [], children: [] }),
      { refresh: vi.fn() },
    ))
  })

  it.each([
    ['/a/hat/', 'B'],
    ['/a/hat/?contents', 'C'],
    ['/a/hat/?content=h2', 'D'],
    ['/a/hat/?content=h2&version=bafyOld', 'D'],
    ['/a/hat/?versions=h1', 'E'],
  ])('opens %s on %s (SC-004)', async (address, expected) => {
    await at(address)
    await vi.waitFor(() => expect(screenIn()).toBe(expected))
  })

  it('reads names with reserved characters back from the address, & writes them into it encoded', async () => {
    const { afterNavigate, goto } = await import('$app/navigation')
    await at('/a/')
    const [arrived] = vi.mocked(afterNavigate).mock.lastCall!
    vi.mocked(goto).mockClear()
    listing.mockClear()
    arrived({ to: { url: new URL('http://localhost/a%26b/%3Fdevice%3D1/') } } as Parameters<typeof arrived>[0])
    await vi.waitFor(() => expect(listing).toHaveBeenCalledWith({ path: ['a&b', '?device=1'] }))
    await vi.waitFor(() => expect(goto).toHaveBeenLastCalledWith('/a%26b/%3Fdevice%3D1/', { reset: false }))
  })

  it('marks an older version asked for by its address', async () => {
    await at('/a/hat/?content=h2&version=bafyOld')
    await vi.waitFor(() => expect(panes()[0].querySelector('[data-screen="D"] .older')).not.toBeNull())
    expect(panes()[0].querySelector<HTMLImageElement>('[data-screen="D"] img')!.dataset.src).toContain('bafyOld')
  })

  it('makes each screen change its own history entry', async () => {
    const { goto } = await import('$app/navigation')
    await at('/a/hat/')
    vi.mocked(goto).mockClear()
    const link = await vi.waitFor(() => {
      const found = panes()[0].querySelector<HTMLAnchorElement>('[data-screen="B"] a')
      expect(found).not.toBeNull()
      return found!
    })
    link.click()
    await vi.waitFor(() => expect(goto).toHaveBeenLastCalledWith('/a/hat/?contents', { reset: false }))
    const row = await vi.waitFor(() => {
      const found = panes()[0].querySelectorAll<HTMLAnchorElement>('[data-screen="C"] .choices tbody tr a')
      expect(found.length).toBeGreaterThan(0)
      return found
    })
    row[row.length - 1].click()
    await vi.waitFor(() => expect(goto).toHaveBeenLastCalledWith('/a/hat/?content=h2', { reset: false }))
    for(const [, options] of vi.mocked(goto).mock.calls) {
      expect(options).not.toHaveProperty('replaceState')
    }
  })

  it('restores each screen going back & forward', async () => {
    const { afterNavigate } = await import('$app/navigation')
    vi.mocked(afterNavigate).mockClear()
    await at('/a/hat/?content=h2')
    await vi.waitFor(() => expect(screenIn()).toBe('D'))
    const [[navigated]] = vi.mocked(afterNavigate).mock.calls
    const to = (address: string) => (
      navigated({ to: { url: new URL(address, 'http://localhost') } } as never)
    )
    to('/a/hat/?contents')
    await vi.waitFor(() => expect(screenIn()).toBe('C'))
    to('/a/hat/')
    await vi.waitFor(() => expect(screenIn()).toBe('B'))
    to('/a/hat/?content=h2')
    await vi.waitFor(() => expect(screenIn()).toBe('D'))
  })

  it('opens a folder’s own best at ?best, & its listing going back (FR-005)', async () => {
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({
        layers: [2], own: 2,
        contents: [file('a1')],
        children: [{ name: 'prints', ids: [3], parents: [2], contents: [], container: true, childCount: 1 }],
      }),
      { refresh: vi.fn() },
    ))
    const { afterNavigate } = await import('$app/navigation')
    vi.mocked(afterNavigate).mockClear()
    await at('/art/?best')
    await vi.waitFor(() => expect(screenIn()).toBe('B'))
    const [[navigated]] = vi.mocked(afterNavigate).mock.calls
    const to = (address: string) => (
      navigated({ to: { url: new URL(address, 'http://localhost') } } as never)
    )
    to('/art/')
    await vi.waitFor(() => expect(screenIn()).toBe('A'))
    expect(panes()[0].querySelector('[data-screen="A"] > :first-child')!.classList.contains('own')).toBe(true)
    to('/art/?best')
    await vi.waitFor(() => expect(screenIn()).toBe('B'))
  })

  it.each([
    ['a Content that’s gone', '/a/hat/?content=gone', 'gone'],
    ['a version the Content doesn’t have', '/a/hat/?content=h2&version=bafyNope', 'bafyNope'],
  ])('falls back to the Contents, saying so, for %s (FR-016)', async (_, address, named) => {
    await at(address)
    await vi.waitFor(() => expect(screenIn()).toBe('C'))
    expect(panes()[0].querySelector('[role="status"]')!.textContent).toContain(named)
  })

  it('moves the second pane’s screen without touching the first’s, or the address', async () => {
    const { goto } = await import('$app/navigation')
    await at('/a/hat/')
    await vi.waitFor(() => expect(screenIn()).toBe('B'))
    toggleDualPanes()
    await vi.waitFor(() => expect(screenIn(1)).toBe('B'))
    vi.mocked(goto).mockClear()
    panes()[1].querySelector<HTMLAnchorElement>('[data-screen="B"] a')!.click()
    await vi.waitFor(() => expect(screenIn(1)).toBe('C'))
    expect(screenIn()).toBe('B')
    expect(goto).not.toHaveBeenCalled()
  })
})

const AUTHOR = `0x${'a1'.repeat(20)}`
const DEVICE = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
const action = (name: string) => (
  [...document.querySelectorAll<HTMLButtonElement>('#actions button')]
  .find((button) => button.textContent?.trim() === name)
)
/** Renders `Page`, or `Component`, afresh at `url`. */
const at = async (url: string, Component: Parameters<typeof render>[0] = Page) => {
  cleanup()
  document.body.innerHTML = ''
  const parsed = new URL(url, 'http://localhost')
  state.page.url = parsed
  state.page.params.path = decodeURI(parsed.pathname).replace(/^\/|\/$/g, '')
  published.mockClear()
  listing.mockClear()
  await render(Component)
}
const navigation = async () => vi.mocked(await import('$app/navigation'))
/** Changes the signed-in user’s own tree, wherever they are (2026-12-20). */
const OWN_TREE = ['Add Directory', 'Add Users List', 'Import Files', 'Import Directory', 'Publish…']

describe('a published link (US2)', () => {
  afterEach(() => {
    state.page.url = new URL('http://localhost/a/')
    state.page.params.path = 'a'
    myDevice.mockClear()
  })

  it('shows the device’s published tree, with nothing to change it', async () => {
    await at(`/docs/?author=${AUTHOR}&device=${DEVICE}`)
    await vi.waitFor(() => expect(published).toHaveBeenCalledWith({ author: AUTHOR, device: DEVICE, path: ['docs'] }))
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    // Of the user’s own tree, it reads only the root, for its crumb’s picture.
    expect(listing.mock.calls).toEqual([[{ path: [] }]])
    expect(action('Record Update')).toBeUndefined()
  })

  it('still offers changing the own tree with a session', async () => {
    await at(`/docs/?author=${AUTHOR}&device=${DEVICE}`)
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    for(const name of OWN_TREE) {
      await vi.waitFor(() => expect(action(name)?.disabled).toBe(false))
    }
  })

  it('shows a compact welcome without a session, mounting one wallet (FR-015, R2)', async () => {
    session.me = null
    await at(`/docs/?author=${AUTHOR}&device=${DEVICE}`)
    await vi.waitFor(() => expect(document.querySelector('.welcome.compact')).not.toBeNull())
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    expect(session.mounted).toBe(1)
    document.querySelector<HTMLButtonElement>('.welcome button')!.click()
    session.signIn('0xabc')
    await vi.waitFor(() => expect(document.querySelector('.welcome')).toBeNull())
    expect(session.mounted).toBe(1)
    await vi.waitFor(() => expect(action('Copy Mïmis Link')).toBeDefined())
  })

  it.each([
    `?device=${DEVICE}`,
    `?author=0x123&device=${DEVICE}`,
    `?author=${AUTHOR}&device=laptop`,
  ])('says %s is incomplete or malformed, reading nothing', async (query) => {
    await at(`/docs/${query}`)
    await vi.waitFor(() => expect(document.body.textContent).toContain('This link is incomplete or malformed.'))
    // Only the menu’s check of whether the signed-in user’s own path is published.
    expect(published.mock.calls.filter(([{ author }]) => author !== '0xabc')).toEqual([])
    expect(listing).not.toHaveBeenCalled()
  })

  it('opens a ?link= at its site URL, in place of the address', async () => {
    const { goto } = await navigation()
    goto.mockClear()
    await at(`/?link=${encodeURIComponent(`web+mimis://${AUTHOR}@${DEVICE}/docs/`)}`)
    await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(
      `/docs/?author=${AUTHOR}&device=${DEVICE}`, { replaceState: true },
    ))
  })

  it('says when a ?link= isn’t one', async () => {
    await at('/?link=nonsense')
    await vi.waitFor(() => expect(
      [...document.querySelectorAll('dialog p')].map((p) => p.textContent)
    ).toContain('That isn’t a Mïmis link.'))
  })

  it('goes to a link submitted in the search field, rather than searching (FR-019)', async () => {
    await at('/a/')
    await vi.waitFor(() => expect(field()).not.toBeNull())
    const { goto } = await navigation()
    goto.mockClear()
    type(`mimis://${AUTHOR}@${DEVICE}/docs/`)
    field().form!.requestSubmit()
    await vi.waitFor(() => expect(goto).toHaveBeenCalledWith(`/docs/?author=${AUTHOR}&device=${DEVICE}`))
    await vi.waitFor(() => expect(field().value).toBe(''))
  })
})

describe('copying a link (FR-017, R9)', () => {
  let writeText: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  })
  afterEach(() => {
    myDevice.mockImplementation(() => Promise.resolve({ device: DEVICE, published: true }))
    published.mockClear()
  })

  it('copies both forms of the path as published', async () => {
    await vi.waitFor(() => expect(action('Copy Mïmis Link')?.disabled).toBe(false))
    expect(published).toHaveBeenCalledWith({ author: '0xabc', device: DEVICE, path: ['a'] })
    action('Copy Mïmis Link')!.click()
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(`mïmis://0xabc@${DEVICE}/a/`))
    action('Copy Link')!.click()
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith(`${location.origin}/a/?author=0xabc&device=${DEVICE}`))
  })

  it('can’t copy before the device has published', async () => {
    myDevice.mockImplementation(() => Promise.resolve({ device: DEVICE, published: false }))
    await at('/a/')
    await vi.waitFor(() => expect(action('Copy Mïmis Link')).toBeDefined())
    expect(action('Copy Mïmis Link')!.disabled).toBe(true)
    expect(action('Copy Link')!.disabled).toBe(true)
  })

  it('can’t copy a path that isn’t published', async () => {
    published.mockImplementationOnce(() => Promise.resolve({ missing: 'path', nearest: [] }))
    await at('/a/')
    await vi.waitFor(() => expect(action('Copy Mïmis Link')).toBeDefined())
    expect(action('Copy Mïmis Link')!.disabled).toBe(true)
    expect(action('Copy Link')!.disabled).toBe(true)
  })
})

describe('a link with no device (US6)', () => {
  afterEach(() => {
    state.page.url = new URL('http://localhost/a/')
    state.page.params.path = 'a'
  })

  it('reads every device’s tree, with nothing to change it & a welcome without a session', async () => {
    session.me = null
    await at(`/docs/?author=${AUTHOR}`)
    await vi.waitFor(() => expect(published).toHaveBeenCalledWith({ author: AUTHOR, path: ['docs'] }))
    for(const name of OWN_TREE) await vi.waitFor(() => expect(action(name)?.disabled).toBe(true))
    expect(action('Record Update')).toBeUndefined()
    await vi.waitFor(() => expect(document.querySelector('.welcome.compact')).not.toBeNull())
  })
})

describe('a deep link without a session (US3)', () => {
  afterEach(() => {
    state.page.url = new URL('http://localhost/a/')
    state.page.params.path = 'a'
  })

  it('lands on the linked path once signed in', async () => {
    const resolving = listing.getMockImplementation()!
    let signedIn = false
    listing.mockImplementation((where) => (
      signedIn ? resolving(where) : Object.assign(Promise.reject(error(401, 'Unauthorized.')), { refresh: vi.fn() })
    ))
    const { goto } = await navigation()
    try {
      session.me = null
      goto.mockClear()
      await at('/media/book/by/', Bounded)
      await vi.waitFor(() => expect(document.querySelector('.welcome')).not.toBeNull())
      signedIn = true
      listing.mockClear()
      document.querySelector<HTMLButtonElement>('.welcome button')!.click()
      session.signIn('0xabc')
      await vi.waitFor(() => expect(listing).toHaveBeenCalledWith({ path: ['media', 'book', 'by'] }))
      await vi.waitFor(() => expect(document.querySelector('.welcome')).toBeNull())
      expect(goto).not.toHaveBeenCalled()
    } finally {
      listing.mockImplementation(resolving)
    }
  })
})

describe('a session that ends (US5)', () => {
  afterEach(() => {
    state.page.url = new URL('http://localhost/a/')
    state.page.params.path = 'a'
  })

  const rejecting = () => {
    const resolving = listing.getMockImplementation()!
    listing.mockImplementation(() => Object.assign(Promise.reject(error(401, 'Unauthorized.')), { refresh: vi.fn() }))
    return () => listing.mockImplementation(resolving)
  }

  it('refreshes the own tree on signing out, which then welcomes', async () => {
    const { refreshAll } = await navigation()
    await at('/a/', Bounded)
    await vi.waitFor(() => expect(field()).not.toBeNull())
    refreshAll.mockClear()
    const restore = rejecting()
    try {
      session.signOut()
      await vi.waitFor(() => expect(refreshAll).toHaveBeenCalledTimes(1))
      document.querySelector<HTMLAnchorElement>('#crumbs ol > li a')!.click()
      await vi.waitFor(() => expect(document.querySelector('.welcome')).not.toBeNull())
    } finally {
      restore()
    }
  })

  it('leaves a published view alone (US5-3)', async () => {
    const { refreshAll } = await navigation()
    await at(`/docs/?author=${AUTHOR}&device=${DEVICE}`, Bounded)
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    refreshAll.mockClear()
    session.signOut()
    await vi.waitFor(() => expect(document.querySelector('.welcome.compact')).not.toBeNull())
    expect(refreshAll).not.toHaveBeenCalled()
    expect(document.body.textContent).toMatch(/readme/)
  })

  it('welcomes a visitor whose session expired at the next path', async () => {
    await at('/a/', Bounded)
    await vi.waitFor(() => expect(field()).not.toBeNull())
    const restore = rejecting()
    // Expired on the server: a wallet mounted from now on finds no session.
    session.me = null
    try {
      document.querySelector<HTMLAnchorElement>('#crumbs ol > li a')!.click()
      await vi.waitFor(() => expect(document.querySelector('.welcome')).not.toBeNull())
      expect(document.querySelector('.welcome.compact')).toBeNull()
      expect(document.querySelector('.route-error')).toBeNull()
    } finally {
      restore()
    }
  })
})

describe('a walk into a user’s tree (017 US2)', () => {
  const B = `0x${'b2'.repeat(20)}`
  const walked = ['people', 'users', B, 'docs']
  const hrefs = () => [...document.querySelectorAll<HTMLAnchorElement>('#crumbs ol > li > a')].map((anchor) => {
    const url = new URL(anchor.href)
    return decodeURI(url.pathname) + url.search
  })

  // A users list at /people/users/ in the visitor’s own tree.
  beforeEach(() => {
    const own = listing.getMockImplementation()!
    listing.mockImplementation((where) => (
      where && where.path.length > 2
      ? Object.assign(Promise.resolve<Listing>({ layers: [], own: null, contents: [], children: [], walks: true }), { refresh: vi.fn() })
      : own(where)
    ))
  })

  afterEach(() => {
    listing.mockReset()
    listing.mockImplementation(() => Object.assign(
      Promise.resolve<Listing>({ layers: [1], own: 1, contents: [], children: [] }),
      { refresh: vi.fn() },
    ))
    state.page.url = new URL('http://localhost/a/')
    state.page.params.path = 'a'
    published.mockReset()
    published.mockImplementation(() => Promise.resolve({
      head: 'bafyHead',
      layers: ['s1'],
      own: null,
      contents: [],
      children: [{ name: 'readme', ids: ['s2'], parents: ['s1'], contents: [], container: false, childCount: 0 }],
      mounts: [],
      unresolved: [],
    }))
  })

  it('reads the walk, with crumbs along it & nothing to change it', async () => {
    await at(`/${walked.join('/')}/`)
    await vi.waitFor(() => expect(published).toHaveBeenCalledWith({ path: walked }))
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/readme/))
    // Only the menu’s check of whether the signed-in user’s own path is published.
    expect(published.mock.calls.filter(([{ author }]) => author != null && author !== '0xabc')).toEqual([])
    expect(hrefs()).toEqual(['/', '/people/', '/people/users/', `/people/users/${B}/`, `/people/users/${B}/docs/`])
    const user = document.querySelectorAll<HTMLAnchorElement>('#crumbs ol > li > a')[3]
    expect(user.textContent!.trim()).toBe('0xb2b2…b2b2/')
    expect(user.title).toBe(B)
    for(const name of OWN_TREE) await vi.waitFor(() => expect(action(name)?.disabled).toBe(false))
  })

  it('shows a program’s failure as text, & the own tree after it', async () => {
    const message = 'Published: "The program at /people/users/ failed: boom"'
    published.mockImplementation(() => Promise.reject(error(500, message)))
    await at(`/${walked.join('/')}/`)
    await vi.waitFor(() => expect(document.querySelector('h1')?.textContent).toBe(message))
    await at('/')
    await vi.waitFor(() => expect(field()).not.toBeNull())
    expect(listing).toHaveBeenCalledWith({ path: [] })
    expect(document.body.textContent).not.toContain(message)
  })
})

describe('climbing from a file by its crumbs (023)', () => {
  const file = { id: 'c', uuid: 'c', cid: 'bafyC', type: 'text/plain', size: 1, spot: 1, versions: 1 }
  const child = { name: 'hat', ids: ['h'], parents: [1], contents: [file], container: false, childCount: 0 }
  const names = () => (
    [...panes()[0].querySelectorAll('#crumbs li a')].slice(1).map(({ textContent }) => textContent!.trim())
  )

  it.each([['at once', 0], ['once the listing arrives', 20]])('shows a folder with no Contents of its own, %s', async (_, delay) => {
    const { afterNavigate, goto } = await import('$app/navigation')
    const before = listing.getMockImplementation()!
    const { params, url } = state.page
    const answers = new Map<string, Promise<Listing>>()
    listing.mockImplementation((where) => {
      const key = where!.path.join('/')
      const found: Listing = { layers: [1], own: 1, contents: key === 'a/hat' ? [file] : [], children: key === 'a/hat' ? [] : [child] }
      const answer = answers.get(key) ?? (
        delay ? new Promise<Listing>((done) => setTimeout(() => done(found), delay)) : Promise.resolve(found)
      )
      answers.set(key, answer)
      return Object.assign(answer, { refresh: vi.fn() })
    })
    document.body.innerHTML = ''
    Object.assign(state.page, { params: { path: 'a/hat' }, url: new URL('http://localhost/a/hat/') })
    vi.mocked(afterNavigate).mockClear()
    // As SvelteKit does, going to an address tells the page where it’s gone.
    vi.mocked(goto).mockImplementation(async (to) => {
      await Promise.resolve()
      state.page.url = new URL(String(to), 'http://localhost')
      for(const [navigated] of vi.mocked(afterNavigate).mock.calls) {
        void navigated({ to: { url: state.page.url } } as never)
      }
    })
    try {
      await render(Bounded)
      await vi.waitFor(() => expect(names()).toEqual(['a/', 'hat']))
      panes()[0].querySelectorAll<HTMLAnchorElement>('#crumbs li a')[1].click()
      await vi.waitFor(() => expect(names()).toEqual(['a/']))
      await new Promise((done) => setTimeout(done, 80))
      expect(document.querySelector('.route-error')).toBeNull()
      expect(names()).toEqual(['a/'])
    } finally {
      vi.mocked(goto).mockReset()
      listing.mockImplementation(before)
      Object.assign(state.page, { params, url })
    }
  })
})
