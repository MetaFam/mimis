import gremlin from 'gremlin'
import { error } from '@sveltejs/kit'
import {
  ownersOf, type GraphTraversal, type GraphTraversalSource, type Id,
} from '#lib/server/janusgraph.js'
import { listingAt, withTargets } from '#lib/server/listing.js'

const { statics: __ } = gremlin.process

/** One saved state of a Content’s data. */
export interface Version {
  cid: string
  size: number
  /** Absent for a published version, whose Blob carries no time. */
  createdAt?: string
  published: boolean
  /** The Blob no other names as `previous`. */
  current: boolean
  /** The owners of the tree holding the Content. */
  authors: Array<string>
}

interface Row {
  blob: Id
  cid: string
  size: number
  createdAt: Array<string>
  published: Array<string>
  previous: Array<Id>
}

/**
 * The versions of `content`, or of its target if it’s a proxy, newest
 * first. They’re ordered here, by walking `PREVIOUS` from the current
 * Blob, since `repeat()` runs breadth-first.
 */
export async function versionsOf(
  { source, content }: { source: GraphTraversalSource, content: Id },
): Promise<Array<Version>> {
  const { value } = await (
    source.V(content)
    .flatMap(withTargets())
    .where(__.out('IS'))
    .limit(1)
    .project('id', 'blobs')
    .by(__.id())
    .by(
      __.outE('IS')
      .project('blob', 'cid', 'size', 'createdAt', 'published', 'previous')
      .by(__.inV().id())
      .by(__.inV().values('cid'))
      .by(__.inV().coalesce(__.values('size'), __.constant(0)))
      .by(__.inV().values('createdAt').fold())
      .by(__.values('published').fold())
      .by(__.inV().out('PREVIOUS').id().fold())
      .fold()
    )
    .next()
  )
  if(!value) throw new Error(`Content #${content} has no Blob.`)
  const found = value as Map<string, unknown>
  const holder = found.get('id') as Id
  const rows = (found.get('blobs') as Array<Map<string, unknown>>).map((row) => (
    Object.fromEntries(row) as unknown as Row
  ))

  const named = new Map<Id, number>()
  for(const { blob, previous } of rows) {
    if(previous.length > 1) throw new Error(`Blob #${blob} names ${previous.length} previous versions, a branch.`)
    for(const id of previous) named.set(id, (named.get(id) ?? 0) + 1)
  }
  const branched = [...named].find(([, count]) => count > 1)
  if(branched) throw new Error(`Blob #${branched[0]} is the previous version of ${branched[1]} Blobs, a branch.`)
  const current = rows.filter(({ blob }) => !named.has(blob))
  if(current.length !== 1) throw new Error(`Content #${holder} has ${current.length} current Blobs.`)

  const byId = new Map(rows.map((row) => [row.blob, row]))
  const ordered: Array<Row> = []
  for(let at: Row | undefined = current[0]; at; at = byId.get(at.previous[0])) {
    ordered.push(at)
  }
  if(ordered.length !== rows.length) {
    throw new Error(`Content #${holder} has Blobs its chain of versions doesn’t reach.`)
  }

  const authors = await ownersOf({ source, spot: holder })
  return ordered.map(({ blob, cid, size, createdAt: [createdAt], published }, index) => {
    if(createdAt == null) throw new Error(`Blob #${blob} has no createdAt.`)
    return {
      cid,
      size: Number(size),
      createdAt,
      published: published.length > 0,
      current: index === 0,
      authors,
    }
  })
}

/**
 * The versions of the Content with uuid `content` among those the user
 * sees at `path`.
 */
export async function versionsAt(
  { source, from, path, content }:
  {
    source: GraphTraversalSource
    from: GraphTraversal
    path: Array<string>
    content: string
  },
) {
  path = path.filter(Boolean)
  const { contents } = await listingAt({ source, from, path })
  const found = contents.find(({ uuid }) => uuid === content)
  if(!found) throw error(404, `No Content ${content} at /${path.join('/')}.`)
  return versionsOf({ source, content: found.id })
}
