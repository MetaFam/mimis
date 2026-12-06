import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { settings } from '#lib/settings.svelte.js'
import ErrorDialog from './ErrorDialog.svelte'

const DEAD = 'ws://dead:1'
const PUBLIC = 'wss://public:2'
const saved = {
  janusGraphURL: settings.janusGraphURL,
  publicJanusGraphURL: settings.publicJanusGraphURL,
}
// The prompt’s form has no handler to stop it navigating the test page.
const prevent = (evt: Event) => evt.preventDefault()

beforeEach(() => {
  settings.janusGraphURL = DEAD
  settings.publicJanusGraphURL = PUBLIC
  document.addEventListener('submit', prevent)
})

afterEach(() => {
  document.removeEventListener('submit', prevent)
  document.body.innerHTML = ''
  Object.assign(settings, saved)
})

const shown = async (error: string) => {
  await render(ErrorDialog, { props: { error } })
  const dialog = await vi.waitFor(() => {
    const found = document.querySelector('dialog')
    expect(found?.open).toBe(true)
    return found!
  })
  const button = (label: string) => (
    [...dialog.querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === label)
  )
  return { dialog, button }
}

describe('ErrorDialog’s connection prompt', () => {
  it.each(['Cancel', '✘'])('keeps the connection on %s (FR-012)', async (label) => {
    const { dialog, button } = await shown('Connection Error: refused')
    button(label)!.click()
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(settings.janusGraphURL).toBe(DEAD)
  })

  it('switches to the public server on Ok', async () => {
    const { button } = await shown('Connection Error: refused')
    button('Ok')!.click()
    await vi.waitFor(() => expect(settings.janusGraphURL).toBe(PUBLIC))
  })
})

describe('ErrorDialog’s plain notice', () => {
  it('offers only Ok, with no ✘', async () => {
    const { dialog, button } = await shown('Something broke.')
    expect([...dialog.querySelectorAll('button')].map(({ textContent }) => textContent)).toEqual(['Ok'])
    expect(button('✘')).toBeUndefined()
    button('Ok')!.click()
    await vi.waitFor(() => expect(dialog.open).toBe(false))
  })
})
