import { describe, expect, it, vi } from 'vitest'
import { navigateOnClick } from '#lib/clicks.js'

const click = (init: Partial<MouseEvent> = {}) => ({
  button: 0,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  preventDefault: vi.fn(),
  stopPropagation: vi.fn(),
  ...init,
}) as unknown as MouseEvent & {
  preventDefault: ReturnType<typeof vi.fn>
  stopPropagation: ReturnType<typeof vi.fn>
}

const handled = (evt: MouseEvent, { withMenu = true } = {}) => {
  const set = vi.fn()
  const menu = vi.fn()
  navigateOnClick({ target: ['a', 'b'], set, ...(withMenu ? { menu } : {}) })(evt)
  return { set, menu }
}

describe('navigateOnClick (R6)', () => {
  it('goes to the target on a plain primary click', () => {
    const evt = click()
    const { set, menu } = handled(evt)
    expect(set).toHaveBeenCalledWith(['a', 'b'])
    expect(menu).not.toHaveBeenCalled()
    expect(evt.preventDefault).toHaveBeenCalled()
  })

  it('opens the menu on a primary click with Ctrl alone', () => {
    const evt = click({ ctrlKey: true })
    const { set, menu } = handled(evt)
    expect(menu).toHaveBeenCalledWith(evt)
    expect(set).not.toHaveBeenCalled()
    expect(evt.preventDefault).toHaveBeenCalled()
    expect(evt.stopPropagation).toHaveBeenCalled()
  })

  it('leaves a Ctrl click to the browser when there’s no menu', () => {
    const evt = click({ ctrlKey: true })
    const { set } = handled(evt, { withMenu: false })
    expect(set).not.toHaveBeenCalled()
    expect(evt.preventDefault).not.toHaveBeenCalled()
  })

  it.each<[string, Partial<MouseEvent>]>([
    ['Meta', { metaKey: true }],
    ['Shift', { shiftKey: true }],
    ['Alt', { altKey: true }],
    ['Ctrl+Shift', { ctrlKey: true, shiftKey: true }],
    ['the middle button', { button: 1 }],
    ['Ctrl with the middle button', { button: 1, ctrlKey: true }],
  ])('leaves a click with %s to the browser (FR-019)', (_, init) => {
    const evt = click(init)
    const { set, menu } = handled(evt)
    expect(set).not.toHaveBeenCalled()
    expect(menu).not.toHaveBeenCalled()
    expect(evt.preventDefault).not.toHaveBeenCalled()
  })

  it('does nothing with a click already handled', () => {
    for(const init of [{}, { ctrlKey: true }]) {
      const evt = click({ ...init, defaultPrevented: true })
      const { set, menu } = handled(evt)
      expect(set).not.toHaveBeenCalled()
      expect(menu).not.toHaveBeenCalled()
    }
  })
})
