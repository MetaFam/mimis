import { describe, expect, it } from 'vitest'
import * as dagCBOR from '@ipld/dag-cbor'
import { CID } from 'multiformats/cid'
import { identity } from 'multiformats/hashes/identity'
import { cidFor } from '#lib/updates.js'
import {
  decode, encode, MAX_MESSAGE, rendezvous, topic, type Message,
} from '#lib/gossip.js'

const author = '0x00000000000000000000000000000000000a11ce'
const device = '0198f3a2-1c2d-7e3f-8a4b-5c6d7e8f9a0b'
const someCID = () => cidFor(dagCBOR.encode({ r: Math.random() }))

const dropped = (bytes: Uint8Array) => {
  const result = decode(bytes)
  if(result.ok) throw new Error(`Expected a drop, got ${JSON.stringify(result)}.`)
  return result.reason
}

describe('gossip messages', () => {
  it('round-trips an update announcement', async () => {
    const message: Message = {
      kind: 'update', update: await someCID(), author, device, sequence: 3,
    }
    const bytes = encode(message)
    expect(bytes.length).toBeLessThanOrEqual(MAX_MESSAGE)
    const result = decode(bytes)
    expect(result.ok).toBe(true)
    if(!result.ok) return
    expect(result.message).toEqual(message)
  })

  it('carries the author as 20 bytes on the wire', async () => {
    const raw = dagCBOR.decode<Record<string, unknown>>(encode({
      kind: 'update', update: await someCID(), author, device, sequence: 1,
    }))
    expect(raw.author).toBeInstanceOf(Uint8Array)
    expect((raw.author as Uint8Array).length).toBe(20)
    expect(Object.keys(raw).sort()).toEqual(
      ['author', 'device', 'kind', 'mimis', 'sequence', 'update'],
    )
  })

  it('round-trips a catch-up request & an index reply', async () => {
    const index = await someCID()
    for(const message of [{ kind: 'catch-up' }, { kind: 'index', index }] as Array<Message>) {
      const result = decode(encode(message))
      expect(result).toEqual({ ok: true, message })
    }
  })

  it('drops a message over 1 KiB before decoding it', () => {
    expect(dropped(new Uint8Array(MAX_MESSAGE + 1))).toMatch(/over 1024 bytes/)
  })

  it('drops bytes that aren’t DAG-CBOR', () => {
    expect(dropped(new TextEncoder().encode('¡hola, mundo!'))).toMatch(/DAG-CBOR/)
  })

  it.each([
    ['another version', { mimis: 2, kind: 'catch-up' }, /mimis/],
    ['an unknown kind', { mimis: 1, kind: 'gossip' }, /kind/],
    ['a map with an extra field', { mimis: 1, kind: 'catch-up', note: 'hi' }, /note/],
    ['a non-map', ['mimis', 1], /map/],
  ])('drops %s', (_, value, reason) => {
    expect(dropped(dagCBOR.encode(value))).toMatch(reason)
  })

  it.each([
    ['a non-CID update', (update: CID) => ({ update: update.toString() }), /update/],
    ['a 19-byte author', () => ({ author: new Uint8Array(19) }), /author/],
    ['a device that isn’t a uuid', () => ({ device: 'laptop' }), /device/],
    ['a sequence of 0', () => ({ sequence: 0 }), /sequence/],
    ['a fractional sequence', () => ({ sequence: 1.5 }), /sequence/],
    ['a missing sequence', () => ({ sequence: undefined }), /sequence/],
  ])('drops an update with %s', async (_, change, reason) => {
    const update = await someCID()
    const value = Object.fromEntries(Object.entries({
      mimis: 1, kind: 'update', update,
      author: new Uint8Array(20).fill(1), device, sequence: 1,
      ...change(update),
    }).filter(([, field]) => field !== undefined))
    expect(dropped(dagCBOR.encode(value))).toMatch(reason)
  })

  it('drops an index reply whose index isn’t a CID', () => {
    expect(dropped(dagCBOR.encode({ mimis: 1, kind: 'index', index: 'bafy' })))
    .toMatch(/index/)
  })

  it('names the topic & a rendezvous CID derived from it', () => {
    expect(topic).toBe('/mimis/1/updates')
    expect(rendezvous.equals(
      CID.createV1(0x55, identity.digest(new TextEncoder().encode(topic)))
    )).toBe(true)
  })
})
