import { error, isHttpError } from '@sveltejs/kit'
import settings from '#lib/settings.svelte.js'

/**
 * Whether it’s how Node’s `WebSocket`, which only gremlin uses here,
 * fails to connect: with this message or, in later versions of Node 24,
 * as a `TypeError` with none.
 */
const unreachable = (err: unknown) => {
  const { name, message } = err as Error
  return (
    message === 'Received network error or non-101 status code.'
    || (name === 'TypeError' && message === '')
  )
}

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
  if([...seen].some(unreachable)) {
    return `Connection Error: Could not connect to JanusGraph @ ${settings.janusGraphURL}.`
  }
  return messages.join(': ')
}

/** An `HttpError` as it is, & anything else as a 500 naming `name`. */
export function rethrow(name: string, err: unknown): never {
  if(isHttpError(err)) throw err
  console.error({ [name]: err })
  throw error(500, `${name}: "${messageOf(err)}"`)
}
