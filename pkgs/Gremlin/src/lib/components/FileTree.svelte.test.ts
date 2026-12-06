import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import type { DirNode } from '../../types'
import FileTree from './FileTree.svelte'

afterEach(() => {
  document.body.innerHTML = ''
})

const shown = async () => {
  // Deep state, as ImportDirectoryDialog holds it, so marks redraw.
  const tree = $state<DirNode>({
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
  const oncancel = vi.fn()
  await render(FileTree, { props: { tree, onsubmit: vi.fn(), oncancel } })
  const dialog = async (title: string, legend: string) => {
    document.querySelector<HTMLButtonElement>(`button[title="${title}"]`)!.click()
    return vi.waitFor(() => {
      const found = [...document.querySelectorAll('dialog')].find((each) => (
        each.querySelector('legend')?.textContent === legend
      ))
      expect(found?.open).toBe(true)
      return found!
    })
  }
  const button = (within: Element, label: string) => (
    [...within.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === label)!
  )
  return { dialog, button, oncancel }
}
const names = () => (
  [...document.querySelectorAll('#files dd[data-for="name"]')].map(({ textContent }) => textContent)
)
const marks = () => (
  [...document.querySelectorAll('#files dd[data-for="selected"]')].map(({ textContent }) => textContent?.trim())
)
const setRegex = (dialog: Element, value: string) => {
  const input = dialog.querySelector('input')!
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

describe('FileTree’s Regex to Unselect', () => {
  it('cancels with its required field empty (FR-015)', async () => {
    const { dialog, button } = await shown()
    const regex = await dialog('Filter', 'Regex to Unselect')
    button(regex, 'Cancel').click()
    await vi.waitFor(() => expect(regex.open).toBe(false))
    expect(marks()).toEqual(['✅', '✅', '✅'])
  })

  it.each(['Cancel', '✘'])('closes alone on %s, with a pattern typed (FR-010)', async (label) => {
    const { dialog, button, oncancel } = await shown()
    const regex = await dialog('Filter', 'Regex to Unselect')
    setRegex(regex, 'héllo')
    button(regex, label).click()
    await vi.waitFor(() => expect(regex.open).toBe(false))
    expect(marks()).toEqual(['✅', '✅', '✅'])
    expect(oncancel).not.toHaveBeenCalled()
    expect(document.querySelector('#files')).not.toBeNull()
  })

  it('unselects what matches', async () => {
    const { dialog, button } = await shown()
    const regex = await dialog('Filter', 'Regex to Unselect')
    setRegex(regex, '^h.llo')
    button(regex, 'Unselect').click()
    await vi.waitFor(() => expect(regex.open).toBe(false))
    // `walk` is asynchronous, & the dialog closes before it finishes.
    await vi.waitFor(() => expect(marks()).toEqual(['✅', '❌', '✅']))
  })
})

describe('FileTree’s Clear Unselected', () => {
  const unselectFirst = async () => {
    document.querySelectorAll<HTMLElement>('#files ol li dd[data-for="selected"]')[0].click()
    await vi.waitFor(() => expect(marks()).toEqual(['✅', '❌', '✅']))
  }

  it.each(['Cancel', '✘'])('closes alone on %s, removing nothing (FR-010)', async (label) => {
    const { dialog, button, oncancel } = await shown()
    await unselectFirst()
    const erase = await dialog('Erase Unselected', 'Clear Unselected')
    button(erase, label).click()
    await vi.waitFor(() => expect(erase.open).toBe(false))
    expect(names()).toEqual(['dir', 'héllo.txt', 'b.txt'])
    expect(oncancel).not.toHaveBeenCalled()
  })

  it('clears what’s unselected', async () => {
    const { dialog, button } = await shown()
    await unselectFirst()
    const erase = await dialog('Erase Unselected', 'Clear Unselected')
    button(erase, 'Clear').click()
    await vi.waitFor(() => expect(erase.open).toBe(false))
    expect(names()).toEqual(['dir', 'b.txt'])
  })
})
