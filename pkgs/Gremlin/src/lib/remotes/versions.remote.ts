import * as v from 'valibot'
import { query } from '$app/server'
import { rethrow } from '#lib/server/errors.js'
import { g, writeLayer } from '#lib/server/janusgraph.js'
import { versionsAt } from '#lib/server/versions.js'

export type { Version } from '#lib/server/versions.js'

const VersionsSchema = v.object({
  path: v.array(v.string()),
  content: v.string(),
})

/** The versions, newest first, of the Content with uuid `content` at `path`. */
export const versions = query(VersionsSchema, async ({ path, content }) => {
  try {
    return await versionsAt({ source: g(), from: await writeLayer(), path, content })
  } catch(err) {
    rethrow('Versions', err)
  }
})
