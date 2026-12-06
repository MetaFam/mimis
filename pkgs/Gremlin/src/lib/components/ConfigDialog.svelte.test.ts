import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { settings } from '#lib/settings.svelte.js'
import ConfigDialog from './ConfigDialog.svelte'

const button = () => (
  [...document.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === 'Open Mïmis links here')
)
const handler = (value: unknown) => {
  Object.defineProperty(navigator, 'registerProtocolHandler', { value, configurable: true })
}

afterEach(() => {
  document.body.innerHTML = ''
  delete (navigator as Partial<Navigator>).registerProtocolHandler
})

describe('opening Mïmis links here (R8)', () => {
  it('registers the site for web+mimis links', async () => {
    const register = vi.fn()
    handler(register)
    await render(ConfigDialog)
    button()!.click()
    expect(register).toHaveBeenCalledWith('web+mimis', `${location.origin}/?link=%s`)
  })

  it('isn’t offered where the browser can’t', async () => {
    handler(undefined)
    await render(ConfigDialog)
    expect(button()).toBeUndefined()
  })
})

describe('closing without saving (B7)', () => {
  const debugging = settings.debugging
  // Save’s form has no `preventDefault`, & would navigate the test page.
  const prevent = (evt: Event) => evt.preventDefault()

  beforeEach(() => {
    vi.spyOn(settings, 'save').mockImplementation(() => {})
    document.addEventListener('submit', prevent)
  })

  afterEach(() => {
    document.removeEventListener('submit', prevent)
    settings.debugging = debugging
    vi.restoreAllMocks()
  })

  const opened = async () => {
    const dialog = document.querySelector<HTMLDialogElement>('dialog#config')!
    dialog.showModal()
    const box = dialog.querySelector<HTMLInputElement>('input[type="checkbox"]')!
    return { dialog, box }
  }
  const labeled = (dialog: Element, label: string) => (
    [...dialog.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === label)!
  )

  it.each([
    ['✘', (dialog: HTMLDialogElement) => userEvent.click(labeled(dialog, '✘'))],
    ['Cancel', (dialog: HTMLDialogElement) => userEvent.click(labeled(dialog, 'Cancel'))],
    ['Escape', () => userEvent.keyboard('{Escape}')],
  ])('discards edits on %s', async (_, close) => {
    await render(ConfigDialog)
    const { dialog, box } = await opened()
    // A click outside its box closes it, & `.click()` lands at (0, 0).
    await userEvent.click(box)
    expect(dialog.open).toBe(true)
    expect(box.checked).toBe(!debugging)
    await close(dialog)
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    await opened()
    await vi.waitFor(() => expect(box.checked).toBe(debugging))
    expect(settings.save).not.toHaveBeenCalled()
    expect(settings.debugging).toBe(debugging)
  })

  it('keeps what was saved', async () => {
    await render(ConfigDialog)
    const { dialog, box } = await opened()
    await userEvent.click(box)
    await userEvent.click(labeled(dialog, 'Save'))
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(settings.save).toHaveBeenCalled()
    await opened()
    await vi.waitFor(() => expect(box.checked).toBe(!debugging))
    expect(settings.debugging).toBe(!debugging)
  })
})
