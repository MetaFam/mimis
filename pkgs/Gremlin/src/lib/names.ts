import { error } from '@sveltejs/kit'
import { getAddress } from 'viem'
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

export const ADDRESS = /^0x[0-9a-f]{40}$/i
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const shortAddress = (address: string) => `${address.slice(0, 6)}…${address.slice(-4)}`

/**
 * An address as wallets show it, `0x1234…abcd`; the site’s query for a
 * user’s tree, as the users list names it, as their checksummed address
 * over their device, `12345…-…789`, on a line of its own; any other name
 * as it is.
 */
export const shortened = (name: string) => {
  if(ADDRESS.test(name)) return shortAddress(name)
  if(!name.startsWith('?')) return name
  const params = new URLSearchParams(name)
  const author = params.get('author')
  const device = params.get('device')
  if(author == null || !ADDRESS.test(author) || (device != null && !UUID.test(device))) return name
  const lines = [shortAddress(getAddress(author.toLowerCase()))]
  if(device != null) lines.push(`${device.slice(0, 5)}…-…${device.slice(-3)}`)
  return lines.join('\n')
}

const utf8 = new TextEncoder()

/** Paths in the order of their names’ UTF-8 bytes, segment by segment, a parent before its children. */
export const comparePaths = (a: Array<string>, b: Array<string>) => {
  for(let i = 0; i < Math.min(a.length, b.length); i++) {
    const order = compareBytes(utf8.encode(a[i]), utf8.encode(b[i]))
    if(order !== 0) return order
  }
  return a.length - b.length
}
