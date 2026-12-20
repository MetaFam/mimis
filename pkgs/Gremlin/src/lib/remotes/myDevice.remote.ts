import { query } from '$app/server'
import { rethrow } from '#lib/server/errors.js'
import { g, ownAddress } from '#lib/server/janusgraph.js'
import { deviceOf } from '#lib/server/published.js'

/** The signed-in user’s publishing Device, & whether it has published (R9). */
export const myDevice = query(async () => {
  try {
    const address = await ownAddress({ throw: true })
    return await deviceOf({ source: g(), address: address! })
  } catch(err) {
    rethrow('My Device', err)
  }
})
