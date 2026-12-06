import gremlin from 'gremlin'
import * as v from 'valibot'
import { error, isHttpError } from '@sveltejs/kit'
import { SYSTEM } from '#lib/names.js'
import type { GraphTraversalSource, Id } from '#lib/server/janusgraph.js'
import type { Listed } from '#lib/server/listing.js'
import { byKey } from '#lib/server/rebuild.js'

const {
  statics: __, merge: Merge, t: T, direction: Direction,
} = gremlin.process

export const SYSTEM_SPOT = '00000000-0000-7000-8000-6d696d697300'
export const USERS_LINK = '00000000-0000-7000-8000-757365727300'
export const USERS_PROGRAM = '00000000-0000-7000-8000-70726f677200'

/**
 * The system’s `/Mïmis/` Spot, holding the `users` Program. No `User`
 * `WRITES` it, so it has no owner: commands on it are refused, & no
 * one’s published tree reaches it (R1).
 */
export async function systemSpot(source: GraphTraversalSource) {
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
    .option(Merge.onCreate, { createdAt, path: 'users' })

    .select('system')
    .id()
    .next()
  )
  return value as Id
}

/** The root listing’s `Mïmis` row, which nothing can change (R7). */
export async function systemChild(source: GraphTraversalSource): Promise<Listed> {
  const id = await systemSpot(source)
  const { value: childCount } = await source.V(id).outE('CONTAINS').count().next()
  return {
    name: SYSTEM, ids: [id], parents: [], contents: [], container: true, childCount: Number(childCount), system: true,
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
export type Entries = { entries: Array<{ name: string }> }
export type Located = (
  | Entries
  | { missing: 'path', nearest: Array<string> }
  | { walk: Walk }
)

/** What the Program at `at` answers for the `rest` of the path. */
async function run(
  { source, scripts, script, at, rest }:
  { source: GraphTraversalSource, scripts: Scripts, script: string, at: Array<string>, rest: Array<string> },
): Promise<Located> {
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
 * Where `path`, in the system’s folder, leads: a listing, a published
 * tree to walk, or the nearest folder it has.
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
  const names = await source.V(id).outE('CONTAINS').values('path').toList() as Array<string>
  return { entries: names.map((name) => ({ name })).sort(byKey(({ name }) => name)) }
}
