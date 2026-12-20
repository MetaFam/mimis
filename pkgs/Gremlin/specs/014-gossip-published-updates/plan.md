# Implementation Plan: Gossip Published Updates Between Peers

**Branch**: `014-gossip-published-updates` (work on `claude/project-thread-v312qd`) | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/014-gossip-published-updates/spec.md`

## Summary

Each deployment's Kubo node joins the gossipsub topic `/mimis/1/updates`. When a publish commits, the site announces the new Update's CID through its Kubo, and, when the publisher uses a local Kubo, the browser pins the Update there and announces it from there too. A new always-on `mimis-peer` process subscribes to the topic. It verifies each announced Update with the existing `recordUpdate`, then records it under `Users → User → Device → Updates`, tagged `source: 'gossip'`. It re-announces this deployment's own devices every 5 minutes. When it joins, it sends a catch-up request, and other peers answer with a CID of an MST index of every device's latest Update. Per-origin rate limits, a fetch queue, an operator blocklist on `User.blockedAt`, and a Human Passport check on authors new to the graph keep strangers and Sybils from flooding it. A heartbeat `Peer` vertex feeds a new `/network/` status view. Nothing collected is pinned. See [research.md](research.md).

## Technical Context

**Language/Version**: TypeScript 6, Node 24, Svelte 5 runes, SvelteKit 3

**Primary Dependencies**: no new runtime dependencies. `kubo-rpc-client` (pubsub, routing, swarm, pin), `@ipld/dag-cbor`, `multiformats`, `viem`, `gremlin`, and the existing `lib/mst.ts`. Kubo 0.43 or later runs as a service.

**Storage**: JanusGraph (new properties, the `Peer` label, and 4 composite indexes; see [data-model.md](data-model.md)). IPFS holds the catch-up index MST and nothing collected.

**Testing**: Vitest `server` project against real JanusGraph (rolled-back transactions) and a real Kubo container with pubsub enabled. There are pure unit tests for message codec and limits, and a client test for the `/network/` view.

**Target Platform**: The site on Vercel, unchanged. `mimis-peer` and `kubo` are new Docker Compose services beside `janusgraph` on the deployment's server.

**Project Type**: Web app plus one long-running service in the same package.

**Performance Goals**: Records within 30 s of a publish (SC-001). Catch-up within 60 s of connecting (SC-002). Publish latency unchanged (SC-005).

**Constraints**: Messages at most 1 KiB. 10 `update` and 1 `catch-up` per origin per minute. 8 concurrent fetches, 30 s timeout each. New authors need a passing Human Passport score (threshold set by the deployment's scorer, 20 by default), with a lookup budget of 100 an hour (Stamps API tier 1 allows 125 per 15 minutes) and a 24-hour recheck for failures. At most 10,000 entries are walked per catch-up reply. Re-announce every 5 minutes. The peer must not import `$app/*`.

**Scale/Scope**: Tens of deployments and up to about 10,000 devices per index. The MST pages itself.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-checked after Phase 1 design.*

| Principle | Status | How |
|---|---|---|
| I. Public Collaboration (1.1.0) | Pass | Only public CIDs travel (FR-014). Every recording is attributed by the Update's own signature (FR-006). No central server for the channel: DHT rendezvous and peering (R11). Blocking never deletes (FR-016). Human Passport is the operator-chosen attester that 1.1.0 allows: it gates only authors with no recorded Updates, and its outage or a spent budget only defers them (FR-017). Publishing, reading, verifying, and known authors never touch it. |
| II. Succinct Code | Pass | Reuses Kubo's gossipsub, `recordUpdate`, `validateUpdate`, `mst.ts`, and `headOf`, with no new libp2p stack (R1). Two small refactors (`devices.ts`, `kuboBlocks(client)`) exist only so the peer can import existing code. Malformed input is dropped with a reason at the network edge, because gossip input is expected to be dirty, the same stance granite takes. Internal invariants still throw. |
| III. Thorough Tests | Pass | Each FR has tests written first (see Testing). Graph tests run against real JanusGraph in rolled-back transactions. Codec and Update tests use real DAG-CBOR and real EIP-712 signatures. Pubsub tests use a real Kubo. |
| IV. Minimal Comments | Pass | Comments only for why, such as why catch-up entries skip the per-origin limit (R5) and why failed CIDs aren't remembered. |

**Post-design re-check**: Pass. The one spec tension (FR-009 against SC-002 for catch-up) was resolved by amending FR-015 rather than by adding complexity.

## Project Structure

### Documentation (this feature)

```text
specs/014-gossip-published-updates/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── messages.md
│   └── operations.md
├── checklists/requirements.md
└── tasks.md              # /speckit-tasks
```

### Source Code (`pkgs/Gremlin`)

```text
src/lib/
├── gossip.ts                 # topic, rendezvous CID, encode/decode/validate messages (shared)
├── mirror.ts                 # browser: pin the Update on the local Kubo, then announce from it
├── mirror.test.ts
├── gossip.test.ts
├── server/
│   ├── devices.ts            # mergeUser, mergeDevice moved out of janusgraph.ts (no settings)
│   ├── blocks.ts             # kuboBlocks(client) takes its RPC client
│   ├── received.ts           # recordUpdate gains `source`, sets it on new Updates
│   ├── publish.ts            # sets Device.local; announce() after commit
│   ├── announce.ts           # best-effort pubsub/pub + announcedAt/announcedTo
│   ├── announce.test.ts
│   └── network.ts            # status query traversals
│       network.test.ts
├── remotes/network.remote.ts
src/peer/
├── main.ts                   # wiring: env, clients, loops, shutdown
├── collect.ts                # announcement path: limits → dedupe → block → fetch → verify → passport → record
├── collect.test.ts
├── limits.ts                 # sliding windows per origin, Passport lookup budget, fetch queue
├── heartbeat.ts              # Peer vertex upsert every 15 s
├── passport.ts               # Stamps API v2 score lookup, cached on User until expiry / 24 h
├── passport.test.ts
├── limits.test.ts
├── catchup.ts                # index build/pin, catch-up request/answer, index walk
├── catchup.test.ts
├── presence.ts               # topic-peer poll, heartbeat Peer vertex, rendezvous provide/find, re-announce
└── presence.test.ts
src/routes/network/+page.svelte
src/routes/network/page.svelte.test.ts
config/janusgraph/schema.groovy   # new keys, Peer label, indexes
config/peer/Dockerfile
config/peer/compose.b.yaml        # second local deployment for quickstart
docker-compose.yaml               # + kubo, mimis-peer services
docker-compose.production.yaml    # + kubo swarm ports
vite.peer.config.ts               # SSR build of src/peer/main.ts → build/peer
scripts/block-author.ts
scripts/gossip-flood.ts           # dev-only: N fresh keys publish valid Updates (quickstart 4)
package.json                      # + "build:peer"
```

**Structure Decision**: One package. The peer lives in `src/peer/` so it shares `src/lib` code and the Vitest setup. It is built separately by `vite.peer.config.ts` and deployed as its own container.

## Testing

Tests are written first and seen to fail (Principle III).

- **Codec** (`gossip.test.ts`): round-trips each kind. Rejects over 1 KiB, wrong `mimis`, unknown kind, extra fields, non-CID `update`, bad address length, negative sequence, and non-CBOR. (FR-003)
- **Limits** (`limits.test.ts`): the 11th `update` in a minute from one origin is dropped while another origin passes. The window slides. 1 `catch-up` a minute. The fetch queue never exceeds 8. The Passport lookup budget stops at 100 an hour and frees as the window slides (fake clock). (FR-009, FR-017, SC-006)
- **Passport** (`passport.test.ts`, against a local HTTP stub serving the documented v2 response, since the real API needs a key and network): it sends `X-API-KEY` to `/v2/stamps/{scorer}/score/{address}`. A passing result is cached on the User until `expiration_timestamp`. A failing result or HTTP error isn't looked up again for 24 hours. A malformed response is treated as failing. (FR-017)
- **Collect** (`collect.test.ts`, real JanusGraph and Kubo):
  - A valid Update is recorded with `source: 'gossip'` under its signed author and device, with User and Device created. (FR-005)
  - Hints that disagree are ignored. (FR-006)
  - A known CID causes no fetch. (FR-007)
  - Forged, altered, unserved (30 s, fake timer), and non-Update CIDs are dropped and retried on re-announce. (FR-008, SC-003)
  - Sequence 4 after 5 leaves `headOf` at 5. (FR-011)
  - A blocked author is dropped before fetch by hint and after verify by signature. (FR-016)
  - A new author without a passing Passport is dropped, a known author still records, and the deployment's own publishers are never looked up. (FR-017, SC-008)
  - Nothing is pinned. (FR-018)
  - No working-tree listing changes. (FR-010)
- **Announce** (`announce.test.ts`): a publish with Kubo pubsub down still commits and returns. With pubsub up, it sets `announcedAt` and `announcedTo` and the subscriber receives a valid `update`. `Device.local` is set. (FR-002, FR-013, SC-005)
- **Catch-up** (`catchup.test.ts`):
  - The index includes every non-blocked device's latest and excludes blocked ones.
  - It rebuilds after recording (debounced) and pins in place of the old root.
  - A `catch-up` is answered once a minute per origin.
  - Walking an index of 50 entries records all 50 within 60 s, despite the per-origin limit.
  - A bad entry is dropped and the others still record.

  (FR-015, US2, SC-002)
- **Presence** (`presence.test.ts`):
  - First sight of a peer sends `catch-up`, and so does a new peer ID.
  - Re-announce covers only `local` Devices, latest only.
  - The heartbeat upserts one `Peer`.
  - Fewer than 3 peers triggers findprovs and connect.

  (FR-004, FR-012, R11)
- **Status** (`network.test.ts`, `page.svelte.test.ts`): online and offline by `seenAt` age, own Updates with announcement state, the newest 20 collected Updates with links, and the offline message. (FR-012, FR-013, US4)
- **Privacy** (FR-014): a test encodes every message the site and peer can send and asserts it contains only the fields in [contracts/messages.md](contracts/messages.md).

## Rollout

1. Merge the schema changes and run `scripts/janus-schema.sh` on production before deploying the code, the same order as PR #42.
2. Deploy Kubo 0.43 or later with `Pubsub.Enabled`, and open swarm port 4001.
3. Deploy the site. Announcing begins, and is harmless with no subscribers.
4. Start `mimis-peer`.

## Complexity Tracking

No violations to justify.
