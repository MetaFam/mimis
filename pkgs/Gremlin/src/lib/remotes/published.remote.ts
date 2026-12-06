import * as v from 'valibot'
import { query } from '$app/server'
import { kuboBlocks } from '#lib/server/blocks.js'
import { rethrow } from '#lib/server/errors.js'
import { g } from '#lib/server/janusgraph.js'
import { publishedAt, publishedVersionsAt } from '#lib/server/published.js'

export type {
  Conglomeration, Missing, PublishedListing, PublishedResult,
} from '#lib/server/published.js'

const author = v.pipe(v.string(), v.regex(/^0x[0-9a-fA-F]{40}$/), v.toLowerCase())
const device = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/))
const path = v.pipe(v.array(v.string()), v.maxLength(256))

// Neither needs a session: they read only signed, content-addressed
// blocks reachable from a recorded Update, which are public (R12).

/** What `author` published at `path`, from `device` or, without it, every one. */
export const published = query(
  v.object({ author, device: v.optional(device), path }),
  async (args) => {
    try {
      return await publishedAt({ source: g(), blocks: kuboBlocks(), ...args })
    } catch(err) {
      rethrow('Published', err)
    }
  },
)

/** The published versions, newest first, of Content `content` at `path`. */
export const publishedVersions = query(
  v.object({ author, device, path, content: v.string() }),
  async (args) => {
    try {
      return await publishedVersionsAt({ source: g(), blocks: kuboBlocks(), ...args })
    } catch(err) {
      rethrow('Published Versions', err)
    }
  },
)
