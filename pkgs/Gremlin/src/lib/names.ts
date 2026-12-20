import { error } from '@sveltejs/kit'

/** The system’s folder at the root of every tree (spec 017), in NFC. */
export const SYSTEM = 'Mïmis'

/** The users Program’s name in the system’s folder (spec 017). */
export const USERS = 'users'

/** The system’s folder of pictures, each for the entry sharing its name. */
export const ICONS = 'icons'

/** The name in `ICONS` of the picture for the system’s folder itself. */
export const HOME = 'home'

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

/** Whether `name`, trimmed & in NFC, is the system’s folder’s. */
export const isSystem = (name: string) => name.trim().normalize('NFC') === SYSTEM

/** A `409` if `name` would take the system’s folder’s place at the root (FR-001). */
export function reservedAt(parent: Array<string>, name: string) {
  if(parent.length === 0 && isSystem(name)) {
    error(409, `“${SYSTEM}” at the root is the system’s folder.`)
  }
}

/** An address as wallets show it, `0x1234…abcd`; any other name as it is. */
export const shortened = (name: string) => (
  /^0x[0-9a-f]{40}$/i.test(name) ? `${name.slice(0, 6)}…${name.slice(-4)}` : name
)
