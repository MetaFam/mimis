import gremlin from 'gremlin'
import { error, isHttpError } from '@sveltejs/kit'
import { CID } from 'multiformats/cid'
import type { Blocks } from '#lib/server/blocks.js'
import type { GraphTraversalSource } from '#lib/server/janusgraph.js'
import type { Content as Listed, Listed as Child, Listing } from '#lib/server/listing.js'
import type { Version } from '#lib/server/versions.js'
import {
  authoredBy, byKey, lru, publishedReader, shownBy,
  type Blob, type Folded, type Reader,
} from '#lib/server/rebuild.js'

const { statics: __, order: Order } = gremlin.process

type Source = GraphTraversalSource
type Get = Pick<Blocks, 'get'>

export interface PublishedListing extends Listing<Child> {
  /** The Update shown. */
  head: string
  /** Listed, never merged in (FR-018). */
  mounts: Array<{ name?: string, target: string, creator?: string }>
  /** Proxies whose target couldn’t be found. */
  unresolved: Array<{ uuid: string, type: string, target: string, creator?: string }>
}

type Tagged<T> = T & { device: string }

export interface Conglomeration {
  conglomeration: true
  /** The device asked for, when it isn’t the author’s. */
  unknown?: string
  /** Newest Update first, by its `createdAt`, which isn’t signed. */
  devices: Array<{ device: string, head: string, at: string }>
  /** Each name once, with the devices that have it. */
  children: Array<Omit<Child, 'contents'> & { devices: Array<string>, contents: Array<Tagged<Listed>> }>
  contents: Array<Tagged<Listed>>
  mounts: Array<Tagged<PublishedListing['mounts'][number]>>
  unresolved: Array<Tagged<PublishedListing['unresolved'][number]>>
  /** The script computing its entries, if one does. */
  script?: string
}

export type Missing = (
  | { missing: 'author' | 'updates' | 'spot' }
  /** With the `script` computing the entries of the Spot at `nearest`, if one does. */
  | { missing: 'path', nearest: Array<string>, script?: string }
)

export type PublishedResult = Missing | PublishedListing | Conglomeration

/** Blocks whose failures are 504s naming the block. */
const fetching = (blocks: Get): Get => ({
  get: async (cid) => {
    try {
      return await blocks.get(cid)
    } catch(err) {
      throw error(504, `Fetching block ${cid} failed: ${(err as Error).message}`)
    }
  },
})

// Readers never go stale: every block they read is content-addressed,
// & a newer head is a new key.
const readers = lru<string, Reader>(32)

export const readerFor = (head: CID, blocks: Get) => (
  readers(head.toString(), () => publishedReader({ head, blocks: fetching(blocks) }))
)

/** The latest of `device`’s recorded Updates (R4). */
export async function headOf(
  { source, author, device }: { source: Source, author: string, device: string },
) {
  const { value } = await (
    source.V().has('User', 'address', author.toLowerCase())
    .out('USES').has('Device', 'uuid', device)
    .out('COMMITS').out('SPANS')
    .order().by('sequence', Order.desc)
    .limit(1)
    .values('cid')
    .next()
  )
  return value == null ? undefined : CID.parse(value as string)
}

/** Whether any of `author`’s Devices has a recorded Update. */
export const hasPublished = (
  { source, author }: { source: Source, author: string },
) => (
  source.V().has('User', 'address', author).out('USES').out('COMMITS').out('SPANS').hasNext()
)

/** Each of `author`’s Devices, with its latest recorded Update, if any. */
async function devicesOf({ source, author }: { source: Source, author: string }) {
  const rows = await (
    source.V().has('User', 'address', author)
    .out('USES').hasLabel('Device')
    .project('device', 'head')
    .by('uuid')
    .by(
      __.out('COMMITS').out('SPANS')
      .order().by('sequence', Order.desc)
      .limit(1)
      .values('cid')
      .fold()
    )
    .toList()
  ) as Array<Map<string, unknown>>
  return rows.map((row) => {
    const [head] = row.get('head') as Array<string>
    return { device: row.get('device') as string, ...(head ? { head } : {}) }
  })
}

/**
 * The published tree of each proxy’s creator, by their most recently
 * recorded Update across their devices (R4), read for each request so
 * a newer one shows at once.
 */
export function creatorHeads(
  { source, blocks, author, own }: { source: Source, blocks: Get, author: string, own: Reader },
) {
  const creators = new Map<string, Promise<Reader | undefined>>()
  return (address: string) => {
    if(address === author) return Promise.resolve(own)
    if(!creators.has(address)) {
      creators.set(address, (async () => {
        const { value } = await (
          source.V().has('User', 'address', address)
          .out('USES').out('COMMITS').out('SPANS')
          .order().by('createdAt', Order.desc).by('sequence', Order.desc)
          .limit(1)
          .values('cid')
          .next()
        )
        if(value == null) return undefined
        const head = CID.parse(value as string)
        return authoredBy(readerFor(head, blocks), head, address)
      })())
    }
    return creators.get(address)!
  }
}

/** The Blob no other names as `previous`, ties going to the greatest uuid (R7). */
const currentOf = (blobs: Array<Blob>) => {
  const named = new Set(blobs.flatMap(({ previous }) => (previous ? [previous] : [])))
  return blobs.filter(({ uuid }) => !named.has(uuid)).sort(byKey(({ uuid }) => uuid)).at(-1)
}

/** `blobs` from the current one back, by `previous`. */
const chainOf = (blobs: Array<Blob>) => {
  const byUuid = new Map(blobs.map((blob) => [blob.uuid, blob]))
  const chain: Array<Blob> = []
  for(let at = currentOf(blobs); at && !chain.includes(at); at = at.previous ? byUuid.get(at.previous) : undefined) {
    chain.push(at)
  }
  return chain
}

type ReaderOf = (address: string) => Promise<Reader | undefined>

/** A Spot’s Contents as a listing shows them, & its proxies that don’t resolve. */
async function contentsOf(spot: Folded, author: string, readerOf: ReaderOf) {
  const contents: Array<Listed> = []
  const unresolved: PublishedListing['unresolved'] = []
  for(const content of spot.contents) {
    const shows = await shownBy(content, author, readerOf)
    const chain = chainOf(shows ?? [])
    if(chain.length === 0) {
      if(content.mounts.length > 0) {
        const [{ target, creator }] = content.mounts
        unresolved.push({
          uuid: content.uuid, type: content.type, target, ...(creator ? { creator } : {}),
        })
      }
      continue
    }
    const [{ cid, size }] = chain
    contents.push({
      id: content.uuid,
      uuid: content.uuid,
      type: content.type,
      cid,
      size,
      versions: chain.length,
      spot: spot.uuid,
      ...(content.after == null ? {} : { after: content.after }),
    })
  }
  return { contents, unresolved }
}

/** The listing of the last of `spots`, with its children folded a level down. */
async function listingOf(
  { reader, spots, head, author, readerOf }:
  { reader: Reader, spots: Array<Folded>, head: CID, author: string, readerOf: ReaderOf },
): Promise<PublishedListing> {
  const spot = spots.at(-1)!
  const children = await Promise.all(spot.contains.map(async (entry) => {
    const child = await reader.childOf(entry)
    return {
      name: entry.path,
      ids: [child.uuid],
      parents: [spot.uuid],
      contents: (await contentsOf(child, author, readerOf)).contents,
      container: child.contains.length + child.mounts.length + child.linked.length > 0 || child.script != null,
      ...(child.script ? { script: child.script } : {}),
      childCount: child.contains.length + child.linked.length,
    }
  }))
  const { contents, unresolved } = await contentsOf(spot, author, readerOf)
  const by = (creator?: string) => (creator && creator !== author ? { creator } : {})
  return {
    head: head.toString(),
    ...(spot.script ? { script: spot.script } : {}),
    layers: [spot.uuid],
    own: null,
    contents,
    children: children.sort(byKey(({ name }) => name)),
    mounts: [
      ...spot.mounts.map(({ target, creator }) => ({ target, ...by(creator) })),
      ...spot.linked.map(({ path, target, creator }) => ({ name: path, target, ...by(creator) })),
    ],
    unresolved,
  }
}

/** Errors other than a block’s timeout are the published data’s, so 500s. */
const failing = (err: unknown): never => {
  if(isHttpError(err)) throw err
  throw error(500, (err as Error)?.message ?? String(err))
}

/** `head`’s reader, & what it has at `path`. */
async function readAt(
  { source, blocks, author, head, path, from }:
  { source: Source, blocks: Get, author: string, head: CID, path: Array<string>, from?: string },
) {
  const reader = await authoredBy(readerFor(head, blocks), head, author)
  const readerOf = creatorHeads({ source, blocks, author, own: reader })
  return { reader, readerOf, found: await reader.at(path, from) }
}

/**
 * What `author` published at `path`, below Spot `from` or their root,
 * from `device`, as its latest Update has it, or from every device
 * they’ve published from, when `device` is absent or isn’t theirs.
 */
export async function publishedAt(
  { source, blocks, author: given, device, path, from }:
  { source: Source, blocks: Get, author: string, device?: string, path: Array<string>, from?: string },
): Promise<PublishedResult> {
  const author = given.toLowerCase()
  try {
    const devices = await devicesOf({ source, author })
    if(devices.length === 0) return { missing: 'author' }
    const named = devices.find((each) => each.device === device)
    if(named) {
      if(!named.head) return { missing: 'updates' }
      const head = CID.parse(named.head)
      const { reader, readerOf, found } = await readAt({ source, blocks, author, head, path, from })
      if('missing' in found && found.missing === 'spot') return { missing: 'spot' }
      if('missing' in found) return missingPath(path, [found])
      return await listingOf({ reader, spots: found.spots, head, author, readerOf })
    }
    return await conglomerate({ source, blocks, author, device, path, from, devices })
  } catch(err) {
    return failing(err)
  }
}

/** The furthest any of `reads` got along `path`. */
const missingPath = (path: Array<string>, reads: Array<{ missing: number, script?: string }>) => {
  const depth = Math.max(...reads.map(({ missing }) => missing))
  const script = reads.find((read) => read.missing === depth && read.script)?.script
  return { missing: 'path' as const, nearest: path.slice(0, depth), ...(script ? { script } : {}) }
}

async function conglomerate(
  { source, blocks, author, device, path, from, devices }:
  {
    source: Source
    blocks: Get
    author: string
    device?: string
    path: Array<string>
    from?: string
    devices: Awaited<ReturnType<typeof devicesOf>>
  },
): Promise<Missing | Conglomeration> {
  const published = devices.flatMap(({ device, head }) => (head ? [{ device, head }] : []))
  if(published.length === 0) return { missing: 'updates' }
  const all = (await Promise.all(published.map(async ({ device, head }) => {
    const cid = CID.parse(head)
    const { reader, readerOf, found } = await readAt({ source, blocks, author, head: cid, path, from })
    if('missing' in found && found.missing === 'spot') return []
    const { createdAt: at } = (await reader.updates()).at(-1)!.update
    const listing = 'missing' in found ? undefined : await listingOf({ reader, spots: found.spots, head: cid, author, readerOf })
    return [{ device, head, at, found, listing }]
  }))).flat()
  if(all.length === 0) return { missing: 'spot' }
  const reads = all.sort((a, b) => b.at.localeCompare(a.at) || b.device.localeCompare(a.device))
  const listed = reads.flatMap(({ device, listing }) => (listing ? [{ device, listing }] : []))
  if(listed.length === 0) {
    return missingPath(path, reads.flatMap(({ found }) => ('missing' in found ? [found] : [])))
  }

  const tag = <T>(device: string) => (item: T) => ({ ...item, device })
  const children = new Map<string, Conglomeration['children'][number]>()
  for(const { device, listing } of listed) {
    for(const child of listing.children) {
      const contents = child.contents.map(tag<Listed>(device))
      const known = children.get(child.name)
      if(known) {
        known.devices.push(device)
        known.ids.push(...child.ids)
        known.contents.push(...contents)
        known.container ||= child.container
        known.childCount = Math.max(known.childCount, child.childCount)
      } else {
        children.set(child.name, { ...child, ids: [...child.ids], devices: [device], contents })
      }
    }
  }
  const script = listed.find(({ listing }) => listing.script)?.listing.script
  return {
    conglomeration: true,
    ...(script ? { script } : {}),
    ...(device ? { unknown: device } : {}),
    devices: reads.map(({ device, head, at }) => ({ device, head, at })),
    children: [...children.values()].sort(byKey(({ name }) => name)),
    contents: listed.flatMap(({ device, listing }) => listing.contents.map(tag<Listed>(device))),
    mounts: listed.flatMap(({ device, listing }) => listing.mounts.map(tag<PublishedListing['mounts'][number]>(device))),
    unresolved: listed.flatMap(({ device, listing }) => (
      listing.unresolved.map(tag<PublishedListing['unresolved'][number]>(device))
    )),
  }
}

/** The published versions of Content `content` at `path`, newest first (R7). */
export async function publishedVersionsAt(
  { source, blocks, author: given, device, path, from, content }:
  {
    source: Source
    blocks: Get
    author: string
    device: string
    path: Array<string>
    from?: string
    content: string
  },
): Promise<Array<Version>> {
  const author = given.toLowerCase()
  try {
    const head = await headOf({ source, author, device })
    if(!head) return []
    const { readerOf, found } = await readAt({ source, blocks, author, head, path, from })
    if('missing' in found) return []
    const held = found.spots.at(-1)!.contents.find(({ uuid }) => uuid === content)
    if(!held) return []
    const creator = held.mounts[0]?.creator ?? author
    return chainOf(await shownBy(held, author, readerOf) ?? []).map(({ cid, size }, idx) => ({
      cid, size, published: true, current: idx === 0, authors: [creator],
    }))
  } catch(err) {
    return failing(err)
  }
}

/** The signed-in user’s publishing Device, the one `prepare()` signs with (R9). */
export async function deviceOf({ source, address }: { source: Source, address: string }) {
  const { value } = await (
    source.V().has('User', 'address', address.toLowerCase())
    .out('USES').hasLabel('Device')
    .order().by('createdAt')
    .limit(1)
    .project('device', 'published')
    .by('uuid')
    .by(__.out('COMMITS').out('SPANS').count())
    .next()
  )
  if(value == null) throw error(500, `${address} has no Device.`)
  const row = value as Map<string, unknown>
  return { device: row.get('device') as string, published: Number(row.get('published')) > 0 }
}

