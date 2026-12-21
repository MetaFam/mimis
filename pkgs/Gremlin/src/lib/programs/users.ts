import gremlin from 'gremlin'
import { error } from '@sveltejs/kit'
import { getAddress } from 'viem'
import type { Process } from '#lib/server/programs.js'

const { statics: __ } = gremlin.process

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const addressOf = (segment: string) => {
  const hex = segment.slice(2)
  const valid = /^0x[0-9a-f]{40}$/i.test(segment) && (
    hex === hex.toLowerCase()
    || hex === hex.toUpperCase()
    || getAddress(segment) === segment
  )
  if(!valid) error(400, `“${segment}” isn’t a valid address.`)
  return segment.toLowerCase()
}

/** What a listed name, the site’s query for a user’s tree, or a bare address asks for. */
const askedBy = (segment: string) => {
  if(!segment.startsWith('?')) return { owner: addressOf(segment) }
  const params = new URLSearchParams(segment)
  const author = params.get('author')
  if(author == null) error(400, `“${segment}” names no author.`)
  const device = params.get('device')
  if(device != null && !UUID.test(device)) error(400, `“${device}” isn’t a valid device.`)
  return { owner: addressOf(author), ...(device == null ? {} : { device: device.toLowerCase() }) }
}

/** The name a user’s tree, from one device or every one, is listed by: the site’s query for it. */
const nameOf = (address: string, device?: string) => (
  `?${new URLSearchParams({ author: address, ...(device ? { device } : {}) })}`
)

// Every `User` is `INCLUDES`d by the one `Users`, so it’s reached
// without scanning a label (R5).
const users = (source: Parameters<Process>[1]['source']) => (
  source.V().hasLabel('Users').out('INCLUDES')
)

/** Each known user’s every device, or, through one of them, its published tree. */
export const process: Process = async (path, { source }) => {
  if(path.length > 0) {
    const { owner, device } = askedBy(path[0])
    const user = () => (
      source.V().has('User', 'address', owner)
      .where(__.in_('INCLUDES').hasLabel('Users'))
    )
    if(!await user().hasNext()) {
      error(404, `No user ${getAddress(owner)} is known.`)
    }
    if(device != null && !await user().out('USES').has('Device', 'uuid', device).hasNext()) {
      error(404, `No device ${device} of ${getAddress(owner)} is known.`)
    }
    return { walk: { owner, ...(device == null ? {} : { device }), path: path.slice(1) } }
  }
  const rows = await (
    users(source)
    .project('address', 'devices')
    .by('address')
    .by(__.out('USES').hasLabel('Device').values('uuid').fold())
    .toList()
  ) as Array<Map<string, unknown>>
  const devices = new Map<string, Set<string>>()
  for(const row of rows) {
    const address = (row.get('address') as string).toLowerCase()
    const known = devices.get(address) ?? new Set()
    for(const device of row.get('devices') as Array<string>) known.add(device.toLowerCase())
    devices.set(address, known)
  }
  return {
    list: (
      [...devices].toSorted(([a], [b]) => a.localeCompare(b))
      .flatMap(([address, known]) => (
        known.size === 0
        ? [{ name: nameOf(address) }]
        : [...known].toSorted().map((device) => ({ name: nameOf(address, device) }))
      ))
    ),
  }
}
