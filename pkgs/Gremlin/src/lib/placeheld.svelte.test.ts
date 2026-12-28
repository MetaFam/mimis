import { afterEach, describe, expect, it, vi } from 'vitest'
import Placeholder from '#assets/image.svg?url'
import Broken from '#assets/image.broken.svg?url'
import { placeheld } from './placeheld.js'

const urls: Array<string> = []

async function picture() {
  const canvas = new OffscreenCanvas(2, 2)
  const context = canvas.getContext('2d')!
  context.fillStyle = `hsl(${urls.length * 47} 80% 50%)`
  context.fillRect(0, 0, 2, 2)
  const url = URL.createObjectURL(await canvas.convertToBlob({ type: 'image/png' }))
  urls.push(url)
  return url
}

function garbage() {
  const url = URL.createObjectURL(new Blob(['not a picture'], { type: 'image/png' }))
  urls.push(url)
  return url
}

/** Holds each `decode()` until the test opens its gate; the decoding itself stays real. */
function gated() {
  const original = HTMLImageElement.prototype.decode
  const gates: Array<() => void> = []
  const calls: Array<HTMLImageElement> = []
  vi.spyOn(HTMLImageElement.prototype, 'decode').mockImplementation(function(this: HTMLImageElement) {
    calls.push(this)
    const { promise, resolve } = Promise.withResolvers<void>()
    gates.push(resolve)
    return promise.then(() => original.call(this))
  })
  return { calls, open: (index = 0) => gates[index]() }
}

const decodes = () => vi.spyOn(HTMLImageElement.prototype, 'decode')

function img(attrs: Record<string, string> = {}) {
  const el = document.createElement('img')
  el.alt = 'a picture'
  for(const [name, value] of Object.entries(attrs)) el.setAttribute(name, value)
  document.body.appendChild(el)
  return el
}

const attach = (el: HTMLImageElement, ...args: Parameters<typeof placeheld>) => (
  placeheld(...args)(el) ?? (() => {})
)

const frames = async (count: number) => {
  for(let i = 0; i < count; i++) await new Promise(requestAnimationFrame)
}

const ended = (el: HTMLImageElement, state: string) => (
  vi.waitFor(() => expect(el.dataset.image).toBe(state))
)

afterEach(() => {
  vi.restoreAllMocks()
  for(const url of urls.splice(0)) URL.revokeObjectURL(url)
  document.body.replaceChildren()
})

describe('loading', () => {
  it('shows the placeholder at once, & says what it’s of (FR-001)', async () => {
    const src = await picture()
    const el = img()
    attach(el, src)
    expect(el.getAttribute('src')).toBe(Placeholder)
    expect(el.dataset.image).toBe('loading')
    expect(el.dataset.src).toBe(src)
  })

  it('keeps the placeholder until the picture is decoded, then shows it (FR-002)', async () => {
    const gate = gated()
    const src = await picture()
    const el = img()
    attach(el, src)
    await vi.waitFor(() => expect(gate.calls).toHaveLength(1))
    await frames(2)
    expect(el.getAttribute('src')).toBe(Placeholder)
    expect(el.dataset.image).toBe('loading')
    gate.open()
    await ended(el, 'loaded')
    expect(el.getAttribute('src')).toBe(src)
  })

  it('shows a picture decoded before at once, without decoding it again (FR-008)', async () => {
    const src = await picture()
    const first = img()
    attach(first, src)
    await ended(first, 'loaded')
    const decode = decodes()
    const again = img()
    attach(again, src)
    expect(again.dataset.image).toBe('loaded')
    expect(again.getAttribute('src')).toBe(src)
    expect(decode).not.toHaveBeenCalled()
  })

  it('shows a bundled picture as it is, with no load state (FR-007)', async () => {
    const decode = decodes()
    const src = await picture()
    const el = img({ 'data-image': 'loading' })
    attach(el, src, { remote: false })
    expect(el.getAttribute('src')).toBe(src)
    expect(el.dataset.src).toBe(src)
    expect(el.dataset.image).toBeUndefined()
    expect(decode).not.toHaveBeenCalled()
  })
})

describe('a changed source', () => {
  it('shows only the newest source’s picture, whichever decodes first (FR-005)', async () => {
    const gate = gated()
    const [a, b] = [await picture(), await picture()]
    const el = img()
    attach(el, a)()
    attach(el, b)
    await vi.waitFor(() => expect(gate.calls).toHaveLength(2))
    gate.open(1)
    await ended(el, 'loaded')
    gate.open(0)
    await frames(2)
    expect(el.getAttribute('src')).toBe(b)
    expect(el.dataset.src).toBe(b)
  })

  it('leaves an image torn down before its picture arrives as it was', async () => {
    const gate = gated()
    const src = await picture()
    const el = img()
    attach(el, src)()
    await vi.waitFor(() => expect(gate.calls).toHaveLength(1))
    gate.open()
    await frames(2)
    expect(el.getAttribute('src')).toBe(Placeholder)
    expect(el.dataset.image).toBe('loading')
  })
})

describe('lazily', () => {
  const far = (attrs: Record<string, string> = {}) => {
    const spacer = document.createElement('div')
    spacer.style.height = '4000px'
    document.body.appendChild(spacer)
    return img(attrs)
  }

  it('waits to load until the image is near the screen (FR-009)', async () => {
    const decode = decodes()
    const src = await picture()
    const el = far({ loading: 'lazy' })
    attach(el, src)
    await frames(2)
    expect(el.dataset.image).toBe('loading')
    expect(decode).not.toHaveBeenCalled()
    el.scrollIntoView()
    await ended(el, 'loaded')
    expect(decode).toHaveBeenCalledOnce()
  })

  it('never loads one torn down before it neared the screen', async () => {
    const decode = decodes()
    const src = await picture()
    const el = far({ loading: 'lazy' })
    attach(el, src)()
    el.scrollIntoView()
    await frames(3)
    expect(decode).not.toHaveBeenCalled()
    expect(el.dataset.image).toBe('loading')
  })

  it('loads an eager image at once, however far down it is', async () => {
    const decode = decodes()
    const src = await picture()
    const el = far()
    attach(el, src)
    expect(decode).toHaveBeenCalledOnce()
    await ended(el, 'loaded')
  })
})

describe('failing', () => {
  it('shows the broken-image picture, still saying what it was of (FR-003)', async () => {
    const src = garbage()
    const el = img()
    attach(el, src)
    await ended(el, 'broken')
    expect(el.getAttribute('src')).toBe(Broken)
    expect(el.dataset.src).toBe(src)
  })

  it('tries a fallback first (FR-003)', async () => {
    const fallback = await picture()
    const el = img()
    attach(el, garbage(), { fallback })
    await ended(el, 'fallback')
    expect(el.getAttribute('src')).toBe(fallback)
  })

  it('shows the broken-image picture once when the fallback fails too (FR-004)', async () => {
    const el = img()
    attach(el, garbage(), { fallback: await picture() })
    await ended(el, 'fallback')
    el.dispatchEvent(new Event('error'))
    expect(el.dataset.image).toBe('broken')
    expect(el.getAttribute('src')).toBe(Broken)
    el.setAttribute('src', 'elsewhere')
    el.dispatchEvent(new Event('error'))
    expect(el.getAttribute('src')).toBe('elsewhere')
  })

  it('doesn’t loop when the broken-image picture itself fails', async () => {
    const el = img()
    attach(el, garbage())
    await ended(el, 'broken')
    el.dispatchEvent(new Event('error'))
    expect(el.dataset.image).toBe('broken')
    expect(el.getAttribute('src')).toBe(Broken)
  })

  it('ignores the placeholder failing, & still shows the outcome', async () => {
    const gate = gated()
    const src = await picture()
    const el = img()
    attach(el, src, { fallback: await picture() })
    el.dispatchEvent(new Event('error'))
    expect(el.dataset.image).toBe('loading')
    await vi.waitFor(() => expect(gate.calls).toHaveLength(1))
    gate.open()
    await ended(el, 'loaded')
  })

  it('ignores a failure after teardown', async () => {
    const gate = gated()
    const el = img()
    attach(el, garbage())()
    await vi.waitFor(() => expect(gate.calls).toHaveLength(1))
    gate.open()
    await frames(2)
    expect(el.dataset.image).toBe('loading')
  })

  it('shows the broken-image picture when the host can’t be reached', async () => {
    const el = img()
    attach(el, 'http://127.0.0.9/x.png')
    await ended(el, 'broken')
  })
})
