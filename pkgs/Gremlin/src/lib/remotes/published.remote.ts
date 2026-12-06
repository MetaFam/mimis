import * as v from 'valibot'
import { error, isHttpError } from '@sveltejs/kit'
import { getAddress } from 'viem'
import { query } from '$app/server'
import { kuboBlocks } from '#lib/server/blocks.js'
import { rethrow } from '#lib/server/errors.js'
import { g } from '#lib/server/janusgraph.js'
import { hasPublished, publishedAt, publishedVersionsAt } from '#lib/server/published.js'
import { SYSTEM } from '#lib/names.js'
import { locate } from '#lib/server/programs.js'

export type {
  Conglomeration, Missing, PublishedListing, PublishedResult,
} from '#lib/server/published.js'
export type { Entries } from '#lib/server/programs.js'

/** Why a program wouldn’t show what was asked for. */
export type Refused = { refused: string }

const author = v.pipe(v.string(), v.regex(/^0x[0-9a-fA-F]{40}$/), v.toLowerCase())
const device = v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/))
const path = v.pipe(v.array(v.string()), v.maxLength(256))

// Neither needs a session: they read only signed, content-addressed
// blocks reachable from a recorded Update, which are public (R12), &
// known users’ addresses, which are public too (017 R3).

const unpublished = (owner: string) => `${getAddress(owner)} hasn’t published anything yet.`

/**
 * Where `path`, which has no author, leads in the system’s folder, or
 * why its program wouldn’t go there.
 */
const located = async (path: Array<string>) => {
  if(path[0]?.normalize('NFC') !== SYSTEM) error(400, 'An author is needed.')
  try {
    return await locate({ source: g(), path })
  } catch(err) {
    if(isHttpError(err) && err.status < 500) return { refused: err.body.message } as Refused
    throw err
  }
}

/**
 * What `author` published at `path`, from `device` or, without it,
 * every one; or, with no `author`, what `path` leads to in `/Mïmis/`.
 */
export const published = query(
  v.object({ author: v.optional(author), device: v.optional(device), path }),
  async ({ author, device, path }) => {
    try {
      const source = g()
      const blocks = kuboBlocks()
      if(author != null) return await publishedAt({ source, blocks, author, device, path })
      const found = await located(path)
      if(!('walk' in found)) return found
      const { walk: { owner, uuid, path: rest } } = found
      const result = await publishedAt({ source, blocks, author: owner, device, path: rest, from: uuid })
      if(!('missing' in result)) return result
      if(result.missing === 'path') {
        // The walk’s path is what’s left of the one asked for.
        const prefix = path.slice(0, path.length - rest.length)
        return { missing: 'path' as const, nearest: [...prefix, ...result.nearest] }
      }
      if(result.missing === 'author' || result.missing === 'updates') {
        return { refused: unpublished(owner) }
      }
      return result
    } catch(err) {
      rethrow('Published', err)
    }
  },
)

/** The published versions, newest first, of Content `content` at `path`. */
export const publishedVersions = query(
  v.object({ author: v.optional(author), device, path, content: v.string() }),
  async ({ author, ...args }) => {
    try {
      const source = g()
      const blocks = kuboBlocks()
      if(author != null) return await publishedVersionsAt({ source, blocks, author, ...args })
      const found = await located(args.path)
      if('refused' in found) error(404, found.refused)
      if(!('walk' in found)) error(404, `/${args.path.join('/')}/ holds no versions.`)
      const { walk: { owner, uuid, path } } = found
      if(!await hasPublished({ source, author: owner })) error(404, unpublished(owner))
      return await publishedVersionsAt({ source, blocks, ...args, author: owner, path, from: uuid })
    } catch(err) {
      rethrow('Published Versions', err)
    }
  },
)
