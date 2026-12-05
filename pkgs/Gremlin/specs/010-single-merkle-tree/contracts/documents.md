# Contract: Published documents, revised

This revises 005's [contracts/documents.md](../../005-rename-spots/contracts/documents.md), which revised 004's and 003's. Common rules, MST nodes, `blobs`, `contains`, a Spot's `mounts`, and version chains are unchanged. Updates in the shape below are the only ones readers accept: there is no compatibility with earlier Updates (spec FR-013).

## `Update`

```ts
interface Update {
  author: string          // the publisher's address, 0x… lowercase
  device: string          // the publishing Device's uuid
  sequence: number        // 1 for a device's first Update
  spots: CID              // MST root: Spot uuid → Spot version; the Update's only index
  previous?: CID          // the device's prior Update; absent iff sequence is 1
  signature: Uint8Array   // 65 bytes: r ‖ s ‖ v, EIP-712 over the typed data below
  createdAt: string       // ISO 8601; unsigned, informational
  comment?: string        // unsigned, informational; absent if none was given
}
```

- There is no `contents` field. An Update with one, or with any field not listed here, is malformed.
- `author` is signed, and the address recovered from `signature` MUST equal it.

### Signed typed data

```ts
{
  domain: { name: 'Mïmis Graph', version: '2' },
  primaryType: 'Update',
  types: { Update: [
    { name: 'author', type: 'address' },
    { name: 'device', type: 'string' },
    { name: 'sequence', type: 'uint64' },
    { name: 'spots', type: 'string' },
    { name: 'previous', type: 'string' },
  ] },
  message: {
    author, device, sequence: BigInt(sequence),
    spots: spots.toString(),
    previous: previous?.toString() ?? '',
  },
}
```

- **Author**: `recoverTypedDataAddress({ ...typedData, signature })`, lowercased, MUST equal `author`.
- **Malformed**, in addition to 003's cases:
  - a field other than those in `Update`, reported as `<field> isn’t a field of an Update`;
  - a recovered address other than `author`, reported as `the signature isn’t author’s`. Altering any signed field, `author` included, gives this.

## `spots` index membership

Unchanged from 003 in rule, wider in effect: an entry for the newest version in the Update of each Spot that was published before, plus the root in the user's first Update. A Spot versioned only because a Content it holds changed is such a Spot. New Spots and all Contents have no entry.

## `Spot` version: `contents`

```ts
contents?: Array<
  | { uuid: string, type: string, after?: string, target: CID }  // target: the Content's version when the entry was written
  | { tombstone: string }                                        // a Content uuid
>
```

- `target` links the Content's newest version in the same Update if the Update versions it, otherwise the Content's latest published version.
- When an Update versions a Content, every Spot holding it gets a version listing its entry for that Content with the new `target`. The entry's other fields are as before, so a reader sees no edit to `type` or `after`.
- A ranking change that republishes an entry links the Content's current version and versions no Content.

### Example

`/icon/hat/top` holds Content `C₁`. Update 2 replaces its data:

```text
spots MST: <top uuid> → bafy…T2
bafy…T2 { uuid: <top>, previous: bafy…T1, contents: [{ uuid: <C₁>, type: "image/svg+xml", target: bafy…C2 }] }
bafy…C2 { uuid: <C₁>, previous: bafy…C1, blobs: [{ uuid: <B₂>, cid: bafy…svg, size: 1301, type: "image/svg+xml", previous: <B₁> }] }
```

`/`, `icon/`, and `hat/` get no new version.

## `Content` version: a proxy's `mounts`

```ts
mounts?: Array<
  | { target: string, spot: string, creator?: string }  // spot: the uuid of the Spot holding target when written
  | { tombstone: string }                               // a target Content uuid
>
```

- `spot` is a hint for finding `target` without walking the creator's tree. When several Spots hold the target, it's the lowest uuid. It isn't republished when the target moves. Writers always include it; a reader treats a missing `spot` as a stale one.
- A proxy has one current mount. A reader throws on a proxy with more than one, reported as `Content <uuid> mounts <n> targets.`

## Reading

003's steps, revised:

1. **Find the root**: unchanged. Every Update along `previous` has the head's `author` and `device`; a reader throws otherwise, reported as `Update <cid> is by <author>, not <author>.` or `Update <cid> is from Device <uuid>, not <uuid>.`
2. **Latest version of a Spot**: look its uuid up in each Update's `spots` index, newest first, and take the first hit. With no hit, the version a link points at is the latest.
3. **Current state**: unchanged: fold versions from the first to the latest.
4. **Children**: unchanged.
5. **Contents**: a Spot's Contents are its current `contents` entries. Each one's latest version is its `target`, and following `previous` from there gives the Content's history. A `target` whose `uuid` differs from the entry's is malformed.
6. **Rank**, **current version**, **mounted links**, and **history**: as in 004 and 005.
7. **Proxies**: given `creator`'s latest Update (or the publisher's own tree when there's no `creator`), a proxy shows its target's current version:
   1. Read the creator's Update chain, which must be by `creator` (a reader throws otherwise, as in step 1), then look up `spot` in each `spots` index, newest first, loading only the nodes on the path to that key.
   2. Fold that Spot and take its current `contents` entry for `target`, then fold the Content from that entry's `target`.
   3. If the Spot doesn't hold `target`, or no index has the Spot, search the creator's whole tree for it. A Spot that has never been versioned since its first publish has no index entry (003's membership rule), so a proxy of a never-changed file is found by search.
   4. A target that is itself a proxy is followed in turn. A cycle, an unknown creator head, or a target found nowhere leaves the proxy unresolved.
