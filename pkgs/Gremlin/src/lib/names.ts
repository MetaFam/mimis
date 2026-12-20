import { error } from '@sveltejs/kit'
import { compareBytes } from '#lib/mst.js'

/** The script that lists every known user (spec 017). */
export const USERS = 'users'

/** Why `name` can’t name a Spot, or `null` if it can (FR-007). */
export function nameProblem(name: string) {
  const trimmed = name.trim()
  const why = (
    trimmed === '' ? 'it’s empty'
    : trimmed === '.' || trimmed === '..' ? 'it’s reserved'
    : trimmed.includes('/') ? 'it contains “/”'
    : null
  )
  return why && `“${name}” isn’t a name: ${why}.`
}

/** `name`, trimmed, or a `400` saying why it can’t name a Spot. */
export function validName(name: string) {
  const problem = nameProblem(name)
  if(problem) error(400, problem)
  return name.trim()
}

/** An address as wallets show it, `0x1234…abcd`; any other name as it is. */
export const shortened = (name: string) => (
  /^0x[0-9a-f]{40}$/i.test(name) ? `${name.slice(0, 6)}…${name.slice(-4)}` : name
)

const utf8 = new TextEncoder()

/** Paths in the order of their names’ UTF-8 bytes, segment by segment, a parent before its children. */
export const comparePaths = (a: Array<string>, b: Array<string>) => {
  for(let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = compareBytes(utf8.encode(a[i]), utf8.encode(b[i]))
    if(order !== 0) return order
  }
  return a.length - b.length
}
