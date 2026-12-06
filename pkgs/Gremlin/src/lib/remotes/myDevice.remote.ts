import { query } from '$app/server'
import { getSessionAddress } from '#lib/server/auth.js'
import { rethrow } from '#lib/server/errors.js'
import { g } from '#lib/server/janusgraph.js'
import { deviceOf } from '#lib/server/published.js'

/** The signed-in user’s publishing Device, & whether it has published (R9). */
export const myDevice = query(async () => {
  try {
    const address = await getSessionAddress({ throw: true })
    return await deviceOf({ source: g(), address: address! })
  } catch(err) {
    rethrow('My Device', err)
  }
})
