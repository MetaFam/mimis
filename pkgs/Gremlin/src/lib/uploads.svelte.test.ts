import { afterEach, describe, expect, it } from 'vitest'
import { error } from '@sveltejs/kit'
import settings from '#lib/settings.svelte.js'
import uploads, { active, begin, dismiss, failureOf, stop } from '#lib/uploads.svelte.js'

/** A promise & the function that resolves it. */
const deferred = () => {
  let resolve: (value?: unknown) => void = () => {}
  const promise = new Promise((res) => {
    resolve = res
  })
  return { promise, resolve }
}

afterEach(() => {
  for(const drop of uploads.drops) drop.settle()
  dismiss()
})

describe('the uploads store', () => {
  it('begins a drop that is uploading, reading, & empty, & opens the window', () => {
    const drop = begin(['a', 'b'])
    expect(uploads.drops).toEqual([drop])
    expect(drop.destination).toEqual(['a', 'b'])
    expect(drop.reading).toBe(true)
    expect(drop.state).toBe('uploading')
    expect(drop.items).toEqual([])
    expect(uploads.open).toBe(true)
    expect(active()).toBe(true)
  })

  it('adds what a drop finds as waiting, in order', () => {
    const drop = begin([])
    const first = drop.found('x/ü 1.txt')
    const second = drop.found('y.txt')
    expect(first.path).toBe('x/ü 1.txt')
    expect(first.outcome).toBe('waiting')
    expect(drop.items.map(({ path }) => path)).toEqual(['x/ü 1.txt', 'y.txt'])
    expect(drop.items[1]).toBe(second)
  })

  it('marks an item uploading while its work runs, then added', async () => {
    const item = begin([]).found('a.txt')
    const work = deferred()
    const ran = item.run(() => work.promise)
    expect(item.outcome).toBe('uploading')
    work.resolve()
    await ran
    expect(item.outcome).toBe('added')
    expect(item.reason).toBeUndefined()
  })

  it('marks an item failed, with the reason, without throwing', async () => {
    const item = begin([]).found('a.txt')
    await expect(item.run(async () => {
      throw new Error('boom')
    })).resolves.toBeUndefined()
    expect(item.outcome).toBe('failed')
    expect(item.reason).toBe('boom')
  })

  it('ends a settled drop finished, & is no longer active', () => {
    const drop = begin([])
    drop.settle()
    expect(drop.state).toBe('finished')
    expect(active()).toBe(false)
  })

  it('reopens the window once the last uploading drop settles (FR-011)', () => {
    const first = begin(['a'])
    const second = begin(['b'])
    dismiss()
    expect(uploads.open).toBe(false)
    first.settle()
    expect(uploads.open).toBe(false)
    second.settle()
    expect(uploads.open).toBe(true)
  })

  it('only hides the window when dismissed while active', () => {
    const drop = begin(['a'])
    dismiss()
    expect(uploads.open).toBe(false)
    expect(uploads.drops).toEqual([drop])
  })

  it('clears the session when dismissed while idle (FR-013)', () => {
    begin(['a']).settle()
    dismiss()
    expect(uploads.open).toBe(false)
    expect(uploads.drops).toEqual([])
  })

  it('joins a drop begun while another is active (FR-014)', () => {
    const first = begin(['a'])
    const second = begin(['b'])
    expect(uploads.drops).toEqual([first, second])
  })

  it('starts afresh with a drop begun while idle', () => {
    begin(['a']).settle()
    const next = begin(['b'])
    expect(uploads.drops).toEqual([next])
  })
})

describe('failureOf', () => {
  it('gives an HTTP error’s message', () => {
    let thrown: unknown
    try {
      error(403, 'Not yours.')
    } catch(err) {
      thrown = err
    }
    expect(failureOf(thrown)).toBe('Not yours.')
  })

  it('names the IPFS daemon when it can’t be reached (FR-006)', () => {
    expect(failureOf(new TypeError('Failed to fetch'))).toBe(
      `Unable to connect to IPFS daemon @ ${settings.ipfsAPI}.`
    )
  })

  it('gives an error’s message', () => {
    expect(failureOf(new Error('boom'))).toBe('boom')
  })

  it('gives anything else as text', () => {
    expect(failureOf('odd')).toBe('odd')
  })
})

describe('stopping (014 US3)', () => {
  it('marks the session stopping', () => {
    begin(['a'])
    stop()
    expect(uploads.stopping).toBe(true)
  })

  it('ends a drop settled once stopping as stopped, leaving the rest waiting', async () => {
    const drop = begin(['a'])
    await drop.found('a.txt').run(async () => {})
    const rest = drop.found('b.txt')
    stop()
    drop.settle()
    expect(drop.state).toBe('stopped')
    expect(rest.outcome).toBe('waiting')
    expect(active()).toBe(false)
  })

  it('keeps stopping for a drop joining an active session', () => {
    begin(['a'])
    stop()
    begin(['b'])
    expect(uploads.stopping).toBe(true)
  })

  it('stops stopping for a new session', () => {
    const drop = begin(['a'])
    stop()
    drop.settle()
    begin(['b'])
    expect(uploads.stopping).toBe(false)
  })
})
