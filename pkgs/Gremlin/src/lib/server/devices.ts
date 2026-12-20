import gremlin from 'gremlin'

const { process } = gremlin
const { statics: __, merge: Merge, t: T, direction: Direction } = process

export type GraphTraversalSource = (
  InstanceType<typeof process.GraphTraversalSource>
)
export type Id = string | number

/** Runs `work` in a transaction on `source`, committed only if it succeeds. */
export async function transact<T>(
  source: GraphTraversalSource,
  work: (source: GraphTraversalSource) => Promise<T>,
) {
  const tx = source.tx()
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
export const mergeUser = (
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
