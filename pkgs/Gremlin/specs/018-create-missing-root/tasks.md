---

description: "Task list for Create Missing Root"
---

# Tasks: Create Missing Root

**Input**: Design documents from `specs/018-create-missing-root/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/roots.md](contracts/roots.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story's tests are written first and seen to fail. The exception is US3's regression guards, which may already pass and must keep passing.

**Organization**: All three stories are P1.

- **Phase 2** builds the per-user root check, which every story needs.
- **US1** routes every own-tree entry point through it, which fixes the reported bug.
- **US2** covers users known only through received Updates.
- **US3** guards returning users.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Server tests (real JanusGraph, rolled back): `npx vitest run --project server <file>`

## Shared test setup

Remote tests route `ownAddress` through their transaction. Add this to the `vi.mock('#lib/server/janusgraph.js', …)` factory's returned object:

```ts
ownAddress: (opts?: { throw?: boolean }) => actual.ownAddress(opts, current.source),
```

In `stage.test.ts`, the module-level `source` is the transaction, so it uses `source` in place of `current.source`. Each test uses a fresh `testAccount()` address, so the process-wide memo never carries a root from one test into another.

A user's roots are counted with:

```ts
const roots = async (address: string) => (
  (await source.V().has('User', 'address', address).out('WRITES').count().next()).value
)
```

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run `npx vitest run --project server src/lib/server/janusgraph.test.ts src/lib/remotes/` and `pnpm run check` from the repo root. Record any failures that predate this feature in this task's line in specs/018-create-missing-root/tasks.md, as the baseline. Baseline: janusgraph & remotes 84/84; check 0 errors, 2 warnings (unused `a.selected` in FileBrowser, unused `#add-spot input` in the page).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: A per-user, once-per-process root check that can run in a test's transaction. Every story needs it.

**⚠️ CRITICAL**: No story work can begin until this phase is complete.

### Tests for the foundation ⚠️

> Write these first, and see them fail. They fail to compile until `base` and `verifyBase` take arguments.

- [X] T002 In src/lib/server/janusgraph.test.ts, add `describe('base (018 R2)')`, importing `base`:
  - for a fresh address with no `User`, `await base({ source, address: other })` makes `Users −INCLUDES{author}→ User −USES→ Device −COMMITS→ Updates`, one `WRITES` root, and an empty root with no `CONTAINS`;
  - running it twice leaves one `User`, one Device and one root.
- [X] T003 In src/lib/server/janusgraph.test.ts, add `describe('verifyBase (018 R2, FR-002, FR-004, FR-007)')`, importing `verifyBase`. Each case uses fresh addresses:
  1. **Two users in a row, the regression.** `await verifyBase(a, source)`, then `await verifyBase(b, source)`. `roots(a)` and `roots(b)` are both 1.
  2. **Concurrent first calls.** `await Promise.all(Array.from({ length: 5 }, () => verifyBase(c, source)))`. `roots(c)` is 1.
  3. **A later call doesn't touch the graph.** After `await verifyBase(d, source)`, `await verifyBase(d, broken)` resolves, where `broken = { V: () => { throw new Error('touched') } } as unknown as Source`.
  4. **A failure is retried.** `verifyBase(e, broken)` rejects with `touched`. Then `await verifyBase(e, source)` resolves and `roots(e)` is 1.

### Implementation for the foundation

- [X] T004 In src/lib/server/janusgraph.ts, as in [contracts/roots.md](contracts/roots.md):
  - **`base`** becomes `base({ source, address, now = new Date().toISOString() })`. Its body is unchanged except that it uses the given `source` and `address` rather than `g()` and the session, and it no longer sets a flag.
  - **`checkedBase`** goes. It's replaced by `const based = new Map<string, Promise<void>>()` and `verifyBase(address: string, source = g())`:
    - it returns the stored promise if there is one;
    - otherwise it stores `base({ source, address }).catch((err) => { based.delete(address); throw err })` and returns it;
    - it has one why-comment: in-flight promises are shared so a user's first requests make one root.
  - **`ownAddress(opts: { throw?: boolean } = {}, source = g())`**: `const address = await getSessionAddress(opts)`, then `if(address) await verifyBase(address, source)`, then `return address`.
  - **`writeLayer()`** becomes `layerOf((await ownAddress({ throw: true }))!)`.

  Run T002 and T003 until they pass.

**Checkpoint**: Roots are checked per user. Callers still use `getSessionAddress`.

---

## Phase 3: User Story 1 — A first sign-in opens an empty tree (Priority: P1) 🎯 MVP

**Goal**: A brand-new user's first requests, whichever comes first, all succeed against an empty root.

**Independent Test**: With no `User` for a new address, `notices()` returns `[]` and `stage({ all: true })` succeeds. Afterwards the address has one root.

### Tests for User Story 1 ⚠️

- [X] T005 [P] [US1] In src/lib/remotes/notices.test.ts:
  - add the `ownAddress` override from the shared setup;
  - in a new `describe('notices for a new user (018 FR-003, FR-006)')`, a signed-in fresh address with no `seedUser` gets `[]` from `await notices()`, and that address then has one root. Before T007 this fails, either with `No root Spot` wrapped by `rethrow('Notices', …)` or with no root made;
  - a visitor, `signIn(null)`, gets `[]`, and the count of `User` vertices is the same before and after.
- [X] T006 [P] [US1] In src/lib/remotes/stage.test.ts:
  - add the `ownAddress` override using `source`;
  - in a new `describe('stage for a new user (018 FR-003)')`, a signed-in fresh address with no `seedUser` gets `await stage({ all: true })` resolving without `No root Spot`, and then has one root;
  - with no session, `stage({ all: true })` rejects with status 401, and no `User` was made for anyone, with the count unchanged.

### Implementation for User Story 1

- [X] T007 [US1] Replace `getSessionAddress` with `ownAddress` from `#lib/server/janusgraph.js`, dropping the `auth.js` import wherever it's no longer used:
  - src/lib/remotes/notices.remote.ts uses `ownAddress()`, without `throw`;
  - src/lib/remotes/pending.remote.ts uses `ownAddress({ throw: true })` and drops its `verifyBase()` call;
  - src/lib/remotes/ranking.remote.ts does the same in both functions and drops its `verifyBase()` call;
  - these use `ownAddress({ throw: true })`: src/lib/remotes/stage.remote.ts, src/lib/remotes/preparePublish.remote.ts, src/lib/remotes/commitPublish.remote.ts, src/lib/remotes/renameSpot.remote.ts, src/lib/remotes/resolveMount.remote.ts and src/lib/remotes/myDevice.remote.ts;
  - src/routes/api/fs/[...path]/+server.ts does the same in all four handlers.

  Run T005 and T006 until they pass.
- [X] T008 [US1] Any remote test whose `janusgraph.js` mock now meets the real `ownAddress` through one of these remotes gets the shared override, so it doesn't write outside its transaction: src/lib/remotes/renameSpot.test.ts, src/lib/remotes/resolveMount.test.ts and src/lib/remotes/deleteSpot.test.ts, as their remotes need. Run `npx vitest run --project server src/lib/remotes/` until it passes.
- [X] T009 [US1] Check that `grep -rn "getSessionAddress" src --include=*.ts | grep -v test` finds only `auth.ts`, `janusgraph.ts` (`ownAddress`, `assertOwned` and `mergePath`), `whoami.remote.ts`, `receiveUpdate.remote.ts`, `src/routes/api/auth/code/+server.ts` and `src/routes/api/auth/token/+server.ts`, as the contract's list says.

**Checkpoint**: A new user's page loads, and they can add, list, stage and publish.

---

## Phase 4: User Story 2 — A user known only through their published work signs in (Priority: P1)

**Goal**: A `User` made by a received Update gets a root on their first request, and their Devices and Updates are unchanged.

**Independent Test**: `mergeDevice` C, then `verifyBase(C)`. C has one root, and the same Device uuids and `Updates`.

### Tests for User Story 2 ⚠️

- [X] T010 [P] [US2] In src/lib/server/janusgraph.test.ts, add `describe('base for a received-only user (018 FR-005)')`:
  - `const updates = await mergeDevice({ source, address: c, device: uuidV7(), now })` with no root;
  - then `await verifyBase(c, source)`;
  - `roots(c)` is 1;
  - `source.V().has('User','address',c).out('USES').values('uuid').toList()` is still the one uuid;
  - `source.V().has('User','address',c).out('USES').out('COMMITS').id().toList()` is `[updates]`.

  It fails until Phase 2 is done and passes once it is. No further implementation is expected; if it fails, fix `base` in src/lib/server/janusgraph.ts.
- [X] T011 [P] [US2] In src/lib/remotes/notices.test.ts, for a received-only address set up with `mergeDevice` and signed in, `await notices()` is `[]` and the address has one root.

**Checkpoint**: Users listed under `/Mïmis/users/` can sign in.

---

## Phase 5: User Story 3 — Returning users keep their tree (Priority: P1)

**Goal**: The root check never alters an existing tree or adds a second root.

**Independent Test**: For a seeded user with `/docs/`, `verifyBase` leaves the root id and its `CONTAINS` names unchanged.

### Tests for User Story 3 ⚠️

- [X] T012 [P] [US3] In src/lib/server/janusgraph.test.ts, add `describe('base for a returning user (018 FR-004)')`, using the file's `beforeEach` user, which has `root`:
  - add `/docs/` with `addSpot` or `seedTree`;
  - `await base({ source, address })`;
  - `source.V().has('User','address',address).out('WRITES').id().toList()` is `[root]`;
  - the root's `CONTAINS` names are `['docs']`;
  - the user's Device count is unchanged.

  This is a regression guard, which may already pass.

**Checkpoint**: All stories are covered.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T013 Run `pnpm run lint` and `pnpm run check`. Lint clean; check 0 errors, the baseline's 2 warnings.
- [X] T014 Run the whole server project with `npx vitest run --project server`, and compare it with T001's baseline. 930/931: only `listing.perf.test.ts`'s 100 ms margin missed under full load, which this feature doesn't touch; it passes alone.
- [ ] T015 Walk [quickstart.md](quickstart.md)'s manual steps on the dev server, and record the result on this line. Steps 2–4 need a wallet that hasn't been used here, so the user walks them. Not walked: making a session for a throwaway address would leave a `User` in the dev graph, listed under `/Mïmis/users/`.

---

## Dependencies & Execution Order

- **Setup (T001)** comes first.
- **Foundational (T002–T004)** depends on Setup. T002 and T003 are in the same file, so they're written one after the other, and T004 makes them pass. It blocks every story.
- **US1 (T005–T009)** depends on Phase 2. T005 and T006 are in different files, so they can run in parallel. T007 makes them pass, then T008 and T009.
- **US2 (T010–T011)** depends on Phase 2. T011 also depends on T005's override in notices.test.ts and on T007.
- **US3 (T012)** depends on Phase 2.
- **Polish** comes after all stories.

## Parallel Example: User Story 1

```text
T005 src/lib/remotes/notices.test.ts   ∥   T006 src/lib/remotes/stage.test.ts
```

US2's T010 and US3's T012 are both in janusgraph.test.ts, so they run one after the other. Each can run in parallel with US1's tests.

## Implementation Strategy

- **MVP**: Phases 1–3. They fix the report: a new wallet's first page loads.
- **Then**: US2 and US3 are mainly tests, since Phase 2's `base` already covers them.
- **Last**: the polish phase, including the manual walk.
