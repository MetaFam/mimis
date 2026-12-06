import '../../routes/app.css'
import { afterEach, describe, expect, it } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { flushSync } from 'svelte'
import uploads, { begin, dismiss, stop } from '#lib/uploads.svelte.js'
import UploadsDialog from './UploadsDialog.svelte'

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
  document.body.innerHTML = ''
})

const shown = async () => {
  await render(UploadsDialog)
  const dialog = document.querySelector<HTMLDialogElement>('dialog#uploads')!
  const text = (selector: string) => (
    dialog.querySelector(selector)?.textContent?.trim() ?? null
  )
  const button = (label: string) => (
    [...dialog.querySelectorAll('button')].find(({ textContent }) => textContent === label) ?? null
  )
  const lines = () => (
    [...dialog.querySelectorAll('ol li')].map(({ textContent }) => textContent?.trim())
  )
  return { dialog, text, button, lines }
}

/** Runs one item of `drop` named `path` to completion. */
const added = (drop: ReturnType<typeof begin>, path: string) => (
  drop.found(path).run(async () => {})
)

describe('UploadsDialog while uploading', () => {
  it('opens when a drop begins, naming where it goes', async () => {
    const { dialog, text } = await shown()
    expect(dialog.open).toBe(false)
    begin(['photos', '2026'])
    await expect.poll(() => dialog.open).toBe(true)
    expect(text('h2')).toBe('Uploading to /photos/2026')
  })

  it('names the root as /', async () => {
    const { text } = await shown()
    begin([])
    await expect.poll(() => text('h2')).toBe('Uploading to /')
  })

  it('counts what’s added of what’s found, so far while still reading', async () => {
    const { dialog, text } = await shown()
    const drop = begin(['a'])
    await added(drop, 'one.txt')
    drop.found('two.txt')
    drop.found('three.txt')
    await expect.poll(() => text('.status')).toBe('Added 1 of 3 found so far…')
    const progress = dialog.querySelector('progress')!
    expect([progress.value, progress.max]).toEqual([1, 3])
    drop.reading = false
    await expect.poll(() => text('.status')).toBe('Added 1 of 3')
  })

  it('names the file now uploading, & no file when none is', async () => {
    const { text } = await shown()
    const drop = begin(['a'])
    drop.reading = false
    const work = deferred()
    const running = drop.found('trip/day 1/beach.jpg').run(() => work.promise)
    await expect.poll(() => text('.current')).toBe('Now: trip/day 1/beach.jpg')
    work.resolve()
    await running
    await expect.poll(() => text('.current')).toBeNull()
  })

  it('lists finished files newest first, & not those waiting', async () => {
    const { lines } = await shown()
    const drop = begin(['a'])
    await added(drop, 'a.txt')
    await added(drop, 'b/ü.txt')
    drop.found('c.txt')
    await expect.poll(lines).toEqual(['✓ b/ü.txt', '✓ a.txt'])
  })

  it('heads drops to more than one folder with their count, listing them', async () => {
    const { dialog, text } = await shown()
    begin(['a'])
    begin(['b', 'c'])
    await expect.poll(() => text('h2')).toBe('Uploading to 2 folders')
    const listed = [...dialog.querySelectorAll('.destinations li')].map(({ textContent }) => textContent)
    expect(listed).toEqual(['/a', '/b/c'])
  })

  it('wraps a long path within the window', async () => {
    const { dialog } = await shown()
    const drop = begin(['a'])
    await added(drop, `${'🦋長い名前'.repeat(50)}.txt`)
    await expect.poll(() => dialog.querySelector('ol li')).not.toBeNull()
    const line = dialog.querySelector('ol li')!
    expect(line.scrollWidth).toBeLessThanOrEqual(line.clientWidth)
  })
})

describe('UploadsDialog once done', () => {
  it('sums up one file added', async () => {
    const { text } = await shown()
    const drop = begin(['photos', '2026'])
    await added(drop, 'a.jpg')
    drop.reading = false
    drop.settle()
    await expect.poll(() => text('h2')).toBe('Upload complete')
    expect(text('.status')).toBe('1 file added to /photos/2026.')
    expect(text('.current')).toBeNull()
  })

  it('sums up several files added', async () => {
    const { text } = await shown()
    const drop = begin(['a'])
    await added(drop, 'a.jpg')
    await added(drop, 'b.jpg')
    drop.reading = false
    drop.settle()
    await expect.poll(() => text('.status')).toBe('2 files added to /a.')
  })

  it('says so when a drop held no files', async () => {
    const { text } = await shown()
    const drop = begin(['a'])
    drop.reading = false
    drop.settle()
    await expect.poll(() => text('.status')).toBe('No files were found.')
  })

  it('hides on Close while uploading, & comes back when done (FR-011)', async () => {
    const { dialog, button } = await shown()
    const drop = begin(['a'])
    await expect.poll(() => dialog.open).toBe(true)
    button('Close')!.click()
    await expect.poll(() => dialog.open).toBe(false)
    expect(uploads.drops).toEqual([drop])
    drop.settle()
    await expect.poll(() => dialog.open).toBe(true)
  })

  it('hides on Esc while uploading, & comes back when done', async () => {
    const { dialog } = await shown()
    const drop = begin(['a'])
    await expect.poll(() => dialog.open).toBe(true)
    await userEvent.keyboard('{Escape}')
    await expect.poll(() => dialog.open).toBe(false)
    drop.settle()
    await expect.poll(() => dialog.open).toBe(true)
  })

  it('forgets the session on Close once done (FR-013)', async () => {
    const { dialog, button } = await shown()
    const drop = begin(['a'])
    await added(drop, 'a.txt')
    drop.settle()
    await expect.poll(() => dialog.open).toBe(true)
    button('Close')!.click()
    await expect.poll(() => dialog.open).toBe(false)
    expect(uploads.drops).toEqual([])
  })

  it('asks before the page is left only while uploading (FR-012)', async () => {
    await shown()
    const leave = () => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    const drop = begin(['a'])
    flushSync()
    expect(leave()).toBe(false)
    drop.settle()
    flushSync()
    expect(leave()).toBe(true)
  })
})

describe('UploadsDialog with failures (014 US2)', () => {
  /** Runs one item of `drop` named `path` that fails for `reason`. */
  const failing = (drop: ReturnType<typeof begin>, path: string, reason: string) => (
    drop.found(path).run(async () => {
      throw new Error(reason)
    })
  )

  it('marks a failed file with its reason, apart from its path', async () => {
    const { dialog, lines } = await shown()
    const drop = begin(['a'])
    await failing(drop, 'trip/b.jpg', 'Graph down.')
    await expect.poll(lines).toEqual(['✗ trip/b.jpg: Graph down.'])
    expect(dialog.querySelector('ol li .reason')?.textContent).toBe('Graph down.')
  })

  it('sums up what was added & what failed', async () => {
    const { text } = await shown()
    const drop = begin(['a'])
    for(let idx = 0; idx < 18; idx++) await added(drop, `${idx}.txt`)
    await failing(drop, 'x.txt', 'No.')
    await failing(drop, 'y.txt', 'No.')
    drop.reading = false
    drop.settle()
    await expect.poll(() => text('.status')).toBe('18 files added, 2 failed.')
  })

  it('sums up one of each in the singular', async () => {
    const { text } = await shown()
    const drop = begin(['a'])
    await added(drop, 'a.txt')
    await failing(drop, 'b.txt', 'No.')
    drop.settle()
    await expect.poll(() => text('.status')).toBe('1 file added, 1 failed.')
  })

  it('keeps failed files listed once done, until closed (FR-013)', async () => {
    const { lines } = await shown()
    const drop = begin(['a'])
    await failing(drop, 'b.txt', 'No.')
    drop.settle()
    await expect.poll(lines).toEqual(['✗ b.txt: No.'])
  })
})

describe('UploadsDialog’s Stop (014 US3)', () => {
  it('offers Stop while uploading, which stops', async () => {
    const { button } = await shown()
    begin(['a'])
    await expect.poll(() => button('Stop')).not.toBeNull()
    button('Stop')!.click()
    expect(uploads.stopping).toBe(true)
  })

  it('disables Stop once stopping, saying so', async () => {
    const { button } = await shown()
    begin(['a'])
    stop()
    await expect.poll(() => button('Stopping…')?.disabled).toBe(true)
    expect(button('Stop')).toBeNull()
  })

  it('sums up a stopped drop, without Stop', async () => {
    const { text, button } = await shown()
    const drop = begin(['a'])
    for(let idx = 0; idx < 10; idx++) await added(drop, `${idx}.txt`)
    drop.found('rest.txt')
    stop()
    drop.settle()
    await expect.poll(() => text('h2')).toBe('Upload stopped')
    expect(text('.status')).toBe('Stopped after adding 10 files.')
    expect(button('Stop')).toBeNull()
    expect(button('Stopping…')).toBeNull()
  })

  it('offers no Stop once done', async () => {
    const { text, button } = await shown()
    const drop = begin(['a'])
    await added(drop, 'a.txt')
    drop.settle()
    await expect.poll(() => text('h2')).toBe('Upload complete')
    expect(button('Stop')).toBeNull()
  })
})

describe('UploadsDialog’s buttons', () => {
  const rect = (el: Element) => el.getBoundingClientRect()
  const flush = (menu: Element, button: Element) => (
    rect(menu).right - parseFloat(getComputedStyle(menu).paddingInlineEnd) - rect(button).right
  )

  it('shows Close, then Stop, flush right while uploading', async () => {
    const { dialog, button } = await shown()
    begin(['a'])
    await expect.poll(() => button('Stop')).not.toBeNull()
    const close = button('Close')!
    const stop = button('Stop')!
    const menu = stop.closest('menu')!
    expect(rect(close).right).toBeLessThanOrEqual(rect(stop).left)
    expect(rect(close).top).toBe(rect(stop).top)
    expect(Math.abs(flush(menu, stop))).toBeLessThanOrEqual(1)
    expect(dialog.open).toBe(true)
  })

  it('keeps Close at the right once done', async () => {
    const { button } = await shown()
    begin(['a']).settle()
    await expect.poll(() => button('Close')).not.toBeNull()
    await expect.poll(() => button('Stop')).toBeNull()
    const close = button('Close')!
    expect(Math.abs(flush(close.closest('menu')!, close))).toBeLessThanOrEqual(1)
  })
})
