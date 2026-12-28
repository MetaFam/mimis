import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from 'vitest-browser-svelte'
import ContentView from './ContentView.svelte'

const { listing, published } = vi.hoisted(() => ({
  listing: vi.fn(),
  published: vi.fn(),
}))
vi.mock('$app/navigation', () => ({ goto: vi.fn() }))
vi.mock('#lib/remotes/listing.remote.js', () => ({ listing }))
vi.mock('#lib/remotes/published.remote.js', () => ({ published }))

const content = (type: string) => (
  { id: 'c', uuid: 'c', cid: 'bafyC', type, size: 1, spot: 2, versions: 1 }
)
const show = (type: string, props: Record<string, unknown> = {}) => render(ContentView, {
  props: {
    content: content(type), name: 'README', path: ['Books', 'README'], href: '/there', open: vi.fn(), ...props,
  },
})
const answering = (text: string, init?: ResponseInit) => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(text, init))
}
const found = (selector: string) => vi.waitFor(() => {
  const element = document.querySelector<HTMLElement>(selector)
  expect(element).not.toBeNull()
  return element!
})
const hrefs = () => (
  [...document.querySelectorAll('article a')].map((link) => link.getAttribute('href'))
)

beforeEach(() => {
  listing.mockResolvedValue({ contents: [content('text/plain'), { ...content('image/png'), cid: 'bafyPic' }] })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  listing.mockReset()
  published.mockReset()
})

describe('Markdown', () => {
  it('is laid out', async () => {
    answering('# Hi &amp; *you*\n\n- [x] done\n- `a<b`\n\n|a|b|\n|:-|-:|\n|1|2|\n\n```js\nif(x) {\n  y\n}\n```')
    await show('text/markdown')
    const heading = await found('article h1')
    expect(heading.textContent).toBe('Hi & you')
    expect(heading.id).toBe('doc-hi--you')
    expect(document.querySelector<HTMLInputElement>('li input')?.checked).toBe(true)
    expect(document.querySelector('li code')?.textContent).toBe('a<b')
    expect(document.querySelector('td:last-child')?.getAttribute('style')).toContain('right')
    expect(document.querySelector('pre')?.textContent).toBe('if(x) {\n  y\n}')
  })

  it('makes no element of its HTML, & keeps what it says', async () => {
    answering([
      '# Safe',
      '<div onclick="window.hacked = 1">kept<img src=x onerror="window.hacked = 1"></div>',
      '<script>window.hacked = 1</script>',
      'an <b onmouseover="window.hacked = 1">inline</b> tag',
      '[bad](javascript:window.hacked=1)',
    ].join('\n\n'))
    await show('text/markdown')
    const article = await vi.waitFor(async () => {
      const element = await found('article')
      expect(element.textContent).toContain('Safe')
      return element
    })
    expect(article.querySelector('div, script, img, b, a')).toBeNull()
    expect(article.textContent).toContain('kept')
    expect(article.textContent).toMatch(/an\s+inline\s+tag/)
    expect(article.textContent).toContain('bad')
    expect(article.textContent).not.toContain('hacked')
    expect(window).not.toHaveProperty('hacked')
  })

  it('leads its links to places in the tree, or out of it', async () => {
    answering('[a](notes.md) [b](../x.pdf) [c](https://e.example) [d](#hi)')
    await show('text/markdown')
    await found('article a')
    expect(hrefs()).toEqual(['/Books/notes/', '/x/', 'https://e.example', '#doc-hi'])
  })

  it('keeps its links in the published tree it’s read from', async () => {
    const author = `0x${'ab'.repeat(20)}`
    answering('[a](notes.md) ![p](p.png)')
    published.mockResolvedValue({ contents: [{ ...content('image/png'), cid: 'bafyPic' }] })
    await show('text/markdown', { published: { author } })
    await found('article img')
    expect(hrefs()).toEqual([`/Books/notes/?author=${author}`])
    expect(published).toHaveBeenCalledWith({ author, path: ['Books', 'p'] })
    expect(listing).not.toHaveBeenCalled()
  })

  it('shows an image from its tree, & only links to one from elsewhere', async () => {
    answering('![hat](img/hat.png) ![spy](https://e.example/spy.gif)')
    await show('text/markdown')
    const image = await found('article img')
    expect(listing).toHaveBeenCalledWith({ path: ['Books', 'img', 'hat'] })
    expect(image.getAttribute('src')).toContain('bafyPic')
    expect(document.querySelectorAll('article img')).toHaveLength(1)
    expect(hrefs()).toEqual(['https://e.example/spy.gif'])
  })

  it('links to an image that isn’t there', async () => {
    listing.mockResolvedValue({ contents: [] })
    answering('![hat](hat.png)')
    await show('text/markdown')
    expect((await found('article a')).textContent).toBe('hat')
  })

  it('shows its source when asked', async () => {
    answering('# Hi')
    await show('text/markdown')
    ;(await found('.document button')).click()
    expect((await found('.document > pre')).textContent).toBe('# Hi')
    expect(document.querySelector('article')).toBeNull()
  })
})

describe('other Contents', () => {
  it('shows HTML as its source', async () => {
    answering('<h1>Hi</h1>')
    await show('text/html')
    expect((await found('.document pre')).textContent).toBe('<h1>Hi</h1>')
    expect(document.querySelector('h1, iframe, object')).toBeNull()
  })

  it('reads the version asked for', async () => {
    answering('old')
    await show('text/plain', { version: 'bafyOld' })
    await found('.document pre')
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('bafyOld')
  })

  it('says why a text can’t be read, & still links to it', async () => {
    answering('', { status: 504 })
    await show('text/plain')
    expect((await found('[role="alert"]')).textContent).toContain('504')
    expect(document.querySelector('figcaption a[rel="external"]')).not.toBeNull()
  })

  it.each([['audio/mpeg', 'audio'], ['application/pdf', 'object']])('gives %s its player', async (type, element) => {
    await show(type)
    await found(`figure > ${element}`)
  })

  it('opens the menu from a text’s caption, not the text', async () => {
    answering('hi')
    const menu = vi.fn()
    await show('text/plain', { menu })
    const press = (on: Element) => on.dispatchEvent(new MouseEvent('contextmenu', { ctrlKey: true, bubbles: true }))
    press(await found('.document pre'))
    expect(menu).not.toHaveBeenCalled()
    press(await found('figcaption'))
    expect(menu).toHaveBeenCalledOnce()
  })
})
