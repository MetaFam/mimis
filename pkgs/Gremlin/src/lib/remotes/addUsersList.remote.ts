import * as v from 'valibot'
import { error } from '@sveltejs/kit'
import { command } from '$app/server'
import { reservedAt, USERS, validName } from '#lib/names.js'
import { rethrow } from '#lib/server/errors.js'
import {
  inTransaction, layerOf, mergePath, ownAddress, type Id,
} from '#lib/server/janusgraph.js'
import { listing } from './listing.remote'

const UsersListSchema = v.object({
  path: v.array(v.string()),
  name: v.string(),
})

/**
 * Makes a Spot at `name` in the user’s `path`, like any other but that
 * its entries are every known user’s directory, from the `users` script.
 */
export const addUsersList = command(UsersListSchema, async ({ path, name: given }) => {
  const now = new Date().toISOString()
  try {
    const name = validName(given)
    reservedAt(path, name)
    const address = (await ownAddress({ throw: true }))!
    const id = await inTransaction(async (source) => {
      const { value: parent } = await (
        (await mergePath({ source, traversal: layerOf(address, source), path, now })).id().next()
      )
      if(parent == null) throw new Error(`No Spot at “/${path.join('/')}”.`)
      // An existing Spot’s own entries would be hidden by the script’s.
      if(await source.V(parent as Id).outE('CONTAINS').has('path', name).hasNext()) {
        error(409, `“${name}” is already here.`)
      }
      const { value } = await (
        (await mergePath({ source, traversal: source.V(parent as Id), path: [name], now }))
        .property('script', USERS)
        .id()
        .next()
      )
      return value as Id
    })
    void listing({ path }).refresh()
    return id
  } catch(err) {
    rethrow('Add Users List', err)
  }
})
