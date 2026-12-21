import { command } from '$app/server'
import { error } from '@sveltejs/kit'
import { clearSessionCookie } from '#lib/server/auth.js'

// A command, not a query: a query can’t set cookies, & `refreshAll()`
// would run a cached one again, ending a session begun after it.
export const logout = command(
  async () => {
    try {
      clearSessionCookie()
    } catch(err) {
      console.error({ logout: err })
      throw error(500, 'Failed to clear session.')
    }
  },
)
