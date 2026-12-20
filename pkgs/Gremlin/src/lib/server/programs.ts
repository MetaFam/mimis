import gremlin from 'gremlin'
import { v7 as uuidV7 } from 'uuid'
import { getAddress } from 'viem'
import * as v from 'valibot'
import { error, isHttpError } from '@sveltejs/kit'
import { HOME, ICONS, SYSTEM, USERS } from '#lib/names.js'
import { putRepresentation } from '#lib/server/edits.js'
import type { GraphTraversal, GraphTraversalSource, Id } from '#lib/server/janusgraph.js'
import {
  contentsOf, listingAt, rankedContents, type Content, type Listed, type Listing,
} from '#lib/server/listing.js'
import type { Blocks } from '#lib/server/blocks.js'
import { publishedAt, type PublishedResult } from '#lib/server/published.js'
import { byKey } from '#lib/server/rebuild.js'
import { ICON_TYPE, shippedIcons } from '#lib/server/systemIcons.js'

const {
  statics: __, merge: Merge, t: T, direction: Direction,
} = gremlin.process

export const SYSTEM_SPOT = '00000000-0000-7000-8000-6d696d697300'
export const USERS_LINK = '00000000-0000-7000-8000-757365727300'
export const USERS_PROGRAM = '00000000-0000-7000-8000-70726f677200'
export const ICONS_LINK = '00000000-0000-7000-8000-69636f6e7300'
export const ICONS_SPOT = '00000000-0000-7000-8000-73706f747300'

// Merged once a source: once a process for `g()`, & once a transaction
// for a test’s, whose rollback takes the Spot with it (R1).
const systems = new WeakMap<GraphTraversalSource, Promise<Id>>()

/**
 * The system’s `/Mïmis/` Spot, holding the `users` Program & `icons`. No `User`
 * `WRITES` it, so it has no owner: commands on it are refused, & no
 * one’s published tree reaches it (R1).
 */
export function systemSpot(source: GraphTraversalSource) {
  let merged = systems.get(source)
  if(!merged) {
    merged = mergeSystem(source).catch((err) => {
      systems.delete(source)
      throw err
    })
    systems.set(source, merged)
  }
  return merged
}

async function mergeSystem(source: GraphTraversalSource) {
  const createdAt = new Date().toISOString()
  const { value } = await (
    source
    .mergeV(new Map([[T.label, 'Spot'], ['uuid', SYSTEM_SPOT]]))
    .option(Merge.onCreate, { createdAt })
    .as('system')

    .mergeV(new Map([[T.label, 'Program'], ['uuid', USERS_PROGRAM]]))
    .option(Merge.onCreate, { createdAt, script: 'users' })
    .as('program')

    .mergeE(new Map([
      [T.label, 'CONTAINS'],
      [Direction.out, Merge.outV],
      [Direction.in, Merge.inV],
      ['uuid', USERS_LINK],
    ]))
    .option(Merge.outV, __.select('system'))
    .option(Merge.inV, __.select('program'))
    .option(Merge.onCreate, { createdAt, path: USERS })

    .mergeV(new Map([[T.label, 'Spot'], ['uuid', ICONS_SPOT]]))
    .option(Merge.onCreate, { createdAt })
    .as('icons')

    .mergeE(new Map([
      [T.label, 'CONTAINS'],
      [Direction.out, Merge.outV],
      [Direction.in, Merge.inV],
      ['uuid', ICONS_LINK],
    ]))
    .option(Merge.outV, __.select('system'))
    .option(Merge.inV, __.select('icons'))
    .option(Merge.onCreate, { createdAt, path: ICONS })

    .select('system', 'icons')
    .by(T.id)
    .next()
  )
  const ids = value as Map<string, Id>
  await seedIcons({ source, icons: ids.get('icons')!, now: createdAt })
  return ids.get('system')!
}

/** Adds the site’s pictures that `icons` has no entry for, so one that’s been changed stays so. */
async function seedIcons({ source, icons, now }: { source: GraphTraversalSource, icons: Id, now: string }) {
  const known = await source.V(icons).outE('CONTAINS').values('path').toList() as Array<string>
  for(const { name, bytes, cid } of await shippedIcons()) {
    if(known.includes(name)) continue
    const { value } = await source.addV('Spot').property('uuid', uuidV7()).property('createdAt', now).id().next()
    const spot = value as Id
    await putRepresentation({
      source, spot, type: ICON_TYPE, cid: cid.toString(), size: bytes.length, now,
    })
    // Linked last, so a failure before it leaves no entry without its picture.
    await (
      source.V(icons)
      .addE('CONTAINS')
      .to(__.V(spot))
      .property('uuid', uuidV7())
      .property('path', name)
      .property('createdAt', now)
      .next()
    )
  }
}

/** What the incoming Spots hold by name, each with its ranked Contents. */
async function heldBy(spots: GraphTraversal) {
  const rows = await (
    spots.outE('CONTAINS')
    .project('name', 'id', 'contents')
    .by('path')
    .by(__.inV().id())
    .by(__.inV().flatMap(contentsOf()))
    .toList()
  ) as Array<Map<string, unknown>>
  return rows.map((row) => ({
    name: row.get('name') as string,
    contents: rankedContents(row.get('contents') as Array<Map<string, unknown>>, row.get('id') as Id),
  }))
}

/** The cid of each picture in `/Mïmis/icons/`, by name. */
async function iconsIn(source: GraphTraversalSource) {
  const held = await heldBy(source.V(await systemSpot(source)).outE('CONTAINS').has('path', ICONS).inV())
  return new Map(held.flatMap(({ name, contents }) => {
    const picture = pictureOf({ contents })
    return picture ? [[name, picture.cid] as const] : []
  }))
}

/** The root listing’s `Mïmis` row, which nothing can change (R7). */
export async function systemChild(source: GraphTraversalSource): Promise<Listed> {
  const id = await systemSpot(source)
  const { value: childCount } = await source.V(id).outE('CONTAINS').count().next()
  const icon = (await iconsIn(source)).get(HOME)
  return {
    name: SYSTEM, ids: [id], parents: [], contents: [], container: true, childCount: Number(childCount), system: true,
    ...(icon ? { icon } : {}),
  }
}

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
      owner: v.pipe(v.string(), v.regex(/^0x[0-9a-f]{40}$/i), v.toLowerCase()),
      uuid: v.optional(v.string()),
      path: v.array(v.string()),
    }),
  }),
  v.strictObject({ list: v.array(v.strictObject({ name: v.string() })) }),
])

export type Walk = { owner: string, uuid?: string, path: Array<string> }
/**
 * `contents` are a Spot’s, & absent from what a Program lists. `icon`
 * is the cid of its picture in `/Mïmis/icons/`.
 */
export type Entry = { name: string, contents?: Array<Content>, icon?: string }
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

/**
 * Where `path`, in the system’s folder, leads: its entries, a file’s
 * listing, a published tree to walk, or the nearest folder it has.
 */
export async function locate(
  { source, path, scripts = installed }:
  { source: GraphTraversalSource, path: Array<string>, scripts?: Scripts },
): Promise<Located> {
  if(path[0]?.normalize('NFC') !== SYSTEM) {
    throw new Error(`“/${path.join('/')}” isn’t in the system’s folder.`)
  }
  let id = await systemSpot(source)
  for(let n = 1; n < path.length; n++) {
    const { value } = await (
      source.V(id).outE('CONTAINS').has('path', path[n]).inV()
      .project('id', 'label', 'script')
      .by(T.id)
      .by(T.label)
      .by(__.values('script').fold())
      .next()
    )
    if(value == null) return { missing: 'path', nearest: path.slice(0, n) }
    const row = value as Map<string, unknown>
    if(row.get('label') === 'Program') {
      const [script] = row.get('script') as Array<string>
      return run({ source, scripts, script, at: path.slice(0, n + 1), rest: path.slice(n + 1) })
    }
    id = row.get('id') as Id
  }
  const held = await heldBy(source.V(id))
  if(held.length === 0) {
    const file = await listingAt({ source, from: source.V(id), path: [] })
    if(file.contents.length > 0) return file
  }
  const icons = path.length === 1 ? await iconsIn(source) : new Map<string, string>()
  return {
    entries: (
      held.map((entry): Entry => {
        const icon = icons.get(entry.name)
        return { ...entry, ...(icon ? { icon } : {}) }
      })
      .sort(byKey(({ name }) => name))
    ),
  }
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
  { walk: { owner, uuid, path: rest }, ...asked }: Asked & { walk: Walk, hops?: number },
): Promise<Ended> {
  const ended = await followed({ ...asked, author: owner, path: rest, from: uuid })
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
