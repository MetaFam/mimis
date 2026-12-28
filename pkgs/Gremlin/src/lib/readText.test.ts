import { afterEach, describe, expect, it, vi } from 'vitest'
import { readText } from './readText.js'

const answer = (chunks: Array<Uint8Array>, init?: ResponseInit) => {
  const cancel = vi.fn()
  const body = new ReadableStream({
    start(controller) {
      for(const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    },
    cancel,
  }, { highWaterMark: 0 })
  vi.stubGlobal('fetch', vi.fn(async () => new Response(body, init)))
}
const bytes = (text: string) => new TextEncoder().encode(text)

afterEach(() => { vi.unstubAllGlobals() })

describe('readText()', () => {
  it('joins a character split between chunks', async () => {
    const whole = bytes('Mïmis')
    answer([whole.slice(0, 2), whole.slice(2)])
    expect(await readText('x:')).toEqual({ text: 'Mïmis', truncated: false })
  })

  it('stops at the limit, dropping a character it splits', async () => {
    answer([bytes('Mïmis')])
    expect(await readText('x:', { limit: 2 })).toEqual({ text: 'M', truncated: true })
  })

  it('isn’t truncated by text exactly as long as the limit', async () => {
    answer([bytes('abc')])
    expect(await readText('x:', { limit: 3 })).toEqual({ text: 'abc', truncated: false })
  })

  it('throws when the gateway refuses', async () => {
    answer([], { status: 504 })
    await expect(readText('x:')).rejects.toThrow('504')
  })
})
