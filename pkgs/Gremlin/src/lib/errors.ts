import { isHttpError } from '@sveltejs/kit'

/** What to show of `err`: thrown by a remote, or caught by a boundary, as an `App.Error`. */
export const messageOf = (err: unknown) => (
  isHttpError(err) ? err.body.message : (err as Error | null)?.message ?? String(err)
)
