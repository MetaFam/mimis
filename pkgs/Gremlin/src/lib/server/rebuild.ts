import * as dagCBOR from '@ipld/dag-cbor'
import { CID } from 'multiformats/cid'
import { compareBytes, get, list } from '#lib/mst.js'
import { rank } from '#lib/rank.js'
import { validateUpdate, type Update } from '#lib/updates.js'
import type { Blocks } from '#lib/server/blocks.js'

export type Blob = { uuid: string, cid: string, size: number, previous?: string }
export interface Content {
  uuid: string
  type: string
  after?: string
  blobs: Array<Blob>
  mounts: Array<{ target: string, spot?: string, creator?: string }>
  /** A proxy’s target’s representations, if it could be found. */
  shows?: Array<Blob>
}

export interface Tree {
  /** In rank order. */
  contents: Array<Content>
  mounts: Array<{ target: string, creator?: string, order: number }>
  /** Mounted links, by the uuid of the link each mounts. */
  linked: Array<{ uuid: string, path: string, target: string, creator?: string }>
  children: Record<string, Tree>
  /** What computes its entries, if something does. */
  script?: string
}

const utf8 = new TextEncoder()
export const byKey = <T>(key: (item: T) => string) => (a: T, b: T) => (
  compareBytes(utf8.encode(key(a)), utf8.encode(key(b)))
)

type Entry = Record<string, unknown>
type Version = { uuid: string, previous?: CID, root?: true, script?: string } & Record<string, unknown>

/** A published Spot folded from its versions, without its children’s. */
export interface Folded extends Omit<Tree, 'children'> {
  uuid: string
  /** Each child’s name & the version its entry links. */
  contains: Array<{ path: string, target: CID }>
}

/**
 * The most recently used of up to `size` values, made by `make` on a
 * miss. A promise that rejects is forgotten, so a failed read is
 * tried again.
 */
export function lru<K, V>(size: number) {
  const items = new Map<K, V>()
  return (key: K, make: () => V) => {
    if(items.has(key)) {
      const value = items.get(key)!
      items.delete(key)
      items.set(key, value)
      return value
    }
    const value = make()
    items.set(key, value)
    if(value instanceof Promise) {
      value.catch(() => {
        if(items.get(key) === value) items.delete(key)
      })
    }
    if(items.size > size) items.delete(items.keys().next().value!)
    return value
  }
}

const memo = <K, V>() => lru<K, Promise<V>>(Infinity)

/** Each Update’s own `spots` index, by the Update’s CID. */
const indexes = lru<string, Promise<Map<string, CID>>>(1024)

/**
 * The tree published by the Update chain ending at `head`, read from
 * blocks alone, as contracts/documents.md’s “Reading” describes, &
 * only as far as it’s asked for.
 */
export function publishedReader(
  { head, blocks }: { head: CID, blocks: Pick<Blocks, 'get'> },
) {
  const cache = new Map<string, unknown>()
  const read = async <T>(cid: CID) => {
    const at = cid.toString()
    if(!cache.has(at)) cache.set(at, dagCBOR.decode(await blocks.get(cid)))
    return cache.get(at) as T
  }

  /** The Updates from `head` back, oldest first, all by one Device. */
  const updatesFrom = async (head: CID) => {
    const chain: Array<{ cid: CID, update: Update }> = []
    for(let at: CID | undefined = head; at;) {
      const update = await validateUpdate(await read(at))
      const [{ update: next } = { update }] = chain
      if(update.author !== next.author) {
        throw new Error(`Update ${at} is by ${update.author}, not ${next.author}.`)
      }
      if(update.device !== next.device) {
        throw new Error(`Update ${at} is from Device ${update.device}, not ${next.device}.`)
      }
      chain.unshift({ cid: at, update })
      at = update.previous
    }
    return chain
  }

  /** Each field’s entries by key, from the oldest version to `newest`. */
  const fold = async (newest: CID, fields: Array<string>) => {
    const versions: Array<Version> = []
    for(let at: CID | undefined = newest; at;) {
      const version: Version = await read<Version>(at)
      versions.unshift(version)
      at = version.previous
    }
    const state = new Map(fields.map((field) => [field, new Map<string, Entry>()]))
    for(const version of versions) {
      for(const field of fields) {
        for(const entry of (version[field] ?? []) as Array<Entry>) {
          const entries = state.get(field)!
          if('tombstone' in entry) {
            entries.delete(entry.tombstone as string)
          } else {
            entries.set((entry.uuid ?? entry.target) as string, entry)
          }
        }
      }
    }
    return {
      entries: (field: string) => [...state.get(field)!.values()],
      script: versions.findLast(({ script }) => script != null)?.script,
    }
  }

  /** The Content a holding `entry` names, folded from its `target`. */
  const contentOf = async ({ uuid, type, after, target }: Entry): Promise<Content> => {
    const newest = CID.asCID(target)
    if(!newest) throw new Error(`Content ${uuid} has no target.`)
    const version = await read<Version>(newest)
    if(version.uuid !== uuid) {
      throw new Error(`Content version ${newest} is ${version.uuid}, not ${uuid}.`)
    }
    const { entries: held } = await fold(newest, ['blobs', 'mounts'])
    return {
      uuid: uuid as string,
      type: type as string,
      ...(after == null ? {} : { after: after as string }),
      blobs: (
        held('blobs')
        .map(({ uuid, cid, size, previous }) => ({
          uuid: uuid as string,
          cid: String(cid),
          size: size as number,
          ...(previous == null ? {} : { previous: previous as string }),
        }))
        .sort(byKey(({ uuid }) => uuid))
      ),
      mounts: (
        held('mounts')
        .map(({ target, spot, creator }) => ({
          target: target as string,
          ...(spot == null ? {} : { spot: spot as string }),
          ...(creator == null ? {} : { creator: creator as string }),
        }))
        .sort(byKey(({ target }) => target))
      ),
    }
  }

  const once = memo<string, unknown>()
  const updates = () => (
    once('updates', () => updatesFrom(head)) as Promise<Array<{ cid: CID, update: Update }>>
  )

  const indexOf = ({ cid, update }: { cid: CID, update: Update }) => (
    indexes(cid.toString(), async () => new Map(await list(update.spots, blocks)))
  )

  /** Each Spot’s newest version in the chain. */
  const latest = () => (
    once('latest', async () => {
      const newest = new Map<string, CID>()
      for(const each of await updates()) {
        for(const [uuid, version] of await indexOf(each)) newest.set(uuid, version)
      }
      return newest
    }) as Promise<Map<string, CID>>
  )

  const folds = memo<string, Folded>()
  const spotAt = (uuid: string, target: CID) => (
    folds(`${uuid} ${target}`, async () => {
      const { entries, script } = await fold(
        (await latest()).get(uuid) ?? target, ['contains', 'mounts', 'contents'],
      )
      const spot: Folded = {
        uuid, contents: [], mounts: [], linked: [], contains: [], ...(script ? { script } : {}),
      }
      for(const entry of entries('contents')) spot.contents.push(await contentOf(entry))
      for(const { uuid, path, target: mounted, creator, order } of entries('mounts')) {
        const by = creator ? { creator: creator as string } : {}
        if(path == null) {
          spot.mounts.push({ target: mounted as string, ...by, order: order as number })
        } else {
          spot.linked.push({
            uuid: uuid as string, path: path as string, target: mounted as string, ...by,
          })
        }
      }
      for(const { path, target: child } of entries('contains')) {
        spot.contains.push({ path: path as string, target: child as CID })
      }
      spot.contents = rank(spot.contents)
      spot.mounts.sort(byKey(({ target }) => target))
      spot.linked.sort(byKey(({ uuid }) => uuid))
      return spot
    })
  )

  /** The Spot a `contains` entry names, at its newest version. */
  const childOf = async ({ target }: Folded['contains'][number]) => (
    spotAt((await read<Version>(target)).uuid, target)
  )

  const root = () => (
    once('root', async () => {
      const [first] = await updates()
      const indexed = [...await indexOf(first)]
      const unmarked = new Error(`No root in Update ${first.cid}.`)
      if(indexed.length !== 1) throw unmarked
      const [[rootUuid, rootVersion]] = indexed
      let oldest = await read<Version>(rootVersion)
      while(oldest.previous) oldest = await read<Version>(oldest.previous)
      if(oldest.root !== true) throw unmarked
      return spotAt(rootUuid, rootVersion)
    }) as Promise<Folded>
  )

  /**
   * Spot `uuid` at its latest version. The index has only Spots
   * published more than once, so others are searched for, breadth
   * first.
   */
  const spotOf = async (uuid: string) => {
    const version = (await latest()).get(uuid)
    if(version) return spotAt(uuid, version)
    for(let level = [await root()]; level.length > 0;) {
      const found = level.find((spot) => spot.uuid === uuid)
      if(found) return found
      level = await Promise.all(level.flatMap(({ contains }) => contains.map(childOf)))
    }
    return undefined
  }

  /**
   * The Spots from the root, or from Spot `from`, down `path`, or the
   * segment at which the path leaves the tree, & the script of the Spot
   * it leaves, if it has one.
   */
  const at = async (
    path: Array<string>, from?: string,
  ): Promise<{ spots: Array<Folded> } | { missing: number, script?: string } | { missing: 'spot' }> => {
    const start = from == null ? await root() : await spotOf(from)
    if(!start) return { missing: 'spot' }
    const spots = [start]
    for(const [n, name] of path.entries()) {
      const { contains, script } = spots.at(-1)!
      const entry = contains.find(({ path }) => path === name)
      if(!entry) return { missing: n, ...(script ? { script } : {}) }
      spots.push(await childOf(entry))
    }
    return { spots }
  }

  /** The whole tree, with its proxies unresolved. */
  const tree = () => (
    once('tree', async () => {
      const walk = async (spot: Folded): Promise<Tree> => {
        const children: Record<string, Tree> = {}
        for(const entry of spot.contains) children[entry.path] = await walk(await childOf(entry))
        const { contents, mounts, linked, script } = spot
        return {
          contents: contents.map((content) => ({ ...content })),
          mounts,
          linked,
          children,
          ...(script ? { script } : {}),
        }
      }
      return walk(await root())
    }) as Promise<Tree>
  )

  const find = (tree: Tree, uuid: string): Content | undefined => {
    const here = tree.contents.find((content) => content.uuid === uuid)
    if(here) return here
    for(const child of Object.values(tree.children)) {
      const found = find(child, uuid)
      if(found) return found
    }
    return undefined
  }

  /**
   * Content `target` as published here. There’s no index of Contents,
   * so the Spot that held it when the proxy was written is looked up,
   * which reads only the index nodes on its key’s path. If the target
   * has moved since, or that Spot was never indexed, the whole tree is
   * searched.
   */
  const lookup = async (target: string, spot?: string) => {
    if(spot) {
      for(const { update } of (await updates()).toReversed()) {
        const version = await get(update.spots, spot, blocks)
        if(!version) continue
        const entry = (await fold(version, ['contents'])).entries('contents').find(({ uuid }) => (
          uuid === target
        ))
        if(entry) return contentOf(entry)
        break
      }
    }
    return find(await tree(), target)
  }

  const author = async () => (await updates())[0].update.author

  return { updates, latest, spotAt, childOf, at, tree, lookup, author }
}

export type Reader = ReturnType<typeof publishedReader>

/**
 * A proxy’s target’s representations, followed through the published
 * tree `readerOf` gives for each address, if it knows one.
 */
export async function shownBy(
  proxy: Content,
  address: string,
  readerOf: (address: string) => Promise<Reader | undefined>,
  seen = new Set([proxy.uuid]),
): Promise<Array<Blob> | undefined> {
  if(proxy.mounts.length === 0) return proxy.blobs
  if(proxy.mounts.length > 1) {
    throw new Error(`Content ${proxy.uuid} mounts ${proxy.mounts.length} targets.`)
  }
  const [{ target, spot, creator = address }] = proxy.mounts
  if(seen.has(target)) return undefined
  const found = await (await readerOf(creator))?.lookup(target, spot)
  return found && shownBy(found, creator, readerOf, new Set([...seen, target]))
}

/**
 * The reader of `head`, once its first Update is known to be by
 * `address`.
 */
export async function authoredBy(reader: Reader, head: CID, address: string) {
  const author = await reader.author()
  if(author !== address) throw new Error(`Update ${head} is by ${author}, not ${address}.`)
  return reader
}

/**
 * The tree published by the Update chain ending at `head`. A proxy
 * shows its target as published in its creator’s tree, if `heads` has
 * the creator’s latest Update.
 */
export async function rebuild(
  { head, blocks, heads = new Map() }:
  { head: CID, blocks: Pick<Blocks, 'get'>, heads?: Map<string, CID> },
): Promise<Tree> {
  const own = publishedReader({ head, blocks })
  const tree = await own.tree()
  const address = await own.author()
  const creators = new Map<string, Promise<Reader>>()
  const readerOf = async (creator: string) => {
    if(creator === address) return own
    const at = heads.get(creator)
    if(!at) return undefined
    if(!creators.has(creator)) {
      creators.set(creator, authoredBy(publishedReader({ head: at, blocks }), at, creator))
    }
    return creators.get(creator)
  }
  const proxies = (tree: Tree): Array<Content> => [
    ...tree.contents.filter(({ mounts }) => mounts.length > 0),
    ...Object.values(tree.children).flatMap(proxies),
  ]
  for(const proxy of proxies(tree)) {
    const shows = await shownBy(proxy, address, readerOf)
    if(shows) proxy.shows = shows
  }
  return tree
}
