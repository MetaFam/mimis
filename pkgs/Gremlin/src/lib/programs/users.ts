import gremlin from 'gremlin'
import { error } from '@sveltejs/kit'
import { getAddress } from 'viem'
import type { Process } from '#lib/server/programs.js'

const { statics: __ } = gremlin.process

/** An address in one case, or checksummed: lowercase, or a `400`. */
const addressOf = (segment: string) => {
  const hex = segment.slice(2)
  const valid = /^0x[0-9a-f]{40}$/i.test(segment) && (
    hex === hex.toLowerCase() || hex === hex.toUpperCase() || getAddress(segment) === segment
  )
  if(!valid) error(400, `“${segment}” isn’t a valid address.`)
  return segment.toLowerCase()
}

// Every `User` is `INCLUDES`d by the one `Users`, so it’s reached
// without scanning a label (R5).
const users = (source: Parameters<Process>[1]['source']) => source.V().hasLabel('Users').out('INCLUDES')

/** Every known user, or, through an address, their published tree. */
export const process: Process = async (path, { source }) => {
  if(path.length > 0) {
    const owner = addressOf(path[0])
    const known = source.V().has('User', 'address', owner).where(__.in_('INCLUDES').hasLabel('Users'))
    if(!await known.hasNext()) {
      error(404, `No user ${getAddress(owner)} is known.`)
    }
    return { walk: { owner, path: path.slice(1) } }
  }
  const addresses = await users(source).values('address').dedup().toList() as Array<string>
  return {
    list: (
      addresses.map((address) => address.toLowerCase()).toSorted()
      .map((address) => ({ name: getAddress(address) }))
    ),
  }
}
