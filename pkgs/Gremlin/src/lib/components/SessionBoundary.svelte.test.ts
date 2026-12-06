import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { error } from '@sveltejs/kit'
import Failing from './Failing.stub.svelte'
import { wallet } from './SIWE.stub.svelte'

const { refreshAll } = vi.hoisted(() => ({ refreshAll: vi.fn(async () => {}) }))

vi.mock('$app/navigation', () => ({ refreshAll }))
vi.mock('#lib/components/SIWE.svelte', () => import('./SIWE.stub.svelte'))

beforeEach(() => {
  Object.assign(wallet, { me: null, mounted: 0, opened: 0 })
})

afterEach(() => {
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

/**
 * Each way an error can reach the boundary: thrown as it is, or as
 * SvelteKit hands it over, through `handleError`, as an `App.Error`.
 */
const forms = [
  ['an HttpError', (status: number, message: string) => { try { error(status, message) } catch(err) { return err } }],
  ['SvelteKit’s App.Error', (status: number, message: string) => ({ status, message })],
] as const

describe('SessionBoundary (FR-001, FR-007)', () => {
  it.each(forms)('shows the welcome view, not the error, for a 401 as %s', async (_, as) => {
    await render(Failing, { props: { load: () => Promise.reject(as(401, 'Unauthorized: No valid session cookie or bearer token found.')) } })
    await vi.waitFor(() => expect(document.querySelector('.welcome')).not.toBeNull())
    expect(document.body.textContent).not.toMatch(/Unauthorized/)
  })

  it.each(forms)('shows any other error, as %s, as an error', async (_, as) => {
    await render(Failing, { props: { load: () => Promise.reject(as(500, 'Graph unreachable.')) } })
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/Graph unreachable\./))
    expect(document.querySelector('.welcome')).toBeNull()
  })

  it('renders a child that loads', async () => {
    await render(Failing, { props: { load: () => Promise.resolve('Listed.') } })
    await vi.waitFor(() => expect(document.querySelector('.child')?.textContent).toBe('Listed.'))
    expect(document.querySelector('.welcome')).toBeNull()
  })

  it('refreshes & renders the child again once signed in', async () => {
    let signedIn = false
    await render(Failing, {
      props: {
        load: () => (
          signedIn ? Promise.resolve('Listed.') : Promise.reject(error(401, 'Unauthorized.'))
        ),
      },
    })
    await vi.waitFor(() => expect(document.querySelector('.welcome')).not.toBeNull())
    signedIn = true
    document.querySelector<HTMLButtonElement>('.welcome button')!.click()
    wallet.signIn('0xabc')
    await vi.waitFor(() => expect(document.body.textContent).toMatch(/Listed\./))
    expect(refreshAll).toHaveBeenCalledTimes(1)
    expect(document.querySelector('.welcome')).toBeNull()
  })
})
