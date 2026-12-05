# Data Model: Reach Content Through Its Spot, in a Single Merkle Tree

The local graph is unchanged: User −WRITES→ Spot −AS{after}→ Content{type} −IS→ Blob{cid}. What changes is the published documents ([contracts/documents.md](contracts/documents.md)) and the in-memory shapes that build and read them.

## Published documents

| Document | Change |
| --- | --- |
| `Update` | Gains `author` (lowercase `0x…`). Loses `contents`, so `spots` is its only index. Signed with domain version `'2'` over `author`, `device`, `sequence`, `spots`, `previous` (R4). |
| `Spot` version | Each `contents` entry gains `target: CID`, the Content's version (R1). |
| `Content` version | A proxy's `mounts` entries gain `spot`, the uuid of the target's holding Spot (R6). Reached only through a Spot's `contents` entry. |
| MST node | Unchanged. |

### Validation

- An Update with a field outside `author`, `device`, `sequence`, `spots`, `previous`, `signature`, `createdAt`, `comment` is malformed (spec FR-012, R4).
- An Update whose signature recovers an address other than `author` is malformed (spec FR-012, R4).
- A `contents` entry without `target`, or whose `target`'s `uuid` differs from the entry's, is malformed (R5).

## Server shapes

| Shape (file) | Change |
| --- | --- |
| `Holding` (`updates.ts`) | `{ uuid, type, after?, target: CID }` |
| `Signed`, `Update` (`updates.ts`) | `author: string` added; no `contents` |
| `Proxying` (`updates.ts`) | `{ target, spot?, creator? }`: written with `spot` always; optional so readers can treat its absence as a stale hint |
| `Fields` MOUNT on a Content (`changes.ts`) | Gains `spot`: the target's `in('AS')` Spot uuid, lowest if several. Left out of `fingerprint()`. Always present: `creatorOf()` already throws a 500 for a target no Spot holds. |
| `Entry` (`changes.ts`) | `toCid` is set for `AS` entries too: the Content's recorded `cid`, if it has one |
| `Plan` (`publish.ts`) | No `contents`. Signs `author: address`. |
| `Tree` (`rebuild.ts`), `Snapshot` (`testing.ts`) | A Content's `mounts` gain `spot`. A proxy gains `shows?`: its target's current `blobs`, absent when unresolved. |
| `rebuild()` (`rebuild.ts`) | Takes `heads?: Map<string, CID>`, each creator's latest Update (R6). Throws if an Update chain mixes authors or Devices, or a creator's head isn't by that creator. |
| `Selected` (`selection.ts`) | Unchanged. A holder Spot's `entries` may now include a non-pending `AS` entry, republished for its Content's new version (R2). |

## Selection rule (R2)

```text
for each Content C taken into the Update:
  for each Spot S with an AS edge e to C:
    take S with entry e   (reason 'connect' unless S is already selected)
```

Consequences:

| Pending change | Content versions | Spot versions | Index entries |
| --- | --- | --- | --- |
| A published file's data is replaced | 1 | 1 (its Spot, one `contents` entry) | 1 |
| A new file is dropped into a published folder | 1 | 2 (new file Spot; folder's `contains`) | 1 (the folder) |
| A published file's Contents are re-ranked | 0 | 1 | 1 |
| A Content is removed from its Spot | 0 | 1 (tombstone) | 1 |
| A user's first publish | all | all | 1 (the root) |

## Version reachability (spec FR-006)

```text
Update ─spots→ MST ─v→ Spot version ─contains[].target→ Spot version …
                             └─contents[].target→ Content version ─blobs[].cid→ data
                                                     └─previous→ earlier Content versions
```

Every block an Update publishes is reachable from it, so one recursive pin covers it (R7).

## Proxy resolution (R6)

```text
resolve(target, spot, creator, seen):
  if target ∈ seen → unresolved
  updates ← creator ? chain(heads[creator]) : own chain          (cached per creator)
  version ← first non-null get(update.spots, spot), newest first (path nodes only)
  entry   ← fold(version).contents[target]
  if !entry → entry ← search(rebuild(creator's tree, no proxies), target)
  if !entry → unresolved
  content ← fold(entry.target)
  if |content.mounts| > 1 → throw
  return content.mounts ? resolve(content.mounts[0]…, seen ∪ {target}) : content.blobs
```

| Outcome | `shows` |
| --- | --- |
| Target found through `spot` | the target's current `blobs` |
| `spot` is stale, and the target is found by search | the target's current `blobs` |
| The target is a proxy | its own target's `blobs`, followed in turn |
| Cycle, creator not in `heads`, or target found nowhere | absent |
