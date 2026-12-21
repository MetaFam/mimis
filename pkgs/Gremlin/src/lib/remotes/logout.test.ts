// Not `logout.remote.test.ts`: SvelteKit takes any `*.remote.*`
// file for a module of remote functions.
import { describe, expect, it, vi } from 'vitest'

const { cookies, made } = vi.hoisted(() => ({
  cookies: { delete: vi.fn() },
  made: { command: 0, query: 0 },
}))

vi.mock('$app/server', () => ({
  getRequestEvent: () => ({ cookies }),
  command: (run: () => unknown) => {
    made.command++
    return Object.assign(async () => run(), { __: { type: 'command' } })
  },
  query: (run: () => unknown) => {
    made.query++
    return Object.assign(async () => run(), { __: { type: 'query' } })
  },
}))

const { logout } = await import('#lib/remotes/logout.remote.js')

describe('logout', () => {
  it('is a command, which may set cookies & is never run again by `refreshAll()`', () => {
    expect(made).toEqual({ command: 1, query: 0 })
  })

  it('deletes the session cookie it was set with', async () => {
    await logout()
    expect(cookies.delete).toHaveBeenCalledExactlyOnceWith('mimis_session', {
      path: '/', httpOnly: true, secure: true, sameSite: 'lax',
    })
  })
})
