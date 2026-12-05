---

description: "Task list for Reach Content Through Its Spot, in a Single Merkle Tree"
---

# Tasks: Reach Content Through Its Spot, in a Single Merkle Tree

**Input**: Design documents from `specs/010-single-merkle-tree/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/documents.md](contracts/documents.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III): every story includes test tasks written first and seen to fail.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US4)
- Server tests run with `pnpm test:unit --run --project server <file>` against a real JanusGraph in a rolled-back transaction, with `memoryBlocks()` from `src/lib/server/testing.ts`.

---

## Phase 1: Setup

**Purpose**: A known baseline before the format changes

- [X] T001 Reset the local JanusGraph (the user resets it; spec FR-013), then run `pnpm test:unit --run --project server` and `pnpm run check`, and note any failures that predate this feature so they aren't attributed to it

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The published format every story builds and reads ([contracts/documents.md](contracts/documents.md), research R1, R4, R6)

**⚠️ CRITICAL**: After T004, `publish.ts`, `rebuild.ts`, `received.ts` and their tests stop type-checking until US1, US2 and US4 update them. That's expected.

### Tests for the format ⚠️

- [X] T002 [P] Write failing tests in `src/lib/updates.test.ts`:
  - `encodeSpot`: a `contents` entry `{ uuid, type, after?, target }` encodes `target` as a CID link (the decoded value satisfies `CID.asCID`). The "leaves out an absent `previous` & `after`" test's entry keys become `['target', 'type', 'uuid']`.
  - `encodeSpot` chains (D1, Constitution III): 10,000 `contents` entries, each with a `target`, split into two blocks in key order. The second names the first as `previous`, and every entry keeps its `target` link.
  - `encodeContent`: a proxy's mount `{ target, spot, creator }` encodes `spot`. A Content with enough blobs to exceed `MAX_BLOCK` splits into a chain whose last block is returned last.
  - `signing`:
    - "builds the typed data in contracts/documents.md" expects domain `{ name: 'Mïmis Graph', version: '2' }`; types `author` (`address`), `device`, `sequence`, `spots` and `previous` in that order; and a message with `author` and no `contents`.
    - The altered-field table drops `contents` and adds `author`.
  - `encodeUpdate & validateUpdate`:
    - The key list is `['author', 'createdAt', 'device', 'sequence', 'signature', 'spots']`. Every `Signed` fixture gains `author: account.address.toLowerCase()` and loses `contents`, and the "a CID as a string" row is removed.
    - Add rejections, checked by `MalformedUpdate.reason`:
      - `contents: <cid>` gives `contents isn’t a field of an Update`
      - `extra: 1` gives `extra isn’t a field of an Update`
      - a missing `author` gives `author is missing`
      - `author` set to another account's address, signature unchanged, gives `the signature isn’t author’s`
      - `sequence` or `spots` changed after signing gives `the signature isn’t author’s`
- [X] T003 [P] Write failing tests in `src/lib/server/changes.test.ts`:
  - After `markPublished`, `entriesOf()` gives a Spot's `AS` entry a `toCid` equal to its Content vertex's `cid`. A never-published Content's `AS` entry has no `toCid`.
  - A proxy made with `proxy()` from `edits.ts` has a `MOUNT` entry whose fields include `spot`, the target's holding Spot uuid. With two holders, it's the lower uuid.
  - `fingerprint()` of a proxy `MOUNT` is the same with and without `spot`.

### Implementation for the format

- [X] T004 In `src/lib/updates.ts`:
  - `Holding` becomes `{ uuid: string, type: string, after?: string, target: CID }`, and `Proxying` becomes `{ target: string, spot: string, creator?: string }`.
  - `Signed` gains `author: string` and loses `contents`, and so does `Update`. In `types.Update`, put `{ name: 'author', type: 'address' }` first and remove `contents`. `typedDataFor()` passes `author` (as `` `0x${string}` ``) and no `contents`. Set the domain `version` to `'2'`.
  - `UpdateSchema` becomes `v.strictObject(…, 'isn’t a map')`, with `author` matching `/^0x[0-9a-f]{40}$/` (reason `isn’t a lowercase address`). In `validateUpdate()`:
    - Word an issue with `issue.expected === 'never'` as `` `${path} isn’t a field of an Update` ``. valibot 1.2 reports unknown keys with the object's own message (R4).
    - After recovering, throw `new MalformedUpdate('the signature isn’t author’s')` when `authorOf(update) !== update.author`.
  - Add one comment on the strict schema saying it rejects the old two-index shape.
  - Make T002 pass.
- [X] T005 [P] In `src/lib/server/changes.ts`:
  - In `entryOf` (around line 306), set `toCid` for `AS` entries as well as `CONTAINS`, and update the `Entry.toCid` doc to "For a link or a holding, its target's latest version, if it has one".
  - Add a `toHolder` column to `edgeRows`: `__.inV().in_('AS').values('uuid').order().limit(1).fold()`.
  - For a `MOUNT` read with `ofSpot` false, a proxy, add `spot: required(first(row, 'toHolder'), …)` to its fields. The `MOUNT` variant of `Fields` gains `spot?: string`. Leave `fingerprint()` unchanged, so `spot` stays out of it.
  - Make T003 pass.

**Checkpoint**: The format compiles in `updates.ts`, and `changes.ts` knows each holding's Content version and each proxy's holding Spot.

---

## Phase 3: User Story 1 - Publish a file change through its Spot (Priority: P1) 🎯 MVP

**Goal**: Publishing writes one index, signed with its author, and every Content version is linked by a Spot version's `contents[].target` (spec FR-001–FR-007, FR-010).

**Independent Test**: Publish a tree, replace one file's data, publish again. The second Update's `spots` index has exactly one entry (the file's Spot), whose version's `contents` entry targets the new Content version, and every stored block is reachable from the Update.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T006 [P] [US1] Write failing tests in `src/lib/server/selection.test.ts`:
  - Update "selects a staged Spot’s pending entries & its Contents’ representations (rule 1)": `top.entries` now holds the `CONTAINS` to `fedora` and the non-pending `AS` entry to `icon/hat/top.svg` (`expect.arrayContaining`, length 2).
  - New: "brings a changed Content’s holding entry, unchanged (R2)". `publishAll()`, then `putRepresentation` on `icon/hat/top`, stage it, and the selected Spot's entries are exactly `[AS → top.svg]`, with `pending: false`.
  - New: "brings every holder of a changed Content (FR-004, FR-010)". After `publishAll()`, add a second `AS` edge to `icon/hat/top.svg` from published `icon` (`source.V(at('icon')).addE('AS').to(__.V(content))` as `backfill.test.ts` does, then `markPublished` again). Replace top's data and stage only `icon/hat/top`. `reasons(spots)` gives `{ top: 'staged', icon: 'connect' }`, and each holds its `AS` entry.
  - New: "a re-rank selects no Content". Give `icon/hat/top` a second Content with `attach`, `publishAll()`, reorder with `arrange` from `edits.ts`, stage, and `contents.size` is 0.
- [X] T007 [P] [US1] Write failing tests in `src/lib/server/publish.test.ts`:
  - "publishes the whole tree as sequence 1, indexed by its root":
    - `update.author` is `address`, and `expect(update).not.toHaveProperty('contents')`.
    - The `top` version's `contents` is `[{ uuid, type: 'image/svg+xml', target: <CID> }]`, `read(blocks, target)` is the Content version, and `cidOf(content)` equals `target.toString()`, so `target` is the chain's last link (FR-032).
  - Rename "one file in a big tree (SC-004)" to "(SC-003)", titled "publishes one Content version, one Spot version, & one index entry":
    - `mstEntries(update.spots)` gives `[[uuidOf(icon/top), v]]`.
    - `read(v)` is `{ uuid, previous: <old top cid>, contents: [{ uuid: <top.svg uuid>, type, target }] }`, and `read(target).blobs` is as before.
    - Only `icon/top`'s and `icon/top.svg`'s cids change among the first 500.
  - New: "indexes only a published folder for a new file in it". Publish, drop a new file into published `icon/hat` (`link` + `attach` as the existing tests do), stage it, and publish. The index is `[hat]`, the new file's Spot is reached through `hat`'s `contains` target, and its Content through that Spot's `contents` target.
  - New: "reaches every stored block from the Update (FR-006, SC-002)". After a first publish and a data-replacing second publish, walk links from each Update CID: decode DAG-CBOR, follow every `CID.asCID` value, and stop at CIDs not in `blocks.store`, which are raw file data. Every key of `blocks.store` is reached.
  - New: "republishes a re-ranked holding with its current Content version". Publish two Contents in one Spot, `arrange` them, and publish. No Content's `cid` changes, and each republished entry's `target` equals its Content's existing `cid`.
  - New: "publishes a proxy’s holding Spot". `proxy()` a published Content into another Spot and publish. The proxy's Content version has `mounts: [{ target, spot: <target's holding Spot uuid> }]`.
  - Keep "refuses another account’s signature with a 403, pinning nothing" passing: the 403 is still raised before validation.
- [X] T008 [P] [US1] In `src/lib/components/PublishDialog.svelte.test.ts`, change the fixture's typed-data `message` (line 38) to `{ author: '0x…', device: 'd1', sequence: '1', spots: 'bafyS', previous: '' }`, keeping `counts` as it is

### Implementation for User Story 1

- [X] T009 [US1] In `src/lib/server/selection.ts` `select()`:
  - Beside `incoming`, build `holdings: Map<Id, Array<{ from: SpotState, entry: Entry }>>` from every Spot's `AS` entries, keyed by `entry.to`. The name `holders` is already taken at the end of `select()`.
  - In the queue loop, before the `if(!spots.has(selected.id)) continue` guard, when `chosen.contents.has(selected.id)`, call `take({ holder: from, kind: 'spots', reason: 'connect', entries: [entry], markers: [] })` for each holding.
  - Add one comment: a new Content version is reachable only through its holders' entries, so they republish even if unchanged.
  - Make T006 pass.
- [X] T010 [US1] In `src/lib/server/publish.ts`:
  - **Spot `contents`**: map to `({ fields, to, toCid }) => ({ uuid: content, type, ...(after ? { after } : {}), target: last.get(to) ?? CID.parse(toCid!) })`. Contents are already encoded before Spots, so `last` holds new versions.
  - **Content `mounts`**: include `spot: fields.spot!`.
  - **One index**: delete `contentsRoot` and `indexOf(contents)`, and drop `contents` from `Plan`, the `typedDataFor` call, the `plan` literal, and the `Update` built in `commit()` (around line 381).
  - **Author**: pass `author: address` to `typedDataFor` and into that `Update`. Keep the recover-and-403 check in `commit()` ahead of `encodeUpdate`.
  - Keep `counts.contents`.
  - Make T007 pass.
- [X] T011 [US1] Run `pnpm test:unit --run --project server src/lib/server/selection.test.ts src/lib/server/publish.test.ts src/lib/server/publish.concurrent.test.ts src/lib/updates.test.ts src/lib/server/changes.test.ts` and `pnpm test:unit --run --project client src/lib/components/PublishDialog.svelte.test.ts`. Fix the remaining `contents`-index and `author` references they surface, and confirm the existing US1-6 and FR-014 tests in `publish.test.ts` still pass (spec FR-014).

**Checkpoint**: Publishing emits single-index, author-signed Updates. US1 is testable on its own.

---

## Phase 4: User Story 2 - Rebuild a published tree from one Merkle tree (Priority: P1)

**Goal**: `rebuild()` reads Contents through their Spots' `target`s (FR-008, FR-011, R5).

**Independent Test**: A tree published across five Updates, mixing additions, data replacements, re-rankings, and removals, rebuilds from the last Update's CID to exactly `snapshot()`.

### Tests for User Story 2 ⚠️

- [X] T012 [US2] Write failing tests in `src/lib/server/rebuild.test.ts`:
  - "throws on a first Update whose root isn’t marked": its `Signed` gains `author: account.address.toLowerCase()` and loses `contents`.
  - "rebuilds the published tree from IPFS alone, after every Update": its third Update additionally replaces `top`'s data with `putRepresentation`, and its fourth additionally removes a Content from its Spot with `retire`. Each rebuild still equals `snapshot()`.
  - New: "folds a Content chain through its holding entry (D1)". Hand-build:
    - a two-block Content chain with `encodeContent` (enough blobs to exceed `MAX_BLOCK`),
    - a marked root Spot version holding `{ uuid, type, target: <last block> }`,
    - and a signed Update over it.

    The rebuilt root's Content lists every blob from both blocks.
  - New: "throws on a holding whose target is another Content". Hand-build a marked root holding `{ uuid: A, type, target: <a Content version with uuid B> }`, sign it, and expect `` `Content version ${target} is ${B}, not ${A}.` ``.
  - New: "throws on a holding with no target". The same, with no `target`, expecting `` `Content ${A} has no target.` ``.

### Implementation for User Story 2

- [X] T013 [US2] In `src/lib/server/rebuild.ts`:
  - `latest` becomes a `Map<string, CID>` of Spots only, filled from `update.spots`.
  - In `spotAt`, for each `contents` entry, throw `Content ${uuid} has no target.` when `target` is absent. Fold the Content from `target`, and throw `Content version ${target} is ${version.uuid}, not ${uuid}.` when the newest version's `uuid` differs.
  - Report each Content `mounts` entry with its `spot`.
  - Delete `latest.contents` and the `No version of Content` error.
  - Make T012 pass.

**Checkpoint**: US1 and US2 together round-trip any published tree (SC-004).

---

## Phase 5: User Story 3 - Keep ranking and versions working, and resolve proxies (Priority: P2)

**Goal**: Ranking and version history survive (004, 005), and proxies resolve to their target's current version while loading only what the lookup needs (FR-009, FR-011, FR-015, R6).

**Independent Test**: Re-rank, replace a file's data twice, add a proxy of another user's Content, and publish. The rebuild, given the other user's head, matches `snapshot()`, including the proxy's `shows`, and the re-rank versioned no Content.

### Tests for User Story 3 ⚠️

- [X] T014 [US3] In `src/lib/server/testing.ts`, extend `Snapshot` and `snapshot()` to match the new `Tree`:
  - Each Content `mounts` entry gains `spot`: the target's lowest-uuid `in('AS')` Spot.
  - A proxy gains `shows`: its target's `IS` blobs, following a target that is itself a proxy, and absent on a cycle.
  - This is the oracle for T015–T017, so it is written before them, and no production code depends on it.
- [X] T015 [P] [US3] Extend "rebuilds alternatives, their ranks, versions, & proxies (FR-024)" in `src/lib/server/rebuild.test.ts`:
  - After the re-rank publish, every `contents` entry in `hat`'s new version has a `target` equal to its Content vertex's `cid` from before the publish.
  - After two data replacements across two Updates, the rebuilt Content lists both earlier blobs, with `previous` uuids.
  - The own-tree proxy's `shows` equals its target's blobs.
- [X] T016 [P] [US3] Add `describe('resolving proxies (FR-009, FR-015)')` to `src/lib/server/rebuild.test.ts`, with two users seeded by `seedUser`, each publishing to its own `memoryBlocks()`-backed store. Wrap `blocks.get` in a recorder of the CIDs read. Tests:
  - "shows a target’s new version without republishing (US3-3)": A proxies B's Content, and both publish. B replaces the data and publishes again. `rebuild({ head: A, blocks, heads: new Map([[B, headB]]) })` shows B's new blob, and A's device `head` is unchanged.
  - "loads only the lookup’s blocks (US3-4)": B's tree holds 10,000 Spots (`seedWide`). The CIDs read while resolving are only:
    - B's Updates,
    - the MST nodes on the path to the holding Spot's key in each Update searched,
    - that Spot's versions,
    - the target's versions.

    Compute the expected set by walking those same paths with `mst.ts`'s node format.
  - "searches when the holding Spot is stale (US3-5)": B moves the target Content to another Spot with `relinkContent` from `moves.ts`, and publishes. The proxy still shows the target's current blobs.
  - "follows a proxy of a proxy": C proxies A's proxy of B's Content, and `shows` gives B's blobs.
  - "leaves a cycle unresolved": two proxies mount each other, and neither has `shows`. Nothing throws.
  - "leaves a proxy unresolved without its creator’s head": with no entry for B in `heads`, `shows` is absent and only A's blocks are read.
  - "leaves a proxy unresolved when its target is gone": B retires the target and publishes, and `shows` is absent.
- [X] T017 [P] [US3] Confirm "rebuilds own renames & mounted links as the graph holds them" in `src/lib/server/rebuild.test.ts` passes unchanged. Any change it needs is a regression to fix in T018, not in the test.

### Implementation for User Story 3

- [X] T018 [US3] In `src/lib/server/rebuild.ts`:
  - `rebuild()` takes `heads?: Map<string, CID>`.
  - After building the tree, resolve each proxy by R6's steps:
    1. Walk each creator's Update chain once, cached and validated.
    2. Newest first, `get(update.spots, spot, blocks)` from `#lib/mst.js`.
    3. Fold the Spot, take its entry for `target`, and fold the Content from that entry's `target`.
    4. If that fails, fall back to a proxies-off `rebuild()` of the creator's tree and search it.
    5. Follow a target that is itself a proxy, guarded by a `seen` set.
  - Set `shows` only when resolved.
  - Add one comment on why the holding Spot is looked up rather than the Content, and why misses fall back to a search.
  - Make T015–T017 pass.

**Checkpoint**: Every behavior from specs 004 and 005 holds under the single tree, and proxies resolve across trees.

---

## Phase 6: User Story 4 - Record received Updates in the new format (Priority: P3)

**Goal**: Received Updates are validated against the single-index, author-signed shape (FR-012, SC-006).

**Independent Test**: A single-index Update signed by its `author` is recorded. One carrying `contents`, or altered in a signed part, is refused with a 400, and nothing is recorded.

### Tests for User Story 4 ⚠️

- [X] T019 [US4] In `src/lib/server/received.test.ts`:
  - The `signed()` helper gains `author: author()` and loses `contents`.
  - Retitle "records both of two Updates with one sequence & different contents" to "… different `spots`".
  - Under `errors`, each of these is rejected with status 400 and `recorded()` stays empty:
    - "refuses an Update with a Content index (FR-012)": store `{ ...update, contents: await build([], blocks) }`, with a message containing `contents isn’t a field of an Update`.
    - "refuses an Update whose author was changed (US4-3)": `author` set to another address, signature unchanged, with a message containing `the signature isn’t author’s`.
    - "refuses an Update whose signed part was altered (US4-3)": `sequence` changed after signing, with the same message.

### Implementation for User Story 4

- [X] T020 [US4] In `src/lib/server/received.ts`, replace `const author = await authorOf(update)` with `const { author } = update`, since `validateUpdate()` has already confirmed it, and drop the unused `authorOf` import. Confirm `MalformedUpdate` still maps to a 400. Make T019 pass.

**Checkpoint**: All four stories pass.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T021 [P] Rerun `pnpm test:unit --run --project server src/lib/server/publish.perf.test.ts`. Its `counts` stay `{ spots: 501, contents: 500 }`, and it stays under its 30 s bound (SC-005).
- [X] T022 [P] Update `docs/Claude’s graph structure.md`:
  - The `Update` interface (around lines 139–141): an `author` field, no `contents`, and the signature over author, device, sequence, spots, previous.
  - The `contents` table in the mermaid diagrams (around lines 195–197 and 326–347).
  - The resolve sequence (around lines 363–372).
  - "Editing a representation" (around line 320): the holding Spot gets a version too.
  - Proxies name their target's holding Spot.
  - Keep one line per paragraph, with no hard wraps.
- [X] T023 [P] Add a "Revised by 010" note under the existing "Revised by 004" note in `specs/003-publish-updates/contracts/documents.md`, linking [contracts/documents.md](contracts/documents.md): one index, `contents[].target`, a signed `author`, proxies' `spot`, and domain version 2.
- [X] T024 Run `pnpm run lint`, `pnpm run check`, and `pnpm test:unit --run` (both projects). Everything passes, apart from failures already recorded in T001.
- [ ] T025 Walk through [quickstart.md](quickstart.md)'s manual steps against `pnpm dev` with a reset database and Kubo, and record the results.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001)** → **Foundational (T002–T005)** → user stories.
- **US1 (T006–T011)** depends on Foundational.
- **US2 (T012–T013)** depends on Foundational and on US1's `publish.ts` (T010), because its tests publish to rebuild.
- **US3 (T014–T018)** depends on US1 and US2.
- **US4 (T019–T020)** depends only on Foundational (T004). It can run beside US1.
- **Polish (T021–T025)** depends on every story.

### Within Each Story

- Tests first, seen to fail, then implementation.
- T009 before T010: publishing relies on holders being selected.
- T014 before T015–T017: `snapshot()` is their oracle.

### Parallel Opportunities

- T002 ∥ T003. Then T004 ∥ T005.
- T006 ∥ T007 ∥ T008, all different files.
- US4 (T019–T020) ∥ US1.
- T015 ∥ T016 ∥ T017 are separate `describe`/`it` blocks in one file: write them together, run them together.
- T021 ∥ T022 ∥ T023.

## Parallel Example: User Story 1

```text
Task: "T006 selection tests in src/lib/server/selection.test.ts"
Task: "T007 publish tests in src/lib/server/publish.test.ts"
Task: "T008 typed-data fixture in src/lib/components/PublishDialog.svelte.test.ts"
```

## Implementation Strategy

### MVP (User Stories 1 and 2)

1. T001–T005: the format.
2. T006–T011: single-index publishing.
3. T012–T013: rebuilding. An unreadable Update has no value, so this is part of the MVP.
4. Stop and validate: SC-002, SC-003, and SC-004 for additions, replacements, re-ranks, and removals.

### Incremental Delivery

1. US1 then US2: published trees round-trip.
2. US4: received Updates are verified by their signed author.
3. US3: proxies resolve across trees with minimal loads.
4. Polish: docs, performance, and the manual run.
