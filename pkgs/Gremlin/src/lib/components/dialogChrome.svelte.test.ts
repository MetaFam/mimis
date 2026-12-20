import '../../routes/app.css'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { page, userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { settings } from '#lib/settings.svelte.js'
import type { DirNode } from '../../types'
import NewSpot from './NewSpot.svelte'
import NewFiles from './NewFiles.svelte'
import ImportDirectoryDialog from './ImportDirectoryDialog.svelte'
import RenameDialog from './RenameDialog.svelte'
import ConfigDialog from './ConfigDialog.svelte'
import PublishDialog from './PublishDialog.svelte'
import ErrorDialog from './ErrorDialog.svelte'

const ME = '0xB0B0000000000000000000000000000000000001'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  spotId: vi.fn(async () => 1),
  upsertSpot: vi.fn(async () => ({})),
  addFiles: vi.fn(async () => {}),
  spiderDirHandles: vi.fn(),
  fileTreeToCIDTree: vi.fn(async () => null),
  renameSpot: vi.fn(async () => ({ path: ['hats'] })),
  pending: vi.fn(),
  stage: vi.fn(),
  preparePublish: vi.fn(),
  commitPublish: vi.fn(),
  signTypedData: vi.fn(),
  getConnection: vi.fn(),
}))

vi.mock('#lib/remotes/listing.remote.js', () => ({
  listing: vi.fn(() => ({ refresh: mocks.refresh })),
}))
vi.mock('#lib/remotes/spotId.remote.js', () => ({ spotId: mocks.spotId }))
vi.mock('#lib/remotes/upsertSpot.remote.js', () => ({ upsertSpot: mocks.upsertSpot }))
vi.mock('#lib/ipfs.js', async (original) => (
  { ...await original<object>(), addFiles: mocks.addFiles }
))
vi.mock('#lib/dirHandles2JSTree.js', () => ({ spiderDirHandles: mocks.spiderDirHandles }))
vi.mock('#lib/fileTree2CIDTree.js', () => ({ fileTreeToCIDTree: mocks.fileTreeToCIDTree }))
vi.mock('#lib/remotes/renameSpot.remote.js', () => ({ renameSpot: mocks.renameSpot }))
vi.mock('#lib/remotes/pending.remote.js', () => ({ pending: mocks.pending }))
vi.mock('#lib/remotes/stage.remote.js', () => ({ stage: mocks.stage }))
vi.mock('#lib/remotes/preparePublish.remote.js', () => ({ preparePublish: mocks.preparePublish }))
vi.mock('#lib/remotes/commitPublish.remote.js', () => ({ commitPublish: mocks.commitPublish }))
vi.mock('@wagmi/core', () => ({
  signTypedData: mocks.signTypedData, getConnection: mocks.getConnection,
}))
vi.mock('#lib/appkit.js', () => ({ getWagmiAdapter: () => ({ wagmiConfig: {} }) }))

const DEAD = 'ws://dead:1'
const saved = {
  janusGraphURL: settings.janusGraphURL,
  publicJanusGraphURL: settings.publicJanusGraphURL,
  debugging: settings.debugging,
}

const tree = (): DirNode => ({
  type: 'directory',
  title: 'dir',
  size: 2,
  childCount: 2,
  selected: true,
  expanded: true,
  children: [
    { type: 'file', title: 'héllo.txt', size: 1, childCount: 0, selected: true },
    { type: 'file', title: 'b.txt', size: 1, childCount: 0, selected: true },
  ],
})

const shown = async (find: () => HTMLDialogElement | null | undefined) => (
  vi.waitFor(() => {
    const dialog = find()
    expect(dialog?.open).toBe(true)
    return dialog!
  })
)
const byId = (id: string) => () => document.querySelector<HTMLDialogElement>(`dialog#${id}`)
const byLegend = (text: string) => () => (
  [...document.querySelectorAll<HTMLDialogElement>('dialog')]
  .find((dialog) => (
    [...dialog.querySelectorAll('legend')]
    .some((legend) => legend.closest('dialog') === dialog && legend.textContent === text)
  ))
)
const own = <T extends Element>(dialog: HTMLDialogElement, selector: string) => (
  [...dialog.querySelectorAll<T>(selector)].filter((el) => el.closest('dialog') === dialog)
)
const typeInto = (input: HTMLInputElement, value: string) => {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}
const labeled = (dialog: HTMLDialogElement, label: string, bar = 'menu') => (
  own<HTMLButtonElement>(dialog, `${bar} button`).find(({ textContent }) => textContent?.trim() === label)!
)
const pair = (dialog: HTMLDialogElement, [act, dis]: [string, string], bar?: string) => {
  const action = labeled(dialog, act, bar)
  const dismiss = labeled(dialog, dis, bar)
  expect(action).toBeDefined()
  expect(dismiss).toBeDefined()
  return { action, dismiss, menu: action.closest('menu')! }
}
const close = (dialog: HTMLDialogElement) => (
  dialog.querySelector<HTMLButtonElement>(':scope > button.close')!
)
const rect = (el: Element) => el.getBoundingClientRect()
/** The right edge of a menu’s content box. */
const inner = (menu: Element) => rect(menu).right - parseFloat(getComputedStyle(menu).paddingInlineEnd)
const reference = (cls: string) => {
  const button = document.createElement('button')
  button.className = cls
  document.body.appendChild(button)
  const { backgroundColor } = getComputedStyle(button)
  button.remove()
  return backgroundColor
}
const scheme = (value: string) => {
  document.documentElement.style.colorScheme = value
}
const marks = () => document.querySelector('#files')?.textContent?.match(/✅|❌|▣/g)?.join('')

/** Shows Files to Import by picking & spidering a directory. */
const importing = async () => {
  await render(ImportDirectoryDialog, { props: { path: [] } })
  const dialog = await shown(() => {
    byId('begin-dir')()?.showModal()
    return byId('begin-dir')()
  })
  ;[...dialog.querySelectorAll('button')].find(({ textContent }) => (
    textContent?.includes('Select Directory')
  ))!.click()
  await vi.waitFor(() => expect(dialog.textContent).toContain('Selected…'))
  own<HTMLButtonElement>(dialog, 'button.add')[0].click()
  await vi.waitFor(() => expect(dialog.querySelector('#files')).not.toBeNull())
  return dialog
}
const tool = async (title: string, legend: string, prepare = async () => {}) => {
  await importing()
  await prepare()
  document.querySelector<HTMLButtonElement>(`button[title="${title}"]`)!.click()
  const dialog = await shown(byLegend(legend))
  return { dialog, before: marks() }
}

type Case = {
  name: string
  /** The action’s & the dismiss button’s labels. */
  labels: [string, string]
  /** Which of its menus holds them, where it has more than one. */
  bar?: string
  /** Renders & shows it, resolving once it’s open with its buttons. */
  open: () => Promise<HTMLDialogElement>
  /** True if what dismissing should skip happened anyway. */
  applied: () => boolean
  /** Where focus lands on open, or undefined where nothing opens anew. */
  focused?: (dialog: HTMLDialogElement) => Element | null
  /** Puts the action in its disabled state. */
  disable?: (dialog: HTMLDialogElement) => void
}

let before: string | undefined
const dialogs: Array<Case> = [
  {
    name: 'Add Spot',
    labels: ['Add', 'Cancel'],
    open: async () => {
      await render(NewSpot, { props: { path: [] } })
      const dialog = await shown(() => {
        byId('add-spot')()?.showModal()
        return byId('add-spot')()
      })
      return dialog
    },
    applied: () => mocks.upsertSpot.mock.calls.length > 0,
    focused: (dialog) => dialog.querySelector('input[name="path"]'),
    disable: (dialog) => typeInto(dialog.querySelector('input')!, ''),
  },
  {
    name: 'Add Files',
    labels: ['Add', 'Cancel'],
    open: async () => {
      await render(NewFiles, { props: { path: [] } })
      return shown(() => {
        byId('add-files')()?.showModal()
        return byId('add-files')()
      })
    },
    applied: () => mocks.addFiles.mock.calls.length > 0,
    focused: (dialog) => dialog.querySelector('input[type="file"]'),
    disable: () => {},
  },
  {
    name: 'Directory to Spider',
    labels: ['Spider', 'Cancel'],
    open: async () => {
      await render(ImportDirectoryDialog, { props: { path: [] } })
      return shown(() => {
        byId('begin-dir')()?.showModal()
        return byId('begin-dir')()
      })
    },
    applied: () => mocks.spiderDirHandles.mock.calls.length > 0,
    focused: (dialog) => dialog.querySelector('input[name="gitignores"]'),
    disable: () => {},
  },
  {
    name: 'Files to Import',
    labels: ['Import', 'Cancel'],
    open: importing,
    applied: () => mocks.fileTreeToCIDTree.mock.calls.length > 0,
  },
  {
    name: 'Regex to Unselect',
    labels: ['Unselect', 'Cancel'],
    open: async () => {
      const { dialog, before: was } = await tool('Filter', 'Regex to Unselect')
      before = was
      return dialog
    },
    applied: () => marks() !== before,
    focused: (dialog) => dialog.querySelector('input[name="regex"]'),
  },
  {
    name: 'Clear Unselected',
    labels: ['Clear', 'Cancel'],
    open: async () => {
      // One file unselected, so a Clear that ran would remove it.
      const { dialog, before: was } = await tool('Erase Unselected', 'Clear Unselected', async () => {
        document.querySelector<HTMLElement>('#files ol li dd[data-for="selected"]')!.click()
        await vi.waitFor(() => expect(marks()).toContain('❌'))
      })
      before = was
      return dialog
    },
    applied: () => marks() !== before,
    focused: (dialog) => (
      own<HTMLButtonElement>(dialog, 'button').find(({ textContent }) => textContent === 'Clear') ?? null
    ),
  },
  {
    name: 'Rename',
    labels: ['Rename', 'Cancel'],
    open: async () => {
      await render(RenameDialog, { props: { path: [], name: 'hatz' } })
      const dialog = await shown(() => document.querySelector('dialog'))
      typeInto(dialog.querySelector('input')!, 'hats')
      return dialog
    },
    applied: () => mocks.renameSpot.mock.calls.length > 0,
    focused: (dialog) => dialog.querySelector('input'),
    disable: (dialog) => typeInto(dialog.querySelector('input')!, ''),
  },
  {
    name: 'Settings',
    labels: ['Save', 'Cancel'],
    open: async () => {
      vi.spyOn(settings, 'save').mockImplementation(() => {})
      await render(ConfigDialog)
      return shown(() => {
        byId('config')()?.showModal()
        return byId('config')()
      })
    },
    applied: () => vi.mocked(settings.save).mock.calls.length > 0,
    focused: (dialog) => dialog.querySelector('input[type="checkbox"]'),
  },
  {
    name: 'Publish',
    labels: ['Publish', 'Cancel'],
    // The same buttons head the list too; the form’s are the ones laid out by the rules.
    bar: 'form menu',
    open: async () => {
      await render(PublishDialog, { props: { me: ME } })
      const dialog = byId('publish')()!
      dialog.showModal()
      await vi.waitFor(() => expect(own(dialog, 'button.add')).toHaveLength(2))
      return dialog
    },
    applied: () => (
      mocks.preparePublish.mock.calls.length + mocks.signTypedData.mock.calls.length > 0
    ),
    // Only the ✘ is there to focus before the pending Spots load.
    focused: (dialog) => (
      own<HTMLButtonElement>(dialog, 'button').find(({ textContent }) => textContent === '✘') ?? null
    ),
  },
  {
    name: 'Connection-error prompt',
    labels: ['Ok', 'Cancel'],
    open: async () => {
      settings.janusGraphURL = DEAD
      settings.publicJanusGraphURL = 'wss://public:2'
      await render(ErrorDialog, { props: { error: 'Connection Error: refused' } })
      return shown(() => document.querySelector('dialog'))
    },
    applied: () => settings.janusGraphURL !== DEAD,
    focused: (dialog) => dialog.querySelector('input'),
  },
]

beforeEach(() => {
  Object.assign(window, {
    showDirectoryPicker: vi.fn(async () => ({ name: 'dir' })),
  })
  mocks.spiderDirHandles.mockImplementation(async () => tree())
  mocks.pending.mockImplementation(() => Object.assign(
    Promise.resolve({
      staged: [{ id: 1, uuid: 'u1', path: [], isNew: true, staged: true, added: 1, removed: 0 }],
      unstaged: [],
    }),
    { refresh: vi.fn() },
  ))
  mocks.getConnection.mockReturnValue({ address: ME })
  // A form without a handler of its own would navigate the test page away.
  document.addEventListener('submit', prevent)
})

const prevent = (evt: Event) => evt.preventDefault()

afterEach(async () => {
  document.removeEventListener('submit', prevent)
  document.body.innerHTML = ''
  document.documentElement.style.colorScheme = ''
  Object.assign(settings, saved)
  vi.clearAllMocks()
  vi.restoreAllMocks()
  await page.viewport(414, 896)
})

describe.each(dialogs)('opening: $name', ({ open, focused }) => {
  it('opens, with focus where it’s always landed', async () => {
    const dialog = await open()
    expect(dialog.open).toBe(true)
    if(focused) {
      const expected = focused(dialog)
      expect(expected).not.toBeNull()
      expect(document.activeElement).toBe(expected)
    }
  })
})

describe.each(dialogs)('layout: $name', ({ open, labels, bar }) => {
  it('holds the action, then the dismiss button, in its markup (S4)', async () => {
    const { action, dismiss } = pair(await open(), labels, bar)
    expect(action.compareDocumentPosition(dismiss) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows the dismiss button, then the action, flush right on one row (L3, L4)', async () => {
    const { action, dismiss, menu } = pair(await open(), labels, bar)
    expect(rect(dismiss).right).toBeLessThanOrEqual(rect(action).left)
    expect(rect(dismiss).top).toBe(rect(action).top)
    expect(Math.abs(inner(menu) - rect(action).right)).toBeLessThanOrEqual(1)
  })

  it('puts nothing of its form below the menu (L6)', async () => {
    const { menu } = pair(await open(), labels, bar)
    const below = [...menu.closest('form')!.querySelectorAll('*')].filter((el) => (
      !menu.contains(el) && rect(el).height > 0 && rect(el).top >= rect(menu).bottom
    ))
    expect(below).toEqual([])
  })

  it('wraps right-aligned when narrow (L5)', async () => {
    await page.viewport(280, 600)
    const { menu } = pair(await open(), labels, bar)
    const rows = Map.groupBy(
      [...menu.querySelectorAll('button')].filter((el) => rect(el).width > 0),
      (el) => Math.round(rect(el).top),
    )
    for(const row of rows.values()) {
      const right = Math.max(...row.map((el) => rect(el).right))
      expect(Math.abs(inner(menu) - right)).toBeLessThanOrEqual(1)
    }
  })
})

describe.each(dialogs)('color: $name', ({ open, labels, bar, disable }) => {
  it.each(['light', 'dark'])('is green to act & red to dismiss in %s (C1, C2)', async (value) => {
    scheme(value)
    const { action, dismiss } = pair(await open(), labels, bar)
    expect(reference('add')).not.toBe(reference('cancel'))
    expect(getComputedStyle(action).backgroundColor).toBe(reference('add'))
    expect(getComputedStyle(dismiss).backgroundColor).toBe(reference('cancel'))
  })

  it.skipIf(!disable)('stays green, dimmed, when it can’t act (C3)', async () => {
    const dialog = await open()
    disable!(dialog)
    const { action } = pair(dialog, labels, bar)
    await vi.waitFor(() => expect(action.disabled).toBe(true))
    expect(getComputedStyle(action).backgroundColor).toBe(reference('add'))
    expect(Number(getComputedStyle(action).opacity)).toBeLessThan(1)
  })
})

describe.each(dialogs)('✘: $name', ({ name, open, applied, focused }) => {
  it('ends the dialog with a ✘ named “Close dialog” (S1, S2, S3)', async () => {
    const dialog = await open()
    const x = close(dialog)
    expect(x).not.toBeNull()
    expect(dialog.lastElementChild).toBe(x)
    expect(x.textContent).toBe('✘')
    expect(x.type).toBe('button')
    const named = own(dialog, 'button').filter((el) => (
      el.getAttribute('aria-label') === 'Close dialog'
    ))
    expect(named).toEqual([x])
    await expect.element(page.elementLocator(x)).toHaveAccessibleName('Close dialog')
  })

  it.each([414, 280])('sits in the top-right corner, over nothing, at %ipx (L1, L2)', async (width) => {
    await page.viewport(width, 600)
    const dialog = await open()
    const x = rect(close(dialog))
    const box = rect(dialog)
    const em = parseFloat(getComputedStyle(dialog).fontSize)
    expect(box.right - x.right).toBeLessThanOrEqual(em)
    expect(x.top - box.top).toBeLessThanOrEqual(em)
    const first = own(dialog, 'h2, legend, label, p')[0]
    expect(first).toBeDefined()
    const other = rect(first)
    const overlaps = (
      x.left < other.right && other.left < x.right
      && x.top < other.bottom && other.top < x.bottom
    )
    expect(overlaps).toBe(false)
  })

  it('closes on a click, applying nothing (S3, B1, B2)', async () => {
    const dialog = await open()
    const submitted = vi.fn()
    dialog.addEventListener('submit', submitted)
    close(dialog).click()
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(submitted).not.toHaveBeenCalled()
    expect(applied()).toBe(false)
  })

  it.each(['{Enter}', ' '])('closes when reached by Tab & pressed with %j (B3)', async (key) => {
    const dialog = await open()
    const x = close(dialog)
    for(let tabs = 0; tabs < 40 && document.activeElement !== x; tabs++) {
      await userEvent.tab()
    }
    expect(document.activeElement).toBe(x)
    await userEvent.keyboard(key)
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(applied()).toBe(false)
  })

  it.skipIf(!focused || name === 'Publish')('doesn’t take focus on open (B4)', async () => {
    const dialog = await open()
    expect(document.activeElement).not.toBe(close(dialog))
  })
})
