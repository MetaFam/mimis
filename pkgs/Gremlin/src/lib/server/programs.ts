import { getAddress } from 'viem'
import * as v from 'valibot'
import { error, isHttpError } from '@sveltejs/kit'
import { ADDRESS } from '#lib/names.js'
import type { GraphTraversalSource } from '#lib/server/janusgraph.js'
import type { Content, Listed, Listing } from '#lib/server/listing.js'
import type { Blocks } from '#lib/server/blocks.js'
import { publishedAt, type PublishedResult } from '#lib/server/published.js'

export type Process = (
  path: Array<string>, context: { source: GraphTraversalSource },
) => Promise<unknown>
type Scripts = Record<string, () => Promise<{ process: Process }>>

// Vite bundles only the dynamic imports it can see, so scripts are
// globbed rather than imported by name (R4).
const installed: Scripts = Object.fromEntries(
  Object.entries(
    import.meta.glob<{ process: Process }>(['../programs/*.ts', '!../programs/*.test.ts'])
  )
  .map(([file, load]) => [file.replace(/^.*\/|\.ts$/g, ''), load])
)

const AnswerSchema = v.union([
  v.strictObject({
    walk: v.strictObject({
      owner: v.pipe(v.string(), v.regex(ADDRESS), v.toLowerCase()),
      uuid: v.optional(v.string()),
      device: v.optional(v.pipe(v.string(), v.uuid(), v.toLowerCase())),
      path: v.array(v.string()),
    }),
  }),
  v.strictObject({ list: v.array(v.strictObject({ name: v.string() })) }),
])

/** Into `owner`’s tree, from `device`’s Updates alone, or every device’s. */
export type Walk = { owner: string, uuid?: string, device?: string, path: Array<string> }
/** `contents` are a Spot’s, & absent from what a script lists. */
export type Entry = { name: string, contents?: Array<Content> }
export type Entries = { entries: Array<Entry> }
export type Located = (
  | Entries
  | Listing<Listed>
  | { missing: 'path', nearest: Array<string> }
  | { walk: Walk }
)

export const isInstalled = (script: string) => Object.hasOwn(installed, script)

/** What the script of the Program or Spot at `at` answers for the `rest` of the path. */
export async function run(
  { source, scripts = installed, script, at, rest }:
  { source: GraphTraversalSource, scripts?: Scripts, script: string, at: Array<string>, rest: Array<string> },
): Promise<Entries | { walk: Walk }> {
  const load = scripts[script]
  if(!load) error(500, `No program script “${script}” is installed.`)
  const fail = (message: string) => error(500, `The program at /${at.join('/')}/ failed: ${message}`)
  let answer: unknown
  try {
    answer = await (await load()).process(rest, { source })
  } catch(err) {
    if(isHttpError(err)) throw err
    return fail((err as Error)?.message ?? String(err))
  }
  const parsed = v.safeParse(AnswerSchema, answer)
  if(!parsed.success) return fail(v.summarize(parsed.issues))
  const { output } = parsed
  return 'list' in output ? { entries: output.list } : { walk: output.walk }
}

/** A listing’s best Content, if it’s an image (019 R3). */
export function pictureOf(result: PublishedResult | { contents: Array<Content> }) {
  const [best] = 'contents' in result ? result.contents : []
  return best && /^image\//.test(best.type) ? { cid: best.cid, type: best.type } : null
}

/** Why a script wouldn’t show what was asked for. */
export type Refused = { refused: string }

/** What `work` gives, or, if it refuses with a client’s status, why. */
export async function refusable<T>(work: () => Promise<T>): Promise<T | Refused> {
  try {
    return await work()
  } catch(err) {
    if(isHttpError(err) && err.status < 500) return { refused: err.body.message }
    throw err
  }
}

/** What a script lists, as children of the Spot it computes the entries of. */
export const computed = (script: string, entries: Array<Entry>): Array<Listed> => (
  entries.map(({ name }) => ({
    name, ids: [], parents: [], contents: [], container: true, childCount: 0, by: script,
  }))
)

interface Asked {
  source: GraphTraversalSource
  blocks: Pick<Blocks, 'get'>
  device?: string
  path: Array<string>
}
/** Where a path ended up: what’s there, & the published tree it’s in, if it’s in one. */
export interface Ended {
  result: PublishedResult | Listing<Listed> | Entries | Refused
  within?: { author: string, path: Array<string>, from?: string }
}

// A script could lead to a Spot with a script, & so on around a loop.
const MAX_HOPS = 8

/**
 * What `author` published at `path`, as `publishedAt()` gives it, going
 * on through any Spot whose entries a script computes.
 */
export async function followed(
  { author, from, hops = MAX_HOPS, ...asked }: Asked & { author: string, from?: string, hops?: number },
): Promise<Ended> {
  const { source, path } = asked
  const result = await publishedAt({ ...asked, author, from })
  const within = { author, path, ...(from == null ? {} : { from }) }
  const crossed = 'missing' in result && result.missing === 'path' && result.script != null
  const script = 'missing' in result ? (crossed ? result.script : undefined) : result.script
  if(script == null) return { result, within }
  if(hops === 0) error(508, `/${path.join('/')}/ leads through too many scripts.`)
  const at = crossed ? result.nearest : path
  const found = await refusable(() => run({ source, script, at, rest: path.slice(at.length) }))
  if('refused' in found) return { result: found }
  if('walk' in found) {
    const ended = await walkInto({ ...asked, walk: found.walk, hops: hops - 1 })
    if('conglomeration' in ended.result) {
      // The device asked for may be this author’s, rather than theirs.
      const result = { ...ended.result }
      delete result.unknown
      return { ...ended, result }
    }
    return ended
  }
  if('missing' in result) return { result: found }
  const children = computed(script, found.entries)
  return {
    result: (
      'conglomeration' in result
      ? { ...result, children: children.map((child) => ({ ...child, devices: [], contents: [] })) }
      : { ...result, children }
    ),
    within,
  }
}

/** What’s at the end of `path`, the last of which a script turned into `walk`. */
export async function walkInto(
  { walk: { owner, uuid, device, path: rest }, ...asked }: Asked & { walk: Walk, hops?: number },
): Promise<Ended> {
  const ended = await followed({ ...asked, ...(device == null ? {} : { device }), author: owner, path: rest, from: uuid })
  const { result } = ended
  if(!('missing' in result)) return ended
  if(result.missing === 'path') {
    // The walk’s path is what’s left of the one asked for.
    const prefix = asked.path.slice(0, asked.path.length - rest.length)
    return { ...ended, result: { missing: 'path', nearest: [...prefix, ...result.nearest] } }
  }
  if(result.missing === 'author' || result.missing === 'updates') {
    return { ...ended, result: { refused: unpublished(owner) } }
  }
  return ended
}

export const unpublished = (owner: string) => `${getAddress(owner)} hasn’t published anything yet.`
