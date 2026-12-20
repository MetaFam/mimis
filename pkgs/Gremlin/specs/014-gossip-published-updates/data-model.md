# Data Model: Gossip Published Updates Between Peers

**Feature**: [spec.md](spec.md) · **Research**: [research.md](research.md)

Every addition to the graph is declared in `config/janusgraph/schema.groovy` and applied with `scripts/janus-schema.sh` before the code deploys.

## Graph additions

### `Update` (existing vertex), new properties

| Property | Type | Set by | Meaning |
|---|---|---|---|
| `source` | String | `recordUpdate` | `publish` for this deployment's publish, `record` for "Record Update", `gossip` for a collected Update. The first recording wins, since an Update is never recorded twice (FR-007). |
| `announcedAt` | String (ISO 8601) | site, after publish | When this deployment's announcement went out. Absent if it failed; re-announcing doesn't set it. |
| `announcedTo` | Integer | site, after publish | Topic peer count at that moment (US4-2). |

The existing `createdAt` is the arrival time shown for collected Updates.

### `Device` (existing vertex), new property

| Property | Type | Meaning |
|---|---|---|
| `local` | Boolean | `true` once any Update from this Device was published through this deployment. Selects what is re-announced (FR-004). |

### `User` (existing vertex), new property

| Property | Type | Meaning |
|---|---|---|
| `blockedAt` | String (ISO 8601) | Present while the operator blocks this address (FR-016). Removing it unblocks. |
| `passportPassing` | Boolean | Result of the last Human Passport lookup (FR-017). |
| `passportScore` | String | The score as the API returned it, kept as text so decimals aren't rounded. |
| `passportCheckedAt` | String (ISO 8601) | When it was looked up. A failing result isn't looked up again for 24 h. |
| `passportExpiresAt` | String (ISO 8601) | `expiration_timestamp` of a passing result, after which a new author is looked up again. |

### `Peer` (new vertex, one per deployment)

| Property | Type | Meaning |
|---|---|---|
| `peerId` | String | Kubo's peer ID. |
| `seenAt` | String (ISO 8601) | The peer's last heartbeat, every 15 s. Online means under 60 s old. |
| `peers` | Integer | Topic peers at that heartbeat. |
| `indexRoot` | String | CID of the current catch-up index root. |

### New property keys and indexes

- Keys: `source` String, `announcedAt` String, `announcedTo` Integer, `local` Boolean, `blockedAt` String, `passportPassing` Boolean, `passportScore` String, `passportCheckedAt` String, `passportExpiresAt` String, `peerId` String, `seenAt` String, `peers` Integer, `indexRoot` String.
- Label: `Peer`.
- Composite indexes: `updateByCid` (Update: `cid`), `updateBySource` (Update: `source`), `deviceByLocal` (Device: `local`), `peerById` (Peer: `peerId`, unique).

## Validation and state

- An Update is recorded under the author and device that its signature verifies (010 FR-002, FR-012), never under the hints (FR-006).
- **Announcement lifecycle** (in memory on the peer):
  1. Received.
  2. Dropped if it's over the rate limit or over 1 KiB.
  3. Decoded, or dropped as malformed.
  4. Skipped if the hinted author is blocked, or if `updateByCid` finds the CID.
  5. Queued for fetch, then fetched within 30 s or dropped.
  6. Verified, or dropped.
  7. Dropped if the verified author is blocked, or if the author is new and their Passport doesn't pass, can't be looked up yet, or the lookup budget is spent.
  8. Recorded with `source: 'gossip'`.

  Nothing about a dropped announcement is kept, so a later announcement retries it (FR-008). That is also why skipping on a hinted blocked author is safe: a spoofed hint drops only the spoofer's own message, and the honest announcement still gets through. The only per-author state kept is the Passport result, which belongs to the author and not to any message.
- A device's latest Update is the highest `sequence` recorded (existing `headOf`), so late arrivals of older sequences change nothing (FR-011).
- Blocking only stops new recordings. Existing `Update` vertices for that author stay (FR-016, Principle I).

## Catch-up index (IPFS, not graph)

- An atproto MST v3 (`lib/mst.ts`) mapping `<lowercase address>@<device uuid>` to the latest Update CID, for every Device in the graph whose `User` lacks `blockedAt`.
- Rebuilt at most every 10 s after a recording, pinned with `pin update` from the previous root, root CID stored on `Peer.indexRoot`.
- Readers treat every value as an untrusted announcement (FR-015).
