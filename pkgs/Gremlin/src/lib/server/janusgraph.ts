import gremlin from 'gremlin'
import { v7 as uuidV7 } from 'uuid'
import { error } from '@sveltejs/kit'
import { isSystem, reservedAt } from '#lib/names.js'
import settings from '#lib/settings.svelte.js'
import { getSessionAddress } from './auth.ts'

const { driver, process } = gremlin
const {
  statics: __, merge: Merge, t: T, direction: Direction, P,
} = process
export type GraphTraversalSource = (
  InstanceType<typeof process.GraphTraversalSource>
)
export type GraphTraversal = InstanceType<typeof process.GraphTraversal>
export type Id = string | number

const {
  DriverRemoteConnection,
  auth: { PlainTextSaslAuthenticator },
} = driver

export function connect() {
  if(settings.debugging) {
    console.debug({ Connecting: settings.janusGraphURL })
  }
  const opts: {
    authenticator?: InstanceType<typeof PlainTextSaslAuthenticator>
  } = {}
  if(settings.janusGraphUsername) {
    if(settings.debugging) {
      console.debug(
        `Connecting to Janus (${settings.janusGraphURL})`
        + ` as ${settings.janusGraphUsername}.`
      )
    }
    opts.authenticator = (
      new PlainTextSaslAuthenticator(
        settings.janusGraphUsername,
        settings.janusGraphPassword,
      )
    )
  }
  return new DriverRemoteConnection(
    settings.janusGraphURL, opts,
  )
}

/**
 * JanusGraph’s edge ids arrive as `{ relationId }`, & only the bare
 * string finds the edge again.
 */
export function edgeId(id: unknown) {
  const relationId = (id as { relationId?: unknown } | null)?.relationId
  if(typeof relationId !== 'string') {
    throw new Error(`Expected an edge id, got ${JSON.stringify(id)}.`)
  }
  return relationId
}

/**
 * A mid-traversal `E(id)`, which TinkerPop 3.7 has but gremlin’s types
 * leave out.
 */
export const edgeAt = (id: string) => (
  (__ as unknown as { E(id: string): GraphTraversal }).E(id)
)

let traversalSource: GraphTraversalSource | null | undefined
export function g() {
  if(!traversalSource) {
    const connection = connect()
    traversalSource = process.traversal().withRemote(connection)
  }
  return traversalSource
}

/** Runs `work` in a transaction, committed only if it succeeds. */
export async function inTransaction<T>(
  work: (source: GraphTraversalSource) => Promise<T>,
) {
  const tx = g().tx()
  try {
    const result = await work(tx.begin())
    await tx.commit()
    return result
  } catch(err) {
    // A failed commit has already closed the session, which then
    // refuses the rollback with “Connection has been closed.”
    await tx.rollback().catch(() => {})
    throw err
  }
}

/**
 * What `mergeV` matches the one `Users` root by. JanusGraph can’t index
 * a label alone, so the `root` key, under the `usersRoot` index, is what
 * keeps this from reading every vertex. A fresh `Map` each time, as
 * `mergeV` is handed it to keep.
 */
export const usersRoot = () => (
  new Map<unknown, string>([[T.label, 'Users'], ['root', 'Users']])
)

/**
 * `Users` -INCLUDES-> `User{address}`, merged, as a traversal at the
 * `User`, labeled `user`.
 */
const mergeUser = (
  { source, address, createdAt }:
  { source: GraphTraversalSource, address: string, createdAt: string },
) => (
  source
  .mergeV(usersRoot())
  .option(Merge.onCreate, { createdAt })
  .as('users')

  .mergeV(new Map([[T.label, 'User'], ['address', address]]))
  .option(Merge.onCreate, { createdAt })
  .as('user')

  .mergeE(new Map([
    [T.label, 'INCLUDES'],
    [Direction.out, Merge.outV],
    [Direction.in, Merge.inV],
  ]))
  .option(Merge.outV, __.select('users'))
  .option(Merge.inV, __.select('user'))
  .option(Merge.onCreate, { createdAt, author: address })

  .select('user')
)

/**
 * The id of the root Spot `address` `WRITES`, made, with its `User`,
 * if there’s none, as after the database is reset.
 */
export async function rootFor(
  { source = g(), address, now: createdAt = new Date().toISOString() }:
  { source?: GraphTraversalSource, address: string, now?: string },
) {
  const { value } = await (
    mergeUser({ source, address, createdAt })
    .coalesce(
      __.out('WRITES').hasLabel('Spot').limit(1),
      (
        __.addV('Spot')
        .property('createdAt', createdAt)
        .property('uuid', uuidV7())
        .as('root')
        .addE('WRITES')
        .from_('user')
        .select('root')
      ),
    )
    .id()
    .next()
  )
  if(value == null) throw new Error(`Couldn’t make a root Spot for ${address}.`)
  return value as Id
}

/**
 * `Users` → `User{address}` → `Device{uuid: device}` → `Updates`,
 * merged, so each author’s Device is recorded once however often its
 * Updates arrive. The `Updates` id.
 */
export async function mergeDevice(
  { source, address, device, now: createdAt }:
  {
    source: GraphTraversalSource
    address: string
    device: string
    now: string
  },
) {
  const { value } = await (
    mergeUser({ source, address, createdAt })
    .coalesce(
      __.out('USES').has('Device', 'uuid', device),
      (
        __.addV('Device')
        .property('uuid', device)
        .property('createdAt', createdAt)
        .as('added_device')
        .addE('USES')
        .from_('user')
        .property('createdAt', createdAt)
        .select('added_device')
      ),
    )
    .as('device')

    .coalesce(
      __.out('COMMITS').hasLabel('Updates'),
      (
        __.addV('Updates')
        .property('createdAt', createdAt)
        .as('added_updates')
        .addE('COMMITS')
        .from_('device')
        .property('createdAt', createdAt)
        .select('added_updates')
      ),
    )
    .id()
    .next()
  )
  return value as Id
}

export async function base(
  { source, address, now = new Date().toISOString() }:
  { source: GraphTraversalSource, address: string, now?: string },
) {
  const user = () => source.V().has('User', 'address', address)

  const { value: devices } = await (
    user().out('USES').hasLabel('Device').values('uuid').fold().next()
  )
  const [device = uuidV7()] = devices as Array<string>
  await mergeDevice({ source, address, device, now })
  await rootFor({ source, address, now })
}

// In-flight checks are shared, so a user’s first requests, arriving
// together, make one root between them.
const based = new Map<string, Promise<void>>()
export function verifyBase(address: string, source = g()) {
  let verified = based.get(address)
  if(!verified) {
    verified = base({ source, address }).catch((err) => {
      based.delete(address)
      throw err
    })
    based.set(address, verified)
  }
  return verified
}

/** The session’s address, once it has a root to work in. */
export async function ownAddress(opts: { throw?: boolean } = {}, source = g()) {
  const address = await getSessionAddress(opts)
  if(address) await verifyBase(address, source)
  return address
}

/**
 * The signed-in user’s root Spot, made if it’s missing. `verifyBase`
 * isn’t trusted for that, as a root can go away with a reset database.
 */
export async function writeLayer() {
  const address = (await ownAddress({ throw: true }))!
  const source = g()
  return source.V(await rootFor({ source, address }))
}

export const layerOf = (address: string, source = g()) => (
  source.V().hasLabel('User').has('address', address)
  .out('WRITES').hasLabel('Spot')
)

/**
 * The `INCLUDES.author` of each `User` whose tree holds `spot`, a Spot
 * or Content, by `CONTAINS` & `AS` alone, as opposed to through a mount.
 * With `former`, also by those since removed but once published.
 */
export async function ownersOf(
  { source, spot, former = false }:
  { source: GraphTraversalSource, spot: Id, former?: boolean },
) {
  const up = __.in_('CONTAINS', 'WRITES', 'AS')
  const users = await (
    source.V(spot)
    .hasLabel('Spot', 'Content')
    .repeat(
      (former ? __.union(up, __.inE('REMOVED').has('kind', P.within('CONTAINS', 'AS')).outV()) : up)
      .simplePath()
    )
    .until(__.hasLabel('User'))
    .dedup()
    .project('id', 'authors')
    .by(__.id())
    .by(__.inE('INCLUDES').values('author').fold())
    .toList()
  ) as Array<Map<string, unknown>>
  return [...new Set(users.map((user) => {
    const [author] = user.get('authors') as Array<string>
    if(author == null) {
      throw new Error(`User #${user.get('id')} has no INCLUDES author.`)
    }
    return author
  }))]
}

/**
 * Throws unless every named Spot is in the session user’s own tree,
 * as opposed to reached through a mount of someone else’s.
 */
export async function assertOwned(
  { source = g(), ids, address }:
  {
    source?: GraphTraversalSource
    ids: Record<string, unknown>
    address?: string | null
  }
) {
  address ??= await getSessionAddress({ throw: true })
  await Promise.all(Object.entries(ids).map(async ([role, id]) => {
    if(!['number', 'string'].includes(typeof id)) {
      throw error(400, `The ${role} id, “${id}”, isn’t a vertex id.`)
    }
    if(!(await ownersOf({ source, spot: id as Id })).includes(address!)) {
      throw error(
        403,
        `The ${role}, Spot #${id}, doesn’t belong to the user ${address}.`
      )
    }
  }))
}

const WRITES_PER_REQUEST = 100

/**
 * Runs `writes`, many to a request. The server refuses a request over
 * 64 KiB, & a `union()` much wider than this gets slower per write.
 */
export async function writeAll(
  source: GraphTraversalSource, writes: Array<GraphTraversal>,
) {
  for(let start = 0; start < writes.length; start += WRITES_PER_REQUEST) {
    await (
      source.inject(0)
      .union(...writes.slice(start, start + WRITES_PER_REQUEST))
      .count()
      .next()
    )
  }
}

/** Why nothing can be put in a Spot whose entries `script` computes. */
export const noEntries = (script: string) => (
  error(409, `This folder’s entries come from its “${script}” script, so nothing can be added to it.`)
)

/** The scripts of the incoming Spot & those it contains along `path`, but for its last. */
const scriptsAlong = ([name, ...rest]: Array<string>): GraphTraversal => (
  rest.length === 0 ? __.values('script') : (
    __.union(
      __.values('script'),
      __.outE('CONTAINS').has('path', name).inV().flatMap(scriptsAlong(rest)),
    )
  )
)

export async function mergePath({
  source = g(), containerId, path, now: createdAt, traversal,
}: {
  source?: GraphTraversalSource
  containerId?: number | null
  path: Array<string>
  now?: string
  traversal?: GraphTraversal
}) {
  createdAt ??= new Date().toISOString()
  const address = await getSessionAddress({ throw: true })

  console.debug({ Path: { address, containerId } })

  if(containerId != null) {
    await assertOwned({ source, ids: { container: containerId }, address })
    traversal = source.V(containerId)
  }
  traversal ??= await writeLayer()
  if(path.length > 0) {
    // A traversal can’t be both read & extended, & its `clone()`
    // shares its steps, so it’s read & begun again from its start.
    const { value: start } = await traversal.id().next()
    if(start == null) throw new Error(`No Spot to make “${path[0]}” in.`)
    if(isSystem(path[0]) && await source.V(start).in_('WRITES').hasNext()) reservedAt([], path[0])
    const { value: script } = await source.V(start).flatMap(scriptsAlong(path)).limit(1).next()
    if(script != null) throw noEntries(script as string)
    traversal = source.V(start)
  }

  for(const elem of path) {
    traversal = (
      traversal
      .as('parent')
      .coalesce(
        (
          __.outE('CONTAINS')
          .has('path', elem)
          .inV()
        ),
        (
          __.addV('Spot')
          .property(new Map(Object.entries(
            { createdAt, uuid: uuidV7() }
          )))
          .addE('CONTAINS')
          .from_('parent')
          .property(new Map(Object.entries(
            { path: elem, createdAt, uuid: uuidV7() }
          )))
          .inV()
        ),
      )
    )
  }

  return traversal
}
