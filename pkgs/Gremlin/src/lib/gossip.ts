import * as dagCBOR from '@ipld/dag-cbor'
import * as v from 'valibot'
import { CID } from 'multiformats/cid'
import { identity } from 'multiformats/hashes/identity'
import { bytesToHex, hexToBytes } from 'viem'

export const topic = '/mimis/1/updates'
export const MAX_MESSAGE = 1024

/** Where peers meet in the DHT: the topic’s own bytes, as a raw CID. */
export const rendezvous = CID.createV1(0x55, identity.digest(new TextEncoder().encode(topic)))

export type Message =
  | { kind: 'update', update: CID, author: string, device: string, sequence: number }
  | { kind: 'catch-up' }
  | { kind: 'index', index: CID }

export type Decoded = { ok: true, message: Message } | { ok: false, reason: string }

const cid = (name: string) => v.custom<CID>((value) => CID.asCID(value) != null, `${name} isn’t a CID`)
const kind = <K extends string>(name: K) => v.literal(name, 'kind isn’t known')
const mimis = v.literal(1, 'mimis isn’t 1')
const strict = <T extends v.ObjectEntries>(entries: T) => (
  v.strictObject(entries, ({ path, expected }) => {
    const key = path?.[0]?.key as string | undefined
    return key == null ? 'isn’t a map' : expected === 'never' ? `${key} isn’t a field` : `${key} is missing`
  })
)
const positive = 'sequence isn’t a positive integer'

const MessageSchema = v.variant('kind', [
  strict({
    mimis,
    kind: kind('update'),
    update: cid('update'),
    author: v.pipe(v.instance(Uint8Array, 'author isn’t bytes'), v.length(20, 'author isn’t 20 bytes')),
    device: v.pipe(
      v.string('device isn’t a string'),
      v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 'device isn’t a lowercase uuid'),
    ),
    sequence: v.pipe(v.number(positive), v.safeInteger(positive), v.minValue(1, positive)),
  }),
  strict({ mimis, kind: kind('catch-up') }),
  strict({ mimis, kind: kind('index'), index: cid('index') }),
], 'kind isn’t known')

export const encode = (message: Message) => dagCBOR.encode(
  message.kind === 'update'
  ? { mimis: 1, ...message, author: hexToBytes(message.author as `0x${string}`) }
  : { mimis: 1, ...message }
)

// Gossip is expected to be dirty: every failure is a drop with a reason,
// never a throw.
export function decode(bytes: Uint8Array): Decoded {
  if(bytes.length > MAX_MESSAGE) {
    return { ok: false, reason: `it’s over ${MAX_MESSAGE} bytes` }
  }
  let value: unknown
  try {
    value = dagCBOR.decode(bytes)
  } catch {
    return { ok: false, reason: 'it isn’t DAG-CBOR' }
  }
  if(value == null || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, reason: 'it isn’t a map' }
  }
  if((value as { mimis?: unknown }).mimis !== 1) {
    return { ok: false, reason: 'mimis isn’t 1' }
  }
  const result = v.safeParse(MessageSchema, value)
  if(!result.success) return { ok: false, reason: result.issues[0].message }
  const { mimis: _, ...message } = result.output
  return {
    ok: true,
    message: (
      message.kind === 'update'
      ? { ...message, author: bytesToHex(message.author) }
      : message
    ) as Message,
  }
}
