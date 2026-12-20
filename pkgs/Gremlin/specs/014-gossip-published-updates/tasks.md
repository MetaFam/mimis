# Tasks: Gossip Published Updates Between Peers

**Input**: Design documents from `specs/014-gossip-published-updates/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/](contracts/), [quickstart.md](quickstart.md)

**Tests**: Mandatory (Constitution III). Each test task is written first and seen to fail before its implementation task.

**Paths**: Relative to `pkgs/Gremlin/`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no unfinished dependencies)
- **[Story]**: US1–US4 from spec.md

---

## Phase 1: Setup

**Purpose**: Services and build for a long-running peer

- [x] T001 Add a `kubo` service (`ipfs/kubo:v0.43` or later, init script sets `Pubsub.Enabled true`, swarm 4001 TCP/UDP published, RPC internal) to `docker-compose.yaml`, and its swarm ports to `docker-compose.production.yaml`
- [x] T002 [P] Add `vite.peer.config.ts` (SSR build of `src/peer/main.ts` to `build/peer/`, no SvelteKit plugin) and a `build:peer` script in `package.json`
- [x] T003 [P] Add `config/peer/Dockerfile` (Node 24, runs `build/peer/main.js`) and a `mimis-peer` service in `docker-compose.yaml` with env from [contracts/operations.md](contracts/operations.md)
- [x] T004 [P] Add a Caddy site in `config/caddy/Caddyfile` that proxies Kubo RPC behind basic auth for the site (checklist CHK017)
- [x] T004a Test, then make `getIPFS()` in `src/lib/server/ipfs.ts` send basic auth from private server env `KUBO_USERNAME` and `KUBO_PASSWORD` (`$env/dynamic/private`, never `PUBLIC_`). The browser-side Kubo settings are unrelated and stay as they are (analysis H1).
- [x] T005 Extend the server test setup so Vitest can reach a pubsub-enabled Kubo container (`KUBO_API` for tests), and record the recipe in `quickstart.md` Prerequisites

---

## Phase 2: Foundational (blocks every story)

- [x] T006 Add keys (`source`, `announcedAt`, `announcedTo`, `local`, `blockedAt`, `passportPassing`, `passportScore`, `passportCheckedAt`, `passportExpiresAt`, `peerId`, `seenAt`, `peers`, `index`), the `Peer` label, and composite indexes `updateByCid`, `updateBySource`, `deviceByLocal`, `peerById` (unique) to `config/janusgraph/schema.groovy`
- [x] T007 [P] Move `mergeUser` and `mergeDevice` from `src/lib/server/janusgraph.ts` to a new settings-free `src/lib/server/devices.ts`, and update their importers. Existing tests must stay green.
- [x] T008 [P] Make `kuboBlocks` in `src/lib/server/blocks.ts` take its RPC client as a parameter, update callers, and keep existing tests green
- [x] T009 [P] Write `src/lib/gossip.test.ts`: round-trip each message kind; reject over 1 KiB, `mimis` ≠ 1, unknown kind, extra fields, a non-CID `update`, an author that isn't 20 bytes, a negative or non-integer sequence, and non-CBOR; the rendezvous CID is the identity CID of `/mimis/1/updates` (FR-003, FR-014)
- [x] T010 Implement `src/lib/gossip.ts` (topic, rendezvous CID, `encode` and `decode` returning a drop reason) to pass T009
- [x] T011 [P] Add tests to `src/lib/server/received.test.ts`: `recordUpdate` sets `source` on a new Update, a re-recording keeps the first `source`, and the import graph of `received.ts` excludes `$app/*`
- [x] T012 Add a `source` parameter to `recordUpdate` in `src/lib/server/received.ts`, with `publish.ts` passing `publish` and `receiveUpdate.remote.ts` passing `record`, to pass T011
- [x] T013 Add `src/peer/main.ts` wiring: read env, build the gremlin and Kubo clients, check that pubsub is enabled (exit non-zero if not), subscribe to the topic with a handler stub, and shut down cleanly on SIGTERM. Confirm `pnpm build:peer` produces a runnable bundle.

**Checkpoint**: The schema is applied locally, the peer bundle starts and subscribes, and the codec is tested.

---

## Phase 3: User Story 1 — Others see my publish without being told (P1) 🎯 MVP

**Goal**: A publish on deployment A is announced and recorded on deployment B.

**Independent Test**: Two graphs and two Kubos. Publish on A, and within 30 s B has the Update under the author's `User` → `Device` → `Updates`, and its published link shows the file.

### Tests (write first)

- [x] T014 [P] [US1] `src/lib/server/announce.test.ts`:
  - With pubsub up, a subscriber receives a valid `update` after publish, and the Update gets `announcedAt` and `announcedTo`.
  - With Kubo unreachable, `commitPublish` returns within 1 s of its time with Kubo up, because the announcement isn't awaited (SC-005, analysis M3).
  - With Kubo pubsub down, publish still commits and returns, and `announcedAt` stays absent.
  - `Device.local` is set.

  (FR-002, FR-013, SC-005)
- [x] T015 [P] [US1] `src/peer/collect.test.ts`, basic path, against real JanusGraph (rolled back) and Kubo:
  - A valid announced Update is recorded with `source: 'gossip'` under its signed author and device, creating the User and Device.
  - After recording, `headOf` and the published reader on B rebuild the author's tree (analysis M4).
  - The same CID announced 5 times concurrently is fetched once and recorded once (SC-004, analysis H2).
  - Hints that disagree are ignored.
  - A known CID causes no fetch.
  - Sequence 4 after 5 leaves `headOf` at 5.
  - No working-tree listing changes.
  - Nothing is pinned.

  (FR-005, FR-006, FR-007, FR-010, FR-011, FR-018)

### Implementation

- [x] T016 [US1] Implement `src/lib/server/announce.ts`: best-effort `pubsub/pub` with a 5 s timeout, then `pubsub/peers` for the count, setting `announcedAt` and `announcedTo`
- [x] T017 [US1] Call `announce` from `src/lib/remotes/commitPublish.remote.ts` after the transaction commits, without delaying the response, and set `Device.local` in `src/lib/server/publish.ts`
- [x] T018 [US1] Implement the basic path in `src/peer/collect.ts`: decode, skip CIDs already in flight, look up by `updateByCid`, fetch with a 30 s timeout through `kuboBlocks(client)`, `recordUpdate({ source: 'gossip' })`, with dropped CIDs left unremembered
- [x] T019 [US1] Wire `collect` into the subscription handler in `src/peer/main.ts`, and log each drop with its reason (checklist CHK008)
- [x] T019a [US1] Test, then add `src/lib/mirror.ts` (pin the Update recursively on the local Kubo, then announce from it) and call it from `PublishDialog.svelte` after `commitPublish` when `settings.useKubo` is on (FR-002, clarified "Both")

**Checkpoint**: Quickstart scenario 1 passes. This is the MVP.

---

## Phase 4: User Story 3 — Forged and broken announcements change nothing (P2)

Ordered before US2 because US2's catch-up reuses these guards.

**Goal**: Junk, floods, blocked authors, and Sybil keys never reach the graph.

**Independent Test**: Quickstart scenarios 3 and 4. B records nothing from forged, altered, unserved, malformed, oversized, blocked, or non-passing sources, and keeps recording honest Updates.

### Tests (write first)

- [ ] T020 [P] [US3] `src/peer/limits.test.ts`, with a fake clock (FR-009, FR-017, SC-006):
  - The 11th `update` in a minute from one origin is dropped while another origin passes, and the window slides.
  - One `catch-up` a minute per origin.
  - The fetch queue never runs more than 8.
  - The Passport budget stops at 100 an hour and frees as the window slides.
- [ ] T021 [P] [US3] `src/peer/passport.test.ts`, against a local HTTP stub serving the documented v2 response (FR-017):
  - It sends `X-API-KEY` to `/v2/stamps/{scorer}/score/{address}`.
  - A passing result is cached on the User until `expiration_timestamp`.
  - A failing result, HTTP error, or malformed body counts as failing and isn't looked up again for 24 h.
- [ ] T022 [P] [US3] Extend `src/peer/collect.test.ts` (FR-008, FR-016, FR-017, SC-003, SC-006, SC-008):
  - While one origin floods 1,000 announcements a minute, an honest Update from another origin is still recorded within 30 s.
  - An author with a `User` but no recorded Updates is treated as new.
  - Forged, altered, unserved (fake timer), non-Update, malformed, and oversized announcements are dropped, and each is retried on re-announce.
  - A blocked author is dropped before fetch by hint and after verify by signature.
  - A new author with a failing Passport is dropped while a known author still records.
  - The deployment's own publishers are never looked up.
  - A flood of 1,000 fresh keys adds 0 Users and makes at most the budgeted lookups.
- [ ] T023 [P] [US3] `scripts/block-author.test.ts` or a graph test of its traversal: block creates a missing User with `blockedAt`, unblock removes it, a repeat prints `unchanged`, and no Update is deleted (FR-016)

### Implementation

- [ ] T024 [US3] Implement `src/peer/limits.ts` (sliding windows per origin, Passport budget, fetch queue) to pass T020
- [ ] T025 [US3] Implement `src/peer/passport.ts` (Stamps API lookup, cache on User) to pass T021
- [ ] T026 [US3] Add the guards to `src/peer/collect.ts` in the order from [data-model.md](data-model.md#validation-and-state): limits, size, decode, blocked hint, known CID, fetch, verify, blocked author, Passport for new authors, record. This should pass T022.
- [ ] T027 [P] [US3] Implement `scripts/block-author.ts` per [contracts/operations.md](contracts/operations.md) to pass T023
- [ ] T028 [P] [US3] Add the dev-only `scripts/gossip-flood.ts <n>` (n fresh keys publish valid Updates to a target Kubo) for quickstart scenario 4

**Checkpoint**: Quickstart scenarios 3 and 4 pass, and US1 still passes.

---

## Phase 5: User Story 2 — Peers that join later catch up (P2)

**Goal**: A peer that starts late, even with the author's deployment down, records what the network knows.

**Independent Test**: Quickstart scenario 2. B catches up from C alone within 60 s of connecting.

### Tests (write first)

- [ ] T029 [P] [US2] `src/peer/catchup.test.ts` (FR-015, SC-002):
  - The index holds every non-blocked device's latest and excludes blocked ones.
  - It rebuilds after recording (debounced 10 s) and is pinned in place of the old root, and `Peer.indexRoot` is updated.
  - A `catch-up` is answered with `index` at most once a minute per origin.
  - An `index` is ignored unless this peer sent `catch-up` in the last 2 minutes.
  - At most one reply per responder per catch-up is walked, and at most 10,000 entries.
  - A 50-entry index records all 50 within 60 s despite the per-origin limit.
  - A bad entry is dropped while the others record.
- [ ] T030 [P] [US2] `src/peer/presence.test.ts` (FR-004, R6, R11):
  - First sight of a topic peer sends `catch-up`, and so does a peer ID unseen for an hour.
  - Re-announce every 5 minutes covers only `local` Devices, latest only.
  - Fewer than 3 topic peers triggers `findprovs` on the rendezvous CID and `swarm/connect`.
  - The rendezvous CID is provided every 6 hours.

### Implementation

- [ ] T031 [US2] Implement `src/peer/catchup.ts` (index build with `lib/mst.ts`, pin update, request and answer, walk through the `collect` guards without the per-origin `update` limit) to pass T029
- [ ] T032 [US2] Implement the re-announce, peer-poll, and rendezvous loops in `src/peer/presence.ts` to pass T030
- [ ] T033 [US2] Wire `catchup` and `presence` into `src/peer/main.ts`, dispatching `catch-up` and `index` messages to `catchup`

**Checkpoint**: Quickstart scenario 2 passes, and US1 and US3 still pass.

---

## Phase 6: User Story 4 — See what the network has brought in (P3)

**Goal**: Signed-in users see peer status, their own announcements, and recent collections.

**Independent Test**: With B collecting from A, `/network/` on B shows online, at least one peer, and A's Update linking to its published view.

### Tests (write first)

- [ ] T034 [P] [US4] `src/lib/server/network.test.ts` (FR-012, FR-013):
  - The heartbeat upsert leaves exactly one `Peer` per `peerId`.
  - The status is online under 60 s and offline otherwise.
  - `mine` lists the user's own Updates with their announcement state.
  - `collected` lists the newest 20 `gossip` Updates with author, device, sequence, and arrival time.
- [ ] T035 [P] [US4] `src/routes/network/page.svelte.test.ts`: shows the status line, "Your Updates" with announced or not announced, "Collected" rows linking to `/?author=…&device=…`, and the offline message (US4-1 to US4-3)

### Implementation

- [ ] T036 [US4] Implement the heartbeat upsert of `Peer` (`peerId`, `seenAt`, `peers`) every 15 s in its own `src/peer/heartbeat.ts`, wired from `src/peer/main.ts`, so US4 doesn't wait on US2's `presence.ts` (analysis H3)
- [ ] T037 [US4] Implement the traversals in `src/lib/server/network.ts` and `src/lib/remotes/network.remote.ts` to pass T034
- [ ] T038 [US4] Implement `src/routes/network/+page.svelte`, with a link to it from the file browser's menu, to pass T035

**Checkpoint**: All stories work independently.

---

## Phase 7: Polish & Cross-Cutting

- [ ] T039 [P] Privacy test in `src/lib/gossip.test.ts`: every message the site and peer can build holds only the fields in [contracts/messages.md](contracts/messages.md) (FR-014)
- [ ] T040 [P] Resolve the open spec checklist items in `checklists/gossip.md`, and renumber FRs and SCs in `spec.md` into order (CHK021)
- [ ] T041 [P] Add a Gossip section to `README.md`: Kubo 0.43 or later with `Pubsub.Enabled`, Passport env, `block-author.ts`, and the rollout order (schema first)
- [ ] T042 Run `pnpm run check`, `pnpm test`, and the server suite against JanusGraph and Kubo
- [ ] T043 Walk through `quickstart.md` scenarios 1 to 5 by hand and note the results

---

## Dependencies & Execution Order

- **Setup (T001–T005)** before Foundational. T002–T004 can run in parallel.
- **Foundational (T006–T013)** blocks every story. T007, T008, T009, and T011 can run in parallel. T010 follows T009, T012 follows T011, and T013 follows T002, T007, T008, and T010.
- **US1 (T014–T019)** is the MVP.
- **US3 (T020–T028)** depends on US1's `collect.ts`.
- **US2 (T029–T033)** depends on US3's guards, which catch-up entries go through.
- **US4 (T034–T038)** depends only on Foundational and US1's `announce`, and keeps its heartbeat in its own file. It can run alongside US3 and US2.
- **Polish (T039–T043)** comes last.

## Parallel Examples

- Foundational: T007 (`devices.ts`), T008 (`blocks.ts`), T009 (`gossip.test.ts`), and T011 (`received.test.ts`) together.
- US1: T014 and T015 together, then T016 and T018 together.
- US3: T020, T021, T022, and T023 together, then T024, T025, and T027 together, with T026 after T024 and T025.
- US2 and US4: T029, T030, T034, and T035 together once US3 lands.

## Implementation Strategy

1. **MVP**: Setup, Foundational, and US1. Deploy this to a test deployment pair only, because the graph is open to anyone until US3 lands.
2. **Before any public deployment**: US3, so the blocklist, rate limits, and Passport check are in place.
3. **Then** US2 (catch-up) and US4 (status), in either order.
4. **Rollout**: apply the schema to production before deploying the code (plan §Rollout).
