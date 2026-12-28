import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import uploads, { dismiss } from '#lib/uploads.svelte.js'
import ChoicesTable from './ChoicesTable.svelte'

const { ranking, place, addFiles, refresh, row } = vi.hoisted(() => {
  const refresh = vi.fn()
  const row = (id: number, cid: string, type: string) => (
    { id, uuid: cid, cid, type, size: 2048, spot: 9, versions: 1 }
  )
  return {
    row,
    refresh,
    ranking: vi.fn(() => Object.assign(
      Promise.resolve([
        { ...row(1, 'bafyA', 'image/svg+xml'), own: true },
        { ...row(2, 'bafyB', 'text/plain'), own: false },
        { ...row(3, 'bafyC', 'image/png'), own: false },
      ]),
      { refresh },
    )),
    place: vi.fn(async () => {}),
    addFiles: vi.fn(async () => []),
  }
})

vi.mock('#lib/remotes/ranking.remote.js', () => ({ ranking, place }))
vi.mock('#lib/remotes/listing.remote.js', () => ({
  listing: vi.fn(() => ({ refresh })),
}))
vi.mock('#lib/ipfs.js', () => ({ addFiles }))

afterEach(() => {
  for(const drop of uploads.drops) drop.settle()
  dismiss()
  document.body.innerHTML = ''
  place.mockClear()
  addFiles.mockClear()
  refresh.mockClear()
})

const contents = [row(1, 'bafyA', 'image/svg+xml'), row(2, 'bafyB', 'text/plain')]
const open = vi.fn()
const href = ({ uuid }: { uuid: string }) => `/image/hat/?content=${uuid}`

const shown = async (onerror = vi.fn()) => {
  await render(ChoicesTable, { props: { path: ['image', 'hat'], contents, href, open, onerror } })
  const rows = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLTableRowElement>('.alternatives tbody tr')]
    expect(found).toHaveLength(3)
    return found
  })
  const button = (row: number, title: string) => (
    rows[row].querySelector<HTMLButtonElement>(`button[title="${title}"]`)!
  )
  return { rows, button, onerror }
}

/** Drags row `from` & drops it on row `to`, as a browser would. */
const drag = (rows: Array<HTMLElement>, from: number, to: number) => {
  const data = new DataTransfer()
  rows[from].dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: data }))
  const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data })
  rows[to].dispatchEvent(over)
  const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
  rows[to].dispatchEvent(drop)
  return { over, drop }
}

describe('ChoicesTable', () => {
  it('lists every Content best first, with its type, size, & layer (FR-016)', async () => {
    const { rows } = await shown()
    const cells = (selector: string) => rows.map((row) => row.querySelector(selector)!.textContent)
    expect(cells('.rank')).toEqual(['1', '2', '3'])
    expect(cells('.type')).toEqual(['image/svg+xml', 'text/plain', 'image/png'])
    expect(cells('.size')).toEqual(['2.0 KiB', '2.0 KiB', '2.0 KiB'])
    expect(cells('.owner')).toEqual(['yours', 'mounted', 'mounted'])
    expect(rows[0].querySelector('img')!.dataset.src).toContain('bafyA')
    expect(rows[0].querySelector('img')!.dataset.image).toBeDefined()
    expect(rows[1].querySelector('img')).toBeNull()
    expect(cells('.versions')).toEqual(['1', '1', '1'])
  })

  it('links each row to its Content’s own view, & opens it on a plain click (US2)', async () => {
    open.mockClear()
    const { rows } = await shown()
    const links = rows[2].querySelectorAll('a')
    expect([...links].map((link) => link.getAttribute('href')))
    .toEqual(['/image/hat/?content=bafyC', '/image/hat/?content=bafyC'])
    links[1].click()
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ cid: 'bafyC' }))
  })

  it('can’t move the first up or the last down', async () => {
    const { button } = await shown()
    expect(button(0, 'Move up').disabled).toBe(true)
    expect(button(0, 'Move down').disabled).toBe(false)
    expect(button(2, 'Move down').disabled).toBe(true)
  })

  it.each([
    { row: 1, title: 'Move up', index: 0 },
    { row: 1, title: 'Move down', index: 2 },
  ])('moves Content $row to $index with “$title”', async ({ row, title, index }) => {
    const { button } = await shown()
    button(row, title).click()
    await vi.waitFor(() => (
      expect(place).toHaveBeenCalledWith({ path: ['image', 'hat'], content: 2, index })
    ))
  })

  it.each([
    { from: 2, to: 0 },
    { from: 0, to: 1 },
  ])('moves the row dragged from $from to $to into its place', async ({ from, to }) => {
    const { rows } = await shown()
    const { over, drop } = drag(rows, from, to)
    expect(over.defaultPrevented).toBe(true)
    expect(drop.defaultPrevented).toBe(true)
    await vi.waitFor(() => (
      expect(place).toHaveBeenCalledWith({ path: ['image', 'hat'], content: from + 1, index: to })
    ))
  })

  it('moves nothing for a row dropped on itself', async () => {
    const { rows } = await shown()
    drag(rows, 1, 1)
    expect(place).not.toHaveBeenCalled()
  })

  describe('files dropped on a row', () => {
    /** Drops `files` on `target`, after dragging them over it. */
    const dropFiles = (target: Element, ...files: Array<File>) => {
      const data = new DataTransfer()
      for(const file of files) data.items.add(file)
      const page = vi.fn()
      document.body.addEventListener('drop', page)
      const over = new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data })
      target.dispatchEvent(over)
      const drop = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })
      target.dispatchEvent(drop)
      document.body.removeEventListener('drop', page)
      return { over, drop, page }
    }
    const svg = (name = 'hat.svg') => new File(['<svg/>'], name, { type: 'image/svg+xml' })

    it('are a new version of its Content, not a page’s alternative', async () => {
      const { rows } = await shown()
      const { over, drop, page } = dropFiles(rows[0], svg('🎩 new hat.svg'))
      expect(over.defaultPrevented).toBe(true)
      expect(drop.defaultPrevented).toBe(true)
      expect(page).not.toHaveBeenCalled()
      await vi.waitFor(() => expect(addFiles).toHaveBeenCalled())
      const [[{ files, ...rest }]] = addFiles.mock.calls as unknown as (
        Array<[{ files: Array<File> }]>
      )
      expect(rest).toEqual({ path: ['image', 'hat'], onto: true, content: 'bafyA' })
      expect(files.map(({ name }) => name)).toEqual(['🎩 new hat.svg'])
      await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
      expect(place).not.toHaveBeenCalled()
      expect(uploads.drops.map(({ destination, state }) => ({ destination, state }))).toEqual([
        { destination: ['image', 'hat'], state: 'finished' },
      ])
      expect(uploads.drops[0].items.map(({ path, outcome }) => [path, outcome])).toEqual([
        ['🎩 new hat.svg', 'added'],
      ])
    })

    it('mark the row they’re over', async () => {
      const { rows } = await shown()
      const data = new DataTransfer()
      data.items.add(svg())
      rows[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }))
      await vi.waitFor(() => expect(rows[1].classList.contains('over')).toBe(true))
      rows[1].dispatchEvent(new DragEvent('dragleave', { bubbles: true, dataTransfer: data }))
      await vi.waitFor(() => expect(rows[1].classList.contains('over')).toBe(false))
    })

    it('fall through to the page below the rows, as new Contents', async () => {
      await shown()
      const { over, page } = dropFiles(document.querySelector('.alternatives label')!, svg())
      expect(over.defaultPrevented).toBe(false)
      expect(page).toHaveBeenCalled()
      expect(addFiles).not.toHaveBeenCalled()
    })

    it('version nothing if there’s more than one', async () => {
      const { rows, onerror } = await shown()
      const { page } = dropFiles(rows[0], svg('a.svg'), svg('b.svg'))
      expect(page).not.toHaveBeenCalled()
      expect(onerror).toHaveBeenCalledWith('Drop one file on a Content to add a version of it.')
      expect(addFiles).not.toHaveBeenCalled()
    })

    it('report a version the Spot refuses on its upload (014 US2)', async () => {
      const refused = '“text/plain” can’t be a version of “image/svg+xml”.'
      addFiles.mockRejectedValueOnce(new Error(refused))
      const { rows, onerror } = await shown()
      dropFiles(rows[0], new File(['hi'], 'hat.txt', { type: 'text/plain' }))
      await vi.waitFor(() => expect(uploads.drops[0]?.state).toBe('finished'))
      expect(uploads.drops[0].items.map(({ path, outcome, reason }) => [path, outcome, reason])).toEqual([
        ['hat.txt', 'failed', refused],
      ])
      expect(onerror).not.toHaveBeenCalled()
    })
  })

  it('shows the listing’s order, unmovable, when ranking fails', async () => {
    ranking.mockImplementationOnce(() => Object.assign(
      Promise.reject(new Error('Sign in to rank.')),
      { refresh },
    ))
    await render(ChoicesTable, { props: { path: ['image', 'hat'], contents, href, open } })
    await vi.waitFor(() => (
      expect(document.querySelector('.alternatives .note')?.textContent).toBe('Sign in to rank.')
    ))
    const rows = [...document.querySelectorAll('.alternatives tbody tr')]
    expect(rows.map((row) => row.querySelector('.type')!.textContent))
    .toEqual(['image/svg+xml', 'text/plain'])
    expect(rows.every((row) => row.getAttribute('draggable') === 'false')).toBe(true)
    expect(document.querySelector('.alternatives button')).toBeNull()
  })

  it('reports a failed move', async () => {
    place.mockRejectedValueOnce(new Error('Nope.'))
    const { button, onerror } = await shown()
    button(1, 'Move up').click()
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('Nope.'))
  })

  it('adds chosen files as alternatives on this Spot itself (FR-017)', async () => {
    await shown()
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!
    const data = new DataTransfer()
    data.items.add(new File(['<svg/>'], 'my hat.svg', { type: 'image/svg+xml' }))
    input.files = data.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
    await vi.waitFor(() => expect(addFiles).toHaveBeenCalled())
    const [[{ files, ...rest }]] = addFiles.mock.calls as unknown as (
      Array<[{ files: Array<File> }]>
    )
    expect(rest).toEqual({ path: ['image', 'hat'], alternative: true, onto: true })
    expect(files.map(({ name }) => name)).toEqual(['my hat.svg'])
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled())
  })
})

describe('a published Spot’s choices (R6)', () => {
  it('shows the listing’s Contents, with no ranking, moving or adding', async () => {
    ranking.mockClear()
    await render(ChoicesTable, {
      props: { path: ['a'], contents, href: () => '/a/', open, published: { author: '0xa', device: 'd' } },
    })
    await vi.waitFor(() => expect(document.querySelectorAll('table.choices tbody tr')).toHaveLength(2))
    expect(ranking).not.toHaveBeenCalled()
    expect(document.querySelectorAll('tr[draggable="true"]')).toHaveLength(0)
    expect(document.querySelector('.move, input[type="file"]')).toBeNull()
  })
})
