import { createSubscriber } from 'svelte/reactivity'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import PathInput from './PathInput.svelte'

const { listing, published } = vi.hoisted(() => ({
  listing: vi.fn(),
  published: vi.fn(),
}))

vi.mock('#lib/remotes/listing.remote.js', () => ({ listing }))
vi.mock('#lib/remotes/published.remote.js', () => ({ published }))

const go = vi.fn()
const close = vi.fn()

const inputOf = () => document.querySelector<HTMLInputElement>('input[role="combobox"]')!
/** The input, holding `text` & then `typed` as if by hand. */
const typing = async (text: string, typed = '', props: Record<string, unknown> = {}) => {
  await render(PathInput, { props: { text, published: null, go, close, ...props } })
  await vi.waitFor(() => expect(document.activeElement).toBe(inputOf()))
  if(typed) await userEvent.keyboard(typed)
  return inputOf()
}
const replaced = (text: string) => userEvent.fill(inputOf(), text)
const list = () => document.querySelector<HTMLElement>('[role="listbox"]')

beforeEach(() => {
  go.mockReset()
  close.mockReset()
  listing.mockReset().mockResolvedValue({ layers: [], own: null, contents: [], children: [] })
  published.mockReset().mockResolvedValue({ missing: 'spot' })
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('typing a path', () => {
  it('starts focused on the end of the text, suggesting & reading nothing without a “/” there', async () => {
    const input = await typing('/docs/notes')
    expect(input.value).toBe('/docs/notes')
    expect([input.selectionStart, input.selectionEnd]).toEqual([11, 11])
    await settled()
    expect(list()).toBeNull()
    expect(listing).not.toHaveBeenCalled()
    expect(published).not.toHaveBeenCalled()
  })

  it('goes to the path on Enter', async () => {
    await typing('/docs/', 'my notes{Enter}')
    expect(go).toHaveBeenCalledExactlyOnceWith(['docs', 'my notes'])
    expect(close).toHaveBeenCalled()
  })

  it.each([
    ['docs//notes', ['docs', 'notes']],
    ['', []],
    ['///', []],
  ])('goes from %j to %j', async (text, path) => {
    await typing('/a/')
    await replaced(text)
    await userEvent.keyboard('{Enter}')
    expect(go).toHaveBeenCalledExactlyOnceWith(path)
  })

  it('only closes on Enter with nothing changed (SC-005)', async () => {
    await typing('/docs/', '{Enter}')
    expect(close).toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
  })

  it('closes on Escape, going nowhere', async () => {
    await typing('/docs/', '{Escape}')
    expect(close).toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
  })

  it('closes when something else is focused, or nothing is', async () => {
    const other = document.body.appendChild(document.createElement('button'))
    const input = await typing('/docs/')
    other.focus()
    expect(close).toHaveBeenCalled()
    input.focus()
    close.mockClear()
    const plain = document.body.appendChild(document.createElement('p'))
    plain.textContent = 'plain'
    await userEvent.click(plain)
    expect(close).toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
  })

  it('stays when only the window loses focus', async () => {
    const input = await typing('/docs/')
    // The window’s going leaves the input the active element.
    input.dispatchEvent(new FocusEvent('blur'))
    expect(document.activeElement).toBe(input)
    expect(close).not.toHaveBeenCalled()
  })

  it.each(['Enter', 'Escape'])('leaves %s to an input method that’s composing', async (key) => {
    const input = await typing('/docs/', 'x')
    input.dispatchEvent(new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true }))
    expect(go).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()
  })

  it('is announced as a path with completions', async () => {
    const input = await typing('/docs/')
    expect(input.getAttribute('aria-label')).toBe('Path')
    expect(input.getAttribute('aria-autocomplete')).toBe('list')
    expect(input.getAttribute('aria-expanded')).toBe('false')
    expect(input.hasAttribute('aria-activedescendant')).toBe(false)
    expect(input.autocomplete).toBe('off')
    expect(input.spellcheck).toBe(false)
  })
})

const AUTHOR = `0x${'a1'.repeat(20)}`
const DEVICE = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
const PERSON = `?author=${AUTHOR}&device=${DEVICE}`
const content = { id: 'c', uuid: 'c', cid: 'bafyC', type: 'text/plain', size: 1, spot: 1, versions: 1 }
const folder = (name: string) => (
  { name, ids: [name], parents: [1], contents: [], container: true, childCount: 1 }
)
const file = (name: string) => ({ ...folder(name), contents: [content], container: false, childCount: 0 })
/** An empty folder: nothing in it, but still no file. */
const bare = (name: string) => ({ ...folder(name), container: false, childCount: 0 })
const holding = (children: Array<unknown>) => ({ layers: [1], own: 1, contents: [], children })

const TREE: Record<string, Array<unknown>> = {
  '': [folder('docs'), folder('users')],
  docs: [folder('notes'), folder('Novels'), bare('nothing'), file('readme')],
  'docs/Novels': [file('Emma'), file('Persuasion')],
  'docs/nothing': [],
}
const listTree = () => (
  listing.mockImplementation(async ({ path }: { path: Array<string> }) => holding(TREE[path.join('/')] ?? []))
)

const options = () => [...document.querySelectorAll<HTMLElement>('[role="option"]')]
const suggested = () => options().map(({ textContent }) => textContent!.trim())
const suggests = (names: Array<string>) => vi.waitFor(() => expect(suggested()).toEqual(names))
const highlighted = () => {
  const marked = options().filter((option) => option.getAttribute('aria-selected') === 'true')
  expect(marked.length).toBeLessThan(2)
  expect(inputOf().getAttribute('aria-activedescendant')).toBe(marked[0]?.id ?? null)
  return marked[0]?.textContent!.trim() ?? null
}
const highlights = (name: string | null) => vi.waitFor(() => expect(highlighted()).toBe(name))
/** Long enough for a list that shouldn’t show to have. */
const settled = () => new Promise((done) => setTimeout(done, 60))
/** The text, with a “‸” at the cursor. */
const marked = () => {
  const { value, selectionStart } = inputOf()
  return `${value.slice(0, selectionStart!)}‸${value.slice(selectionStart!)}`
}

describe('suggesting', () => {
  beforeEach(() => {
    listTree()
  })

  it.each([
    ['/docs/', ['notes', 'Novels', 'nothing', 'readme']],
    ['/', ['docs', 'users']],
  ])('lists all of a folder’s entries on starting at %j, highlighting none', async (text, names) => {
    const input = await typing(text)
    await suggests(names)
    expect(highlighted()).toBeNull()
    expect(input.value).toBe(text)
    expect(input.getAttribute('aria-expanded')).toBe('true')
  })

  it('still goes nowhere on Enter, with the list it started with showing (SC-005)', async () => {
    await typing('/docs/')
    await suggests(['notes', 'Novels', 'nothing', 'readme'])
    await userEvent.keyboard('{Enter}')
    expect(close).toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
  })

  it('lists the entries that start with what’s typed, in the listing’s order', async () => {
    const input = await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.keyboard('v')
    await suggests(['Novels'])
    expect(input.getAttribute('aria-expanded')).toBe('true')
    expect(input.getAttribute('aria-controls')).toBe(list()!.id)
  })

  it('reads a folder once, & not again for each letter in it', async () => {
    await typing('/', 'docs')
    await suggests(['docs'])
    expect(listing.mock.calls).toEqual([[{ path: [] }]])
    await userEvent.keyboard('/no')
    await suggests(['notes', 'Novels', 'nothing'])
    expect(listing.mock.calls).toEqual([[{ path: [] }], [{ path: ['docs'] }]])
  })

  it('never shows an answer for a folder that’s been left', async () => {
    const { promise: slow, resolve: arrive } = Promise.withResolvers<unknown>()
    listing.mockImplementation(({ path }: { path: Array<string> }) => (
      path[0] === 'slow' ? slow : Promise.resolve(holding(TREE[path.join('/')] ?? []))
    ))
    await typing('/slo', 'w/')
    await vi.waitFor(() => expect(listing).toHaveBeenCalledWith({ path: ['slow'] }))
    expect(list()).toBeNull()
    await replaced('/docs/re')
    await suggests(['readme'])
    arrive(holding([folder('record')]))
    await settled()
    expect(suggested()).toEqual(['readme'])
  })

  it('shows no list when nothing matches', async () => {
    const input = await typing('/docs/', 'x')
    await vi.waitFor(() => expect(listing).toHaveBeenCalled())
    await settled()
    expect(list()).toBeNull()
    expect(input.getAttribute('aria-expanded')).toBe('false')
  })

  it('shows no list & no error when a folder can’t be read', async () => {
    listing.mockRejectedValue(new Error('no'))
    await typing('/docs/', 'n')
    await vi.waitFor(() => expect(listing).toHaveBeenCalled())
    await settled()
    expect(list()).toBeNull()
    listTree()
    await replaced('/do')
    await suggests(['docs'])
  })

  it.each([{ missing: 'path', nearest: [] }, { refused: 'No.' }])('shows no list for %j', async (answer) => {
    published.mockResolvedValue(answer)
    await typing('/docs/', 'n', { published: { author: AUTHOR } })
    await vi.waitFor(() => expect(published).toHaveBeenCalled())
    await settled()
    expect(list()).toBeNull()
  })

  it('follows a path through a script into the tree it leads to', async () => {
    listing.mockResolvedValue({ ...holding([]), layers: [], walks: true })
    published.mockResolvedValue(holding([folder('notes')]))
    await typing('/users/0xabc/', 'n', { published: {} })
    await suggests(['notes'])
    expect(published).toHaveBeenCalledExactlyOnceWith({ path: ['users', '0xabc'] })
  })

  it.each([
    ['a device’s tree', { author: AUTHOR, device: DEVICE }, { head: 'bafyH', ...holding([folder('notes')]) }],
    ['every device’s', { author: AUTHOR }, {
      conglomeration: true, devices: [], contents: [], children: [{ ...folder('notes'), devices: [DEVICE] }],
    }],
    ['what a script lists', { author: AUTHOR }, { entries: [{ name: 'notes' }] }],
  ])('suggests from %s, reading only that', async (_, reference, answer) => {
    published.mockResolvedValue(answer)
    await typing('/docs/', 'n', { published: reference })
    await suggests(['notes'])
    expect(published).toHaveBeenCalledExactlyOnceWith({ ...reference, path: ['docs'] })
    expect(listing).not.toHaveBeenCalled()
  })

  it('shows a user by their shortened name, & completes the whole', async () => {
    listing.mockResolvedValue(holding([{ ...folder(PERSON), by: 'users' }]))
    const input = await typing('/users', '/')
    await suggests(['0xA1A1…a1a1\n0190a…-…a5b'])
    expect(options()[0].title).toBe(PERSON)
    await userEvent.keyboard('{Tab}')
    await vi.waitFor(() => expect(input.value).toBe(`/users/${PERSON}/`))
  })

  it('suggests for the name the cursor is in', async () => {
    const input = await typing('/docs/readme', '{Backspace}')
    await suggests(['readme'])
    input.setSelectionRange(2, 2)
    await suggests(['docs'])
  })
})

describe('choosing', () => {
  beforeEach(() => {
    listTree()
  })

  it('moves the highlight with Down & Up, wrapping, & leaves the text & cursor', async () => {
    await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    expect(highlighted()).toBeNull()
    for(const name of ['notes', 'Novels', 'nothing', 'notes']) {
      await userEvent.keyboard('{ArrowDown}')
      await highlights(name)
      expect(marked()).toBe('/docs/no‸')
    }
    for(const name of ['nothing', 'Novels']) {
      await userEvent.keyboard('{ArrowUp}')
      await highlights(name)
      expect(marked()).toBe('/docs/no‸')
    }
  })

  it('starts from the last on Up', async () => {
    await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.keyboard('{ArrowUp}')
    await highlights('nothing')
  })

  it('completes the highlighted folder on Tab, & lists what’s in it', async () => {
    const input = await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Tab}')
    await vi.waitFor(() => expect(marked()).toBe('/docs/Novels/‸'))
    expect(document.activeElement).toBe(input)
    await suggests(['Emma', 'Persuasion'])
    expect(highlighted()).toBeNull()
    expect(close).not.toHaveBeenCalled()
  })

  it.each([
    ['the first when none is highlighted', 'n', '/docs/notes/‸'],
    ['a file with no “/”', 'r', '/docs/readme‸'],
    ['an empty folder with a “/”', 'not{ArrowDown}{ArrowDown}', '/docs/nothing/‸'],
  ])('completes %s on Tab', async (_, keys, result) => {
    await typing('/docs/')
    const [letters] = keys.split('{')
    await userEvent.keyboard(letters)
    await vi.waitFor(() => expect(options()).not.toHaveLength(0))
    await userEvent.keyboard(`${keys.slice(letters.length)}{Tab}`)
    await vi.waitFor(() => expect(marked()).toBe(result))
  })

  it('replaces the whole name in the middle of a path, & keeps the rest', async () => {
    const input = await typing('/dogs/notes/', 'x')
    input.setSelectionRange(3, 3)
    await suggests(['docs'])
    await userEvent.keyboard('{Tab}')
    await vi.waitFor(() => expect(marked()).toBe('/docs/‸notes/x'))
  })

  it('goes to the highlighted on Enter', async () => {
    await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}')
    expect(go).toHaveBeenCalledExactlyOnceWith(['docs', 'Novels'])
    expect(close).toHaveBeenCalled()
  })

  it('goes to the text as typed on Enter with none highlighted', async () => {
    await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.keyboard('{Enter}')
    expect(go).toHaveBeenCalledExactlyOnceWith(['docs', 'no'])
  })

  it('hides the list on Escape, closes on a second, & lists again on Down', async () => {
    await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(list()).toBeNull())
    expect(close).not.toHaveBeenCalled()
    await userEvent.keyboard('{ArrowDown}')
    await suggests(['notes', 'Novels', 'nothing'])
    expect(highlighted()).toBeNull()
    await userEvent.keyboard('{Escape}{Escape}')
    expect(close).toHaveBeenCalled()
    expect(go).not.toHaveBeenCalled()
  })

  it('lists on Down before anything is typed', async () => {
    await typing('/docs')
    await settled()
    expect(list()).toBeNull()
    await userEvent.keyboard('{ArrowDown}')
    await suggests(['docs'])
  })

  it('lets Tab move on when there’s no list', async () => {
    const input = await typing('/docs')
    document.body.appendChild(document.createElement('button'))
    await userEvent.tab()
    expect(document.activeElement).not.toBe(input)
    expect(close).toHaveBeenCalled()
  })

  it('lets Shift+Tab move back though there’s a list', async () => {
    document.body.insertBefore(document.createElement('button'), document.body.firstChild)
    const input = await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.tab({ shift: true })
    expect(document.activeElement).not.toBe(input)
    expect(input.value).toBe('/docs/no')
    expect(close).toHaveBeenCalled()
  })

  it('completes on a click, keeping the focus', async () => {
    const input = await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.click(options()[1])
    await vi.waitFor(() => expect(marked()).toBe('/docs/Novels/‸'))
    expect(document.activeElement).toBe(input)
    expect(close).not.toHaveBeenCalled()
    await userEvent.keyboard('E')
    await suggests(['Emma'])
  })

  it('drops the highlight when more is typed', async () => {
    await typing('/docs/', 'n')
    await suggests(['notes', 'Novels', 'nothing'])
    await userEvent.keyboard('{ArrowDown}')
    await highlights('notes')
    await userEvent.keyboard('o')
    await highlights(null)
    expect(suggested()).toEqual(['notes', 'Novels', 'nothing'])
  })

  it('drops the highlight when the folder is read again, as it may hold less', async () => {
    const entries = createSubscriber((update) => {
      changed = update
    })
    let changed = () => {}
    let held = [folder('notes'), folder('Novels')]
    listing.mockImplementation(() => {
      entries()
      return Promise.resolve(holding(held))
    })
    await typing('/docs/', 'no')
    await suggests(['notes', 'Novels'])
    await userEvent.keyboard('{ArrowUp}')
    await highlights('Novels')
    held = [folder('notes')]
    changed()
    await suggests(['notes'])
    await highlights(null)
    await userEvent.keyboard('{Tab}')
    await vi.waitFor(() => expect(marked()).toBe('/docs/notes/‸'))
  })

  it('keeps the highlighted in view in a list too long to show', async () => {
    listing.mockResolvedValue(holding(Array.from({ length: 200 }, (_, idx) => folder(`f${idx}`))))
    await typing('/', 'f')
    await vi.waitFor(() => expect(options()).toHaveLength(200))
    expect(list()!.scrollHeight).toBeGreaterThan(list()!.clientHeight)
    const inView = async (name: string) => {
      await highlights(name)
      const box = list()!.getBoundingClientRect()
      const option = options().find((option) => option.getAttribute('aria-selected') === 'true')!
      const { top, bottom } = option.getBoundingClientRect()
      expect(top).toBeGreaterThanOrEqual(box.top - 1)
      expect(bottom).toBeLessThanOrEqual(box.bottom + 1)
    }
    await userEvent.keyboard('{ArrowUp}')
    await inView('f199')
    await userEvent.keyboard('{ArrowDown}')
    await inView('f0')
    await userEvent.keyboard('{ArrowDown>25/}')
    await inView('f25')
  })

  it.each(['ArrowDown', 'ArrowUp', 'Tab'])('leaves %s to an input method that’s composing', async (key) => {
    const input = await typing('/docs/', 'no')
    await suggests(['notes', 'Novels', 'nothing'])
    const evt = new KeyboardEvent('keydown', { key, isComposing: true, bubbles: true, cancelable: true })
    input.dispatchEvent(evt)
    await settled()
    expect(evt.defaultPrevented).toBe(false)
    expect(highlighted()).toBeNull()
    expect(marked()).toBe('/docs/no‸')
  })
})

describe('fitting the suggestions', () => {
  const NAMES = ['alpha', 'alphabet', 'alphanumeric characters']
  const elided = () => document.querySelector('.elided')
  const bar = () => inputOf().getBoundingClientRect()
  const box = () => list()!.getBoundingClientRect()
  /** Where the cursor is on screen, measured apart from the component. */
  const cursor = () => {
    const input = inputOf()
    const { font, paddingLeft } = getComputedStyle(input)
    const context = document.createElement('canvas').getContext('2d')!
    context.font = font
    const { width } = context.measureText(input.value.slice(0, input.selectionStart!))
    return bar().left + parseFloat(paddingLeft) + width - input.scrollLeft
  }
  const fits = () => vi.waitFor(() => {
    expect(box().right).toBeLessThanOrEqual(window.innerWidth)
    expect(box().left).toBeGreaterThanOrEqual(0)
    expect(Math.abs(box().left - cursor())).toBeLessThanOrEqual(2)
    expect(Math.abs(box().top - bar().bottom)).toBeLessThanOrEqual(2)
  })
  const LONG = `/${'a rather long name/'.repeat(12)}`
  /** A path that ends, on screen, about `room` short of the bar’s end. */
  const reaching = (room: number) => {
    const context = document.createElement('canvas').getContext('2d')!
    context.font = getComputedStyle(document.body).font
    let text = '/'
    while(context.measureText(text).width < window.innerWidth - 16 - room) text += 'i'
    return `${text}/`
  }

  beforeEach(async () => {
    await page.viewport(600, 500)
    listing.mockResolvedValue(holding(NAMES.map(folder)))
  })

  afterEach(async () => {
    document.body.removeAttribute('style')
    await page.viewport(414, 896)
  })

  it('leaves the text alone when there’s room', async () => {
    const input = await typing('/', 'a')
    await suggests(NAMES)
    await fits()
    expect(input.scrollLeft).toBe(0)
    expect(parseFloat(getComputedStyle(input).paddingRight)).toBe(0)
    expect(elided()).toBeNull()
  })

  it.each([320, 400, 800])('keeps the list on screen under the cursor of a long path, %dpx wide (SC-004)', async (width) => {
    await page.viewport(width, 500)
    const input = await typing(LONG, 'al')
    await suggests(NAMES)
    await fits()
    await vi.waitFor(() => expect(elided()?.textContent).toBe('…'))
    expect(input.value).toBe(`${LONG}al`)
    await userEvent.keyboard('p')
    await fits()
    await userEvent.keyboard('{Tab}')
    await vi.waitFor(() => expect(input.value).toBe(`${LONG}alpha/`))
    await fits()
    await userEvent.keyboard('{Escape}{Enter}')
    expect(go).toHaveBeenCalledExactlyOnceWith([...Array(12).fill('a rather long name'), 'alpha'])
  })

  it('shifts only as far as it needs to, & back when the list goes', async () => {
    const input = await typing(reaching(100), 'a')
    await suggests(NAMES)
    await fits()
    expect(input.scrollLeft).toBeGreaterThan(0)
    expect(window.innerWidth - box().right).toBeLessThanOrEqual(2)
    await vi.waitFor(() => expect(elided()).not.toBeNull())
    await userEvent.keyboard('{Escape}')
    await vi.waitFor(() => expect(input.scrollLeft).toBe(0))
    await vi.waitFor(() => expect(elided()).toBeNull())
  })

  it('shows the start again when the cursor goes there', async () => {
    const input = await typing(LONG, 'a')
    await suggests(NAMES)
    await vi.waitFor(() => expect(elided()).not.toBeNull())
    await userEvent.keyboard('{Home}')
    await vi.waitFor(() => expect(input.scrollLeft).toBe(0))
    await vi.waitFor(() => expect(elided()).toBeNull())
    await fits()
  })

  it('marks a hidden start with no list, too', async () => {
    await typing(LONG.slice(0, -1))
    await vi.waitFor(() => expect(elided()).not.toBeNull())
    expect(list()).toBeNull()
  })

  it('never covers the text with the “…”', async () => {
    const input = await typing(LONG, 'a')
    await vi.waitFor(() => expect(elided()).not.toBeNull())
    const gutter = bar().left + parseFloat(getComputedStyle(input).paddingLeft)
    expect(elided()!.getBoundingClientRect().right).toBeLessThanOrEqual(gutter + 0.5)
  })

  it('shortens names too long for the bar', async () => {
    listing.mockResolvedValue(holding([folder(`a${'b'.repeat(200)}`)]))
    await typing(LONG, 'a')
    await vi.waitFor(() => expect(options()).toHaveLength(1))
    await fits()
    expect(box().width).toBeLessThanOrEqual(bar().width * 0.6 + 1)
    const [option] = options()
    expect(option.scrollWidth).toBeGreaterThan(option.clientWidth)
    expect(getComputedStyle(option).textOverflow).toBe('ellipsis')
  })

  it('runs on past the bar while there’s screen beside it', async () => {
    await page.viewport(1000, 500)
    document.body.style.width = '300px'
    const input = await typing('/some folder/another/', 'a')
    await suggests(NAMES)
    await fits()
    expect(box().right).toBeGreaterThan(bar().right)
    expect(input.scrollLeft).toBe(0)
  })

  it('follows the window as it narrows', async () => {
    await typing(reaching(300), 'a')
    await suggests(NAMES)
    await fits()
    await page.viewport(380, 500)
    await fits()
  })
})
