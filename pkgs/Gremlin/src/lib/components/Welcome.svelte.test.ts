import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { flushSync } from 'svelte'
import Welcome from './Welcome.svelte'
import WelcomeBound from './WelcomeBound.stub.svelte'
import { wallet } from './SIWE.stub.svelte'
import { NO_WALLET } from '#lib/signin.js'

vi.mock('#lib/components/SIWE.svelte', () => import('./SIWE.stub.svelte'))

beforeEach(() => {
  Object.assign(wallet, { me: null, mounted: 0, opened: 0 })
})

afterEach(() => {
  document.body.innerHTML = ''
})

const button = () => document.querySelector('button')!
const note = () => document.querySelector('[role="status"]')!.textContent!.trim()
const words = (text: string) => text.trim().split(/\s+/).length

describe('Welcome (US1)', () => {
  it('explains Mïmis in at most 150 words, with one sign-in button', async () => {
    await render(Welcome)
    expect([...document.querySelectorAll('h1')].map((h) => h.textContent)).toEqual(['Mïmis'])
    const explanation = document.querySelector('.explanation')!.textContent!
    expect(words(explanation)).toBeLessThanOrEqual(150)
    expect(explanation).toMatch(/public/)
    expect(explanation).toMatch(/wallet/)
    expect(document.querySelectorAll('button')).toHaveLength(1)
    expect(button().textContent).toBe('Sign in with a wallet')
    expect(note()).toBe('')
  })

  it('opens the wallet & waits for it when pressed', async () => {
    await render(Welcome)
    button().click()
    flushSync()
    expect(wallet.opened).toBe(1)
    expect(button().disabled).toBe(true)
    expect(note()).toBe('Waiting for your wallet…')
  })

  it('asks the wallet for nothing until the button is pressed', async () => {
    await render(Welcome)
    expect(wallet.opened).toBe(0)
  })

  it('tells its owner once the session exists, & binds the address', async () => {
    const onsignedin = vi.fn()
    await render(WelcomeBound, { props: { onsignedin } })
    button().click()
    wallet.signIn('0xabc')
    await vi.waitFor(() => expect(onsignedin).toHaveBeenCalledWith('0xabc'))
    expect(onsignedin).toHaveBeenCalledTimes(1)
    expect(document.querySelector('output')!.textContent).toBe('0xabc')
  })

  it('is one line & the same button when compact', async () => {
    await render(Welcome, { props: { compact: true } })
    expect(document.querySelectorAll('.explanation p')).toHaveLength(1)
    expect(document.querySelector('h1')).toBeNull()
    expect(button().textContent).toBe('Sign in with a wallet')
  })

  it('mounts one wallet component', async () => {
    await render(Welcome)
    expect(wallet.mounted).toBe(1)
  })
})

describe('Welcome after a sign-in that doesn’t finish (US4)', () => {
  it.each([
    'Sign-in was cancelled.',
    'Sign-in failed. Please try again.',
  ])('shows “%s” & lets the visitor try again', async (message) => {
    await render(Welcome)
    button().click()
    wallet.fail(message)
    flushSync()
    expect(note()).toBe(message)
    expect(button().disabled).toBe(false)
    button().click()
    flushSync()
    expect(note()).toBe('Waiting for your wallet…')
    expect(wallet.opened).toBe(2)
  })

  it('links “a wallet” to where to find one when there’s none', async () => {
    await render(Welcome)
    button().click()
    wallet.fail(NO_WALLET)
    flushSync()
    const status = document.querySelector('[role="status"]')!
    expect(status.textContent).toBe(NO_WALLET)
    const link = status.querySelector('a')!
    expect(link.textContent).toBe('a wallet')
    expect(link.getAttribute('href')).toBe('https://ethereum.org/wallets/find-wallet/')
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener')
  })

  it('shows any other note as plain text', async () => {
    await render(Welcome)
    button().click()
    wallet.fail('Sign-in was cancelled.')
    flushSync()
    expect(document.querySelector('[role="status"] a')).toBeNull()
  })

  it('clears the note when the wallet dialog is closed', async () => {
    await render(Welcome)
    button().click()
    wallet.close()
    flushSync()
    expect(note()).toBe('')
    expect(button().disabled).toBe(false)
  })

  it('can succeed after a failure', async () => {
    const onsignedin = vi.fn()
    await render(Welcome, { props: { onsignedin } })
    button().click()
    wallet.fail('Sign-in failed. Please try again.')
    button().click()
    wallet.signIn('0xabc')
    await vi.waitFor(() => expect(onsignedin).toHaveBeenCalledWith('0xabc'))
  })
})
