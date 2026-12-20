---

description: "Task list for Cascade Stage Toggle"
---

# Tasks: Cascade Stage Toggle

**Input**: Design documents from `specs/016-cascade-stage-toggle/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/cascade-stage.md](contracts/cascade-stage.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story's tests are written first and seen to fail. The exceptions are the regression guards in US3, which already pass and must keep passing.

**Organization**: Tasks are grouped by user story. All three stories are P1. US1 and US2 share one mechanism, a cascade in each direction, and US3 guards the plain click.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Server tests (real JanusGraph, rolled back): `npx vitest run --project server <file>`
- Client tests (Chromium browser mode): `npx vitest run --project client <file>`

## Shared fixture for the dialog tests

US1–US3 add `describe` blocks to `src/lib/components/PublishDialog.svelte.test.ts` and reuse the `spot()`, `open()`, `rows()` and `stage` mock that are already there. Add one helper beside `showing()` in a new `describe('PublishDialog, cascading (016)')`:

```ts
const docs = () => ({
  staged: [] as Array<ReturnType<typeof spot>>,
  unstaged: [
    spot(13, ['art']),
    spot(10, ['docs']),
    spot(14, ['docs', 'api']),
    spot(11, ['docs', 'guide']),
    spot(12, ['docs', 'guide', 'intro']),
  ],
})
const box = (section: string, label: string) => (
  [...document.querySelectorAll<HTMLLabelElement>(`section[aria-label="${section}"] li > .row > label`)]
  .find((element) => element.textContent?.trim() === label)!
  .querySelector('input')!
)
```

Modifier clicks use Playwright through `userEvent.click(element, { modifiers: ['Control'] })`, with `['Meta']` for ⌘. Keyboard uses `element.focus()`, then `userEvent.keyboard('{Control>}[Space]{/Control}')`. The `stage` mock's calls are compared with `toEqual`, and `ids` with `expect.arrayContaining` plus a length check, so their order is free.

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run `npx vitest run --project client src/lib/components/PublishDialog.svelte.test.ts src/lib/pendingTree.test.ts`, `npx vitest run --project server src/lib/server/staging.test.ts src/lib/remotes/`, and `pnpm run check` from the repo root. Record any failures that predate this feature in this task's line in specs/016-cascade-stage-toggle/tasks.md, as the baseline. Baseline: PublishDialog 36/36; server pendingTree, staging & remotes 67/67; check 0 errors, 2 warnings (unused `a.selected` in FileBrowser, unused `#add-spot input` in the page).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The subtree selector and the server's all-or-nothing, fast staging. Every story needs them.

**⚠️ CRITICAL**: No story work can begin until this phase is complete.

### Tests (write first, see them fail)

- [X] T002 [P] Add `describe('below')` to src/lib/pendingTree.test.ts, using its `spot()` helper. Import `below` from `#lib/pendingTree.js`. Cases:
  - `below(spots, ['docs'])` returns `docs/guide`, `docs/guide/intro` and `docs/api`, but not `docs` itself or `art`.
  - Segments, not string prefixes: with `doc` and `docs/x`, `below(spots, ['doc'])` is empty.
  - The root: `below(spots, [])` returns every Spot except `[]`.
  - Order: it keeps the input's order.
  - Unicode: the names `ñ` and `ñ` (NFC and NFD) don't match each other, and `ü/ö` is below `ü`.
  - A segment containing `/`, such as `['a/b']`, doesn't select `['a', 'b']`.
  - An empty input returns `[]`.
- [X] T003 [P] Extend `describe('stageSpots')` in src/lib/server/staging.test.ts. It reuses the existing `seedTree` tree `{ a: { s: {} }, b: {} }` and the `staged()` and `flagged()` helpers. Cases:
  - Mixed states: stage `a`, then stage `[a, a/s, b]`. All three are staged, and `a` keeps a single `staged` property: `flagged(a)` is `[true]` (FR-004).
  - A refused foreign Spot among pending ones: `stageSpots({ ids: [a, s, theirs], staged: true })` with `theirs` from a second `seedUser` gives a 403, and `staged()` is still `[]` (FR-006).
  - A Spot with nothing pending among pending ones: mark `a/s` published, then `stageSpots({ ids: [a, s], staged: true })` gives the existing 400, and nothing is staged.
  - Unstaging a non-pending Spot still checks ownership: `stageSpots({ ids: [theirs], staged: false })` gives a 403.
- [X] T004 [P] Create src/lib/server/staging.perf.test.ts, modeled on src/lib/server/publish.perf.test.ts (its `transaction()` with `rollback` in `beforeEach` and `afterEach`, `seedUser`, and `seedWide`). Seed 1,000 Spots under the root with `seedWide(source, { under: root, names: Array.from({ length: 1000 }, (_, i) => \`spot ${i}\`) })`, then read the ids from `pendingSpots`. Time `stageSpots({ ids, staged: true })` and then `stageSpots({ ids, staged: false })`, and expect each to take under 2,000 ms (SC-002). Name the test `'stages & unstages 1,000 Spots in under 2 s (SC-002)'` and give it `{ timeout: 120_000 }`.
- [X] T005 [P] Create src/lib/remotes/stage.test.ts. Copy the `$app/server`, `#lib/server/janusgraph.js` (`assertOwned` and the `inTransaction` mock that runs `work(current.source)`) and session setup from src/lib/remotes/renameSpot.test.ts, and also mock `query` in `$app/server` so that `pending()` returns `{ refresh: vi.fn() }`. Cases:
  - `stage({ ids: [a, b], staged: true })` calls `inTransaction` once, and the Spots are flagged.
  - `stage({ all: true })` also runs inside `inTransaction`.
  - A 403 from a foreign id is rethrown with its status, and nothing is flagged.
  - An empty `ids` is refused by the schema with a 400.

### Implementation

- [X] T006 [P] Add `export function below(spots: Array<PendingSpot>, path: Array<string>): Array<PendingSpot>` to src/lib/pendingTree.ts, following [contracts/cascade-stage.md](contracts/cascade-stage.md): keep Spots whose `path.length > path.length` and whose first `path.length` segments are each `===` the given ones, in input order. Give it a one-line doc comment, as `nest()` has. This makes T002 pass.
- [X] T007 In src/lib/server/staging.ts `stageSpots`, call `assertOwned` only for `ids.filter((id) => !isPending.has(id))`, with one why-comment: pending ids come from `treeOf`, which walks this user's own `CONTAINS` tree, so they're owned already (research R4). Keep the 400 for `staged && !isPending.has(id)`, and keep every check ahead of `writeAll`. This makes T003 and T004 pass.
- [X] T008 In src/lib/remotes/stage.remote.ts, import `inTransaction` from `#lib/server/janusgraph.js` instead of `g`, and run `stageSpots` as `await inTransaction((source) => stageSpots({ source, address, ...input }))`. `writeAll` batches 100 writes to a request, so this is what makes a larger cascade all or nothing (FR-006). This makes T005 pass.

**Checkpoint**: `below()` exists, and staging any number of ids is fast and atomic. The UI is unchanged.

---

## Phase 3: User Story 1 - Stage a whole subtree with one ctrl-click (Priority: P1) 🎯 MVP

**Goal**: Ctrl-click or ⌘-click on an unstaged row's checkbox stages it and every pending Spot below it.

**Independent Test**: With `docs()`, Ctrl-click `docs/`. `stage` receives `{ ids: [10, 11, 12, 14], staged: true }` and not 13.

### Tests for User Story 1 (write first, see them fail)

- [X] T009 [US1] Add `describe('PublishDialog, cascading (016)')`, with the shared fixture above, to src/lib/components/PublishDialog.svelte.test.ts. The US1 cases:
  - US1-1 and US1-2: Ctrl-click `box('Unstaged', 'docs/')` sends ids 10, 11, 12 and 14, `staged: true`, but not 13.
  - US1-3: with `guide` (11) moved to `staged` with `staged: true`, Ctrl-click `docs/` in Unstaged sends 10, 11, 12 and 14 with `staged: true`. This covers a descendant in the other section.
  - US1-4: fold `docs/` with its `button.fold`, then Ctrl-click it. It sends all four ids, and afterwards the fold button still has `aria-expanded="false"`.
  - US1-5: unstaged `spot(10, ['docs'])` and `spot(12, ['docs', 'guide', 'intro'])`, with `guide/` as a context row. Ctrl-click `docs/` sends `[10, 12]`.
  - ⌘-click (`modifiers: ['Meta']`) sends the same as Ctrl-click.
  - Ctrl-clicking the label's text, by `userEvent.click` on the `<label>` with Control, cascades.
  - FR-008: focus `docs/`'s box, then press Ctrl+Space. `stage` is called once with the cascade.
  - FR-009: every pending row's `<label>` has `title="Ctrl- or ⌘-click to set everything below too"`, and context rows have none.
  - FR-006 and R3: when `stage` rejects with `httpError(500, 'boom')`, the status reads `boom`, and every box keeps `checked === false`.
  - Each modifier gesture calls `stage` exactly once.

### Implementation for User Story 1

- [X] T010 [US1] In src/lib/components/FoldingList.svelte:
  - Change the `onstage` prop type to `(spot: PendingSpot, cascade: boolean) => void`.
  - On the row's checkbox, replace `onchange` with `onclick={(evt) => { evt.preventDefault(); onstage(spot, evt.ctrlKey || evt.metaKey) }}`, with a why-comment: the box shows the server's state, because `checked` won't be set again after a failure (R3).
  - Add `onkeydown={(evt) => { if(evt.key === ' ' && (evt.ctrlKey || evt.metaKey)) { evt.preventDefault(); onstage(spot, true) } }}`. The click that the plain Space key synthesizes still goes through `onclick`.
  - Add `title="Ctrl- or ⌘-click to set everything below too"` to the row's `<label>`.
  - Keep two-space indentation and `if(` with no space. Pass `onstage` down to the nested `FoldingList` as before.
- [X] T011 [US1] In src/lib/components/PublishDialog.svelte, import `below` from `#lib/pendingTree.js` beside `nest`. Replace the `onstage` passed to `FoldingList` with `(spot, cascade) => restage({ ids: [spot, ...(cascade ? below([...staged, ...unstaged], spot.path) : [])].map(({ id }) => id), staged: !spot.staged })`. Format it per [contracts/cascade-stage.md](contracts/cascade-stage.md), with arrow bodies in parens on their own lines and no indented `.map(` continuation. This makes T009 pass. Then run the whole file, and update any existing test that relied on the box toggling itself before `stage` resolved.

**Checkpoint**: Staging a subtree with a modifier works from the mouse and the keyboard, and a failure leaves the boxes as they were.

---

## Phase 4: User Story 2 - Unstage a whole subtree with one ctrl-click (Priority: P1)

**Goal**: The same gesture on a staged row unstages it and every pending Spot below it.

**Independent Test**: With every `docs()` Spot in `staged` with `staged: true`, Ctrl-click `docs/` in Staged. `stage` receives ids 10, 11, 12 and 14 with `staged: false`.

### Tests for User Story 2

- [X] T012 [US2] Add the US2 cases to `describe('PublishDialog, cascading (016)')` in src/lib/components/PublishDialog.svelte.test.ts:
  - US2-1: everything staged, Ctrl-click `box('Staged', 'docs/')`. It sends 10, 11, 12 and 14 with `staged: false`, and not 13.
  - US2-2: `docs` (10) staged and `guide` (11) unstaged. Ctrl-click `docs/` sends `staged: false`, with 11 among the ids.
  - US2-3: the root `spot(1, [], { staged: true })` and every `docs()` Spot staged. Ctrl-click `box('Staged', '/')` sends ids 1, 10, 11, 12, 13 and 14 with `staged: false`.

  These pass once T010 and T011 are done, because both directions share one handler. If any fails, fix it in src/lib/components/PublishDialog.svelte.

**Checkpoint**: The cascade works in both directions.

---

## Phase 5: User Story 3 - Plain clicks are unchanged (Priority: P1)

**Goal**: Without a modifier, only the clicked Spot changes.

**Independent Test**: With `docs()`, click `docs/` without a modifier. `stage` receives `{ ids: [10], staged: true }`.

### Tests for User Story 3 (regression guards: they pass before and after)

- [X] T013 [US3] Add the US3 cases to `describe('PublishDialog, cascading (016)')` in src/lib/components/PublishDialog.svelte.test.ts:
  - US3-1: a plain `userEvent.click` on `docs/` sends `[{ ids: [10], staged: true }]`.
  - US3-2: Ctrl-click on the leaf `intro/` sends `[{ ids: [12], staged: true }]`.
  - A plain Space on the focused `docs/` sends `[{ ids: [10], staged: true }]`, once.
  - Shift-click on `docs/` sends `[{ ids: [10], staged: true }]`.
  - The existing “Stage Everything” test still passes unchanged.

**Checkpoint**: Every acceptance scenario in [spec.md](spec.md) has a passing test.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T014 Run `pnpm run lint`, `pnpm run check`, `npx vitest run --project client`, and `npx vitest run --project server src/lib/pendingTree.test.ts src/lib/server/staging.test.ts src/lib/server/staging.perf.test.ts src/lib/remotes/stage.test.ts`. Compare the results with T001's baseline, and fix any new failure. Result: lint clean; check 0 errors, the same 2 warnings; client 528 passed, 8 skipped, plus the 3 `invariant_violation` errors from `src/routes/[...path]/page.svelte.test.ts` that were there before; server 132/132; a 1,000-Spot stage takes 0.57 s, down from 1.45 s.
- [ ] T015 Walk the manual steps in specs/016-cascade-stage-toggle/quickstart.md, including the Firefox label-click and Ctrl+Space checks in step 8. Record the result of each step in this task's line, along with whether the OS took Ctrl+Space. Not done yet: it needs a signed-in wallet session and Firefox, which can't be driven from this session.

---

## Dependencies & Execution Order

- **Setup (T001)** → **Foundational (T002–T008)** → **US1 (T009–T011)** → **US2 (T012)** and **US3 (T013)** → **Polish (T014–T015)**.
- Within Foundational, the tests T002–T005 run in parallel. T006 needs T002, T007 needs T003 and T004, and T008 needs T005 and T007.
- US1: T009, then T010, then T011. The same test file and the T010 signature change make them sequential.
- US2 and US3 both edit `PublishDialog.svelte.test.ts`, so they run one after the other, though neither depends on the other's results.

## Parallel Opportunities

```text
# Foundational tests, all in different files:
T002 src/lib/pendingTree.test.ts
T003 src/lib/server/staging.test.ts
T004 src/lib/server/staging.perf.test.ts
T005 src/lib/remotes/stage.test.ts

# Foundational implementation, once its tests are failing:
T006 src/lib/pendingTree.ts   ∥   T007 src/lib/server/staging.ts → T008 src/lib/remotes/stage.remote.ts
```

## Implementation Strategy

1. **MVP = Phases 1–3**. A Ctrl-click stages a subtree, atomically and fast. Unstaging comes free with the same handler, so US2 only adds proof.
2. Then US2's and US3's tests, which pin both directions and the unchanged plain click.
3. Then polish. The OS keyboard conflict (research R2) is a known limitation to report, not to fix here.
