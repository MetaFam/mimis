import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import VersionsTable from './VersionsTable.svelte'

const { versions, version } = vi.hoisted(() => {
  const version = (n: number, extra = {}) => ({
    cid: `bafyV${n}`,
    size: 1024 * n,
    createdAt: `2026-11-0${(n % 9) + 1}T12:00:00.000Z`,
    published: true,
    current: false,
    authors: ['0xaaa'],
    ...extra,
  })
  return {
    version,
    versions: vi.fn<(where?: { path: Array<string>, content: string }) => Promise<Array<ReturnType<typeof version>>>>(() => Promise.resolve([
      version(3, { current: true, published: false }), version(2), version(1),
    ])),
  }
})

vi.mock('#lib/remotes/versions.remote.js', () => ({ versions }))

const { publishedVersions } = vi.hoisted(() => ({
  publishedVersions: vi.fn(() => Promise.resolve([
    { cid: 'bafyP2', size: 2, published: true, current: true, authors: ['0xa'] },
    { cid: 'bafyP1', size: 1, published: true, current: false, authors: ['0xa'] },
  ])),
}))
vi.mock('#lib/remotes/published.remote.js', () => ({ publishedVersions }))

const content = {
  id: 7, uuid: 'u7', cid: 'bafyV3', type: 'image/png', size: 3072, spot: 2, versions: 3,
}
const open = vi.fn()
const onerror = vi.fn()
const href = ({ cid }: { cid: string }) => `/a/hat/?content=u7&version=${cid}`

afterEach(() => {
  document.body.innerHTML = ''
  open.mockClear()
  onerror.mockClear()
  versions.mockClear()
})

const shown = async () => {
  await render(VersionsTable, { props: { path: ['a', 'hat'], content, href, open, onerror } })
  return vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLTableRowElement>('[data-screen="E"] tbody tr')]
    expect(found.length).toBeGreaterThan(0)
    return found
  })
}

describe('VersionsTable (US4)', () => {
  it('asks for the Content’s versions by its uuid', async () => {
    await shown()
    expect(versions).toHaveBeenCalledWith({ path: ['a', 'hat'], content: 'u7' })
  })

  it('lists the versions in order, with when, who, size, & whether published (FR-013)', async () => {
    const rows = await shown()
    const cells = (selector: string) => rows.map((row) => row.querySelector(selector)!.textContent!.trim())
    expect(rows).toHaveLength(3)
    expect(cells('.authors')).toEqual(['0xaaa', '0xaaa', '0xaaa'])
    expect(cells('.size')).toEqual(['3.0 KiB', '2.0 KiB', '1.0 KiB'])
    expect(cells('.state')).toEqual(['unpublished', 'published', 'published'])
    expect(rows.map((row) => row.querySelector('time')!.getAttribute('datetime')))
    .toEqual(['2026-11-04T12:00:00.000Z', '2026-11-03T12:00:00.000Z', '2026-11-02T12:00:00.000Z'])
    expect(rows.map((row) => row.classList.contains('current'))).toEqual([true, false, false])
  })

  it('links each version to its address, opening it on a plain click', async () => {
    const rows = await shown()
    const link = rows[2].querySelector('a')!
    expect(link.getAttribute('href')).toBe('/a/hat/?content=u7&version=bafyV1')
    link.click()
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ cid: 'bafyV1' }))
  })

  it('reports a failure to read the versions', async () => {
    versions.mockImplementationOnce(() => Promise.reject(new Error('No graph.')))
    await render(VersionsTable, { props: { path: ['a', 'hat'], content, href, open, onerror } })
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('No graph.'))
  })

  it('scrolls a long history, rather than growing the page', async () => {
    versions.mockImplementationOnce(() => Promise.resolve(
      Array.from({ length: 50 }, (_, n) => version(50 - n, { current: n === 0 })),
    ))
    const rows = await shown()
    expect(rows).toHaveLength(50)
    const box = document.querySelector<HTMLElement>('[data-screen="E"]')!
    expect(box.scrollHeight).toBeGreaterThan(box.clientHeight)
  })
})

describe('a published Content’s versions (R7)', () => {
  it('reads them from the device’s published tree, without saved times', async () => {
    const published = { author: '0xa', device: 'd1' }
    await render(VersionsTable, { props: { path: ['a', 'hat'], content, href, open, onerror, published } })
    await vi.waitFor(() => expect(document.querySelectorAll('[data-screen="E"] tbody tr')).toHaveLength(2))
    expect(publishedVersions).toHaveBeenCalledWith({ ...published, path: ['a', 'hat'], content: 'u7' })
    expect(versions).not.toHaveBeenCalled()
    expect(document.querySelector('tbody tr a')!.textContent).toBe('…bafyP2'.slice(0, 1) + 'bafyP2'.slice(-8))
    expect(document.querySelector('tbody time')).toBeNull()
  })
})
