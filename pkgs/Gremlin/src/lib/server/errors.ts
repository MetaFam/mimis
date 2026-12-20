import { error, isHttpError } from '@sveltejs/kit'

/**
 * `err`’s message & its causes’: Node’s `fetch` says only “fetch failed”,
 * with the reason, like a refused connection, in its `cause`.
 */
const messageOf = (err: unknown) => {
  const messages: Array<string> = []
  const seen = new Set<unknown>()
  for(let at = err; at != null && !seen.has(at); at = (at as Error).cause) {
    seen.add(at)
    messages.push((at as Error)?.message ?? String(at))
  }
  return messages.join(': ')
}

/** An `HttpError` as it is, & anything else as a 500 naming `name`. */
export function rethrow(name: string, err: unknown): never {
  if(isHttpError(err)) throw err
  console.error({ [name]: err })
  throw error(500, `${name}: "${messageOf(err)}"`)
}
