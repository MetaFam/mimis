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
}

const utf8 = new TextEncoder()
export const byKey = <T>(key: (item: T) => string) => (a: T, b: T) => (
  compareBytes(utf8.encode(key(a)), utf8.encode(key(b)))
)

type Entry = Record<string, unknown>
type Version = { uuid: string, previous?: CID, root?: true } & Record<string, unknown>

/**
 * The tree published by the Update chain ending at `head`, read from
 * blocks alone, as contracts/documents.md’s “Reading” describes. A
 * proxy shows its target as published in its creator’s tree, if
 * `heads` has the creator’s latest Update.
 */
export async function rebuild(
  { head, blocks, heads = new Map() }:
  { head: CID, blocks: Pick<Blocks, 'get'>, heads?: Map<string, CID> },
): Promise<Tree> {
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
    return (field: string) => [...state.get(field)!.values()]
  }

  /** The Content a holding `entry` names, folded from its `target`. */
  const contentOf = async ({ uuid, type, after, target }: Entry): Promise<Content> => {
    const newest = CID.asCID(target)
    if(!newest) throw new Error(`Content ${uuid} has no target.`)
    const version = await read<Version>(newest)
    if(version.uuid !== uuid) {
      throw new Error(`Content version ${newest} is ${version.uuid}, not ${uuid}.`)
    }
    const held = await fold(newest, ['blobs', 'mounts'])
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

  /** The tree an Update chain publishes, with its proxies unresolved. */
  const treeFrom = async (chain: Array<{ cid: CID, update: Update }>) => {
    const latest = new Map<string, CID>()
    for(const { update } of chain) {
      for(const [uuid, cid] of await list(update.spots, blocks)) latest.set(uuid, cid)
    }

    const [first] = chain
    const indexed = await list(first.update.spots, blocks)
    const unmarked = new Error(`No root in Update ${first.cid}.`)
    if(indexed.length !== 1) throw unmarked
    const [[rootUuid, rootVersion]] = indexed
    let oldest = await read<Version>(rootVersion)
    while(oldest.previous) oldest = await read<Version>(oldest.previous)
    if(oldest.root !== true) throw unmarked

    const spotAt = async (uuid: string, target: CID): Promise<Tree> => {
      const entries = await fold(
        latest.get(uuid) ?? target, ['contains', 'mounts', 'contents'],
      )
      const tree: Tree = { contents: [], mounts: [], linked: [], children: {} }
      for(const entry of entries('contents')) tree.contents.push(await contentOf(entry))
      for(const { uuid, path, target: mounted, creator, order } of entries('mounts')) {
        const by = creator ? { creator: creator as string } : {}
        if(path == null) {
          tree.mounts.push({ target: mounted as string, ...by, order: order as number })
        } else {
          tree.linked.push({
            uuid: uuid as string, path: path as string, target: mounted as string, ...by,
          })
        }
      }
      for(const { path, target: child } of entries('contains')) {
        const { uuid: childUuid } = await read<Version>(child as CID)
        tree.children[path as string] = await spotAt(childUuid, child as CID)
      }
      tree.contents = rank(tree.contents)
      tree.mounts.sort(byKey(({ target }) => target))
      tree.linked.sort(byKey(({ uuid }) => uuid))
      return tree
    }

    return spotAt(rootUuid, rootVersion)
  }

  const chain = await updatesFrom(head)
  const own = chain[0].update.author
  const tree = await treeFrom(chain)

  const creators = new Map<string, Promise<{ chain: typeof chain, tree?: Promise<Tree> }>>()
  const creatorAt = (address: string) => {
    if(!creators.has(address)) {
      creators.set(address, (async () => {
        const head = heads.get(address)!
        const chain = await updatesFrom(head)
        const { author } = chain[0].update
        if(author !== address) throw new Error(`Update ${head} is by ${author}, not ${address}.`)
        return { chain }
      })())
    }
    return creators.get(address)!
  }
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
   * Content `target` as published by `address`. There’s no index of
   * Contents, so the Spot that held it when the proxy was written is
   * looked up, which reads only the index nodes on its key’s path. If
   * the target has moved since, or that Spot was never indexed, the
   * creator’s whole tree is searched.
   */
  const lookup = async (address: string, target: string, spot?: string) => {
    if(address === own) return find(tree, target)
    if(!heads.has(address)) return undefined
    const creator = await creatorAt(address)
    if(spot) {
      for(const { update } of creator.chain.toReversed()) {
        const version = await get(update.spots, spot, blocks)
        if(!version) continue
        const entry = (await fold(version, ['contents']))('contents').find(({ uuid }) => (
          uuid === target
        ))
        if(entry) return contentOf(entry)
        break
      }
    }
    creator.tree ??= treeFrom(creator.chain)
    return find(await creator.tree, target)
  }

  const resolve = async (
    proxy: Content, address: string, seen: Set<string>,
  ): Promise<Array<Blob> | undefined> => {
    if(proxy.mounts.length === 0) return proxy.blobs
    if(proxy.mounts.length > 1) {
      throw new Error(`Content ${proxy.uuid} mounts ${proxy.mounts.length} targets.`)
    }
    const [{ target, spot, creator = address }] = proxy.mounts
    if(seen.has(target)) return undefined
    const found = await lookup(creator, target, spot)
    return found && resolve(found, creator, new Set([...seen, target]))
  }
  const proxies = (tree: Tree): Array<Content> => [
    ...tree.contents.filter(({ mounts }) => mounts.length > 0),
    ...Object.values(tree.children).flatMap(proxies),
  ]
  for(const proxy of proxies(tree)) {
    const shows = await resolve(proxy, own, new Set([proxy.uuid]))
    if(shows) proxy.shows = shows
  }
  return tree
}
