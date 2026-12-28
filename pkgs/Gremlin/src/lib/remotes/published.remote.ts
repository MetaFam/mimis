import * as v from 'valibot'
import { error } from '@sveltejs/kit'
import { query } from '$app/server'
import { ADDRESS } from '#lib/names.js'
import { kuboBlocks } from '#lib/server/blocks.js'
import { rethrow } from '#lib/server/errors.js'
import { g, layerOf, ownAddress } from '#lib/server/janusgraph.js'
import { crossing } from '#lib/server/listing.js'
import { publishedVersionsAt } from '#lib/server/published.js'
import {
  followed, refusable, run, walkInto, type Ended,
} from '#lib/server/programs.js'

export type {
  Conglomeration, Missing, PublishedListing, PublishedResult,
} from '#lib/server/published.js'
export type { Entries, Entry, Refused } from '#lib/server/programs.js'

const author = v.pipe(v.string(), v.regex(ADDRESS), v.toLowerCase())
const device = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/))
const path = v.pipe(v.array(v.string()), v.maxLength(256))

// With an author, neither needs a session: they read only signed,
// content-addressed blocks reachable from a recorded Update, which are
// public (R12).

/** What’s at `path`, which has no author: past a Spot of the session user’s whose entries a script computes. */
async function authorless(
  { path, device }: { path: Array<string>, device?: string },
): Promise<Ended> {
  const source = g()
  const address = await ownAddress()
  if(address == null) error(400, 'An author is needed.')
  const found = await refusable(async () => {
    const crossed = await crossing({ source, from: layerOf(address, source), path })
    if(!crossed) error(400, 'An author is needed.')
    return run({ source, ...crossed })
  })
  if(!('walk' in found)) return { result: found }
  return walkInto({ source, blocks: kuboBlocks(), device, path, walk: found.walk })
}

/**
 * What `author` published at `path`, from `device` or, without it,
 * every one; or, with no `author`, what `path` leads to through a
 * script in the session user’s own tree.
 */
export const published = query(
  v.object({ author: v.optional(author), device: v.optional(device), path }),
  async ({ author, device, path }) => {
    try {
      const { result } = (
        author == null
        ? await authorless({ path, device })
        : await followed({ source: g(), blocks: kuboBlocks(), author, device, path })
      )
      return result
    } catch(err) {
      rethrow('Published', err)
    }
  },
)

/** The published versions, newest first, of Content `content` at `path`. */
export const publishedVersions = query(
  v.pipe(
    v.object({ author: v.optional(author), device: v.optional(device), path, content: v.string() }),
    v.check(({ author, device }) => author == null || device != null, 'A device is needed.'),
  ),
  async ({ author, device, path, content }) => {
    try {
      const source = g()
      const blocks = kuboBlocks()
      const ended = (
        author == null
        ? await authorless({ path, device })
        : await followed({ source, blocks, author, device, path })
      )
      const { result } = ended
      if('refused' in result) error(404, result.refused)
      if(ended.within) {
        if(device == null) error(400, 'A device is needed.')
        return await publishedVersionsAt({ source, blocks, device, content, ...ended.within })
      }
      error(404, `/${path.join('/')}/ holds no versions.`)
    } catch(err) {
      rethrow('Published Versions', err)
    }
  },
)
