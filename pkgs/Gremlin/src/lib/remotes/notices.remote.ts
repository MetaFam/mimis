import { query } from '$app/server'
import { rethrow } from '#lib/server/errors.js'
import { g, ownAddress } from '#lib/server/janusgraph.js'
import { noticesFor } from '#lib/server/renames.js'

export type { Notice } from '#lib/server/renames.js'

/** The signed-in user’s notices of moved links, or none if signed out. */
export const notices = query(async () => {
  try {
    const address = await ownAddress()
    return address ? await noticesFor({ source: g(), address }) : []
  } catch(err) {
    rethrow('Notices', err)
  }
})
