import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import { render } from 'vitest-browser-svelte'
import { settings, shareGateway } from '#lib/settings.svelte.js'
import ConfigDialog from './ConfigDialog.svelte'

const button = () => (
  [...document.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === 'Open Mïmis links here')
)
const handler = (value: unknown) => {
  Object.defineProperty(navigator, 'registerProtocolHandler', { value, configurable: true })
}

const labeled = (dialog: Element, label: string) => (
  [...dialog.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === label)!
)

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

describe('Details Zoom (019 T027)', () => {
  const { detailsZoom } = settings
  const stored = { ...localStorage }
  const prevent = (evt: Event) => evt.preventDefault()
  const field = (label: string) => (
    [...document.querySelectorAll('label')]
    .find((each) => each.querySelector('span')?.textContent === label)!
    .querySelector('input')!
  )
  const opened = async () => {
    await render(ConfigDialog)
    const dialog = document.querySelector<HTMLDialogElement>('dialog#config')!
    dialog.showModal()
    return dialog
  }

  beforeEach(() => {
    document.addEventListener('submit', prevent)
  })

  afterEach(() => {
    document.removeEventListener('submit', prevent)
    settings.detailsZoom = detailsZoom
    localStorage.clear()
    Object.entries(stored).forEach(([key, value]) => localStorage.setItem(key, value))
  })

  it('discards a changed Details Zoom on Cancel', async () => {
    const dialog = await opened()
    await userEvent.fill(field('Details Zoom'), '3')
    await userEvent.click(labeled(dialog, 'Cancel'))
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(settings.detailsZoom).toBe(detailsZoom)
  })
})

describe('the gateway setting, as the server sees it (019 R3)', () => {
  const name = 'mimis-setting-ipfs-url-pattern'
  const { ipfsURLPattern } = settings
  const stored = localStorage.getItem(name)
  const cookie = () => {
    const found = document.cookie.split('; ').find((each) => each.startsWith(`${name}=`))
    return found && decodeURIComponent(found.slice(name.length + 1))
  }

  afterEach(() => {
    settings.ipfsURLPattern = ipfsURLPattern
    if(stored == null) localStorage.removeItem(name)
    else localStorage.setItem(name, stored)
    shareGateway()
  })

  it('shares one that was already stored', () => {
    localStorage.setItem(name, 'http://{cid}.ipfs.example:8888{path}')
    shareGateway()
    expect(cookie()).toBe('http://{cid}.ipfs.example:8888{path}')
  })

  it('shares one on saving it, & drops it on clearing it', () => {
    settings.ipfsURLPattern = 'http://{cid}.ipfs.example:8888{path}'
    settings.save('ipfsURLPattern')
    expect(cookie()).toBe('http://{cid}.ipfs.example:8888{path}')
    settings.ipfsURLPattern = ''
    settings.save('ipfsURLPattern')
    expect(cookie()).toBeUndefined()
  })
})
