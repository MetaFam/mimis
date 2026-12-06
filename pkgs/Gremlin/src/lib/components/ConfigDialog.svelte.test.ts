import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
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
