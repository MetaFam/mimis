---

description: "Task list for 020 In-Place Stage Toggle"
---

# Tasks: In-Place Stage Toggle

**Input**: Design documents from `specs/020-in-place-stage-toggle/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/stage.md](contracts/stage.md), [contracts/publish-dialog.md](contracts/publish-dialog.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III): every story includes test tasks written first and seen to fail.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)

## Conventions for every task

- Code style: two-space indent, no semicolons, `if(`/`for(`/`catch(` with no space, single-expression arrow bodies wrapped in parens on their own line, unindented `.method()` chain continuations, trailing commas on own-line entries, `#lib/…` imports with `.js` extensions, real Unicode glyphs (… → ⨷ ✘) in text.
- Run browser tests with `pnpm vitest --run --project client <file>` and node tests with `pnpm vitest --run --project server <file>`; node tests need `docker compose up -d janusgraph`.
- Comments only for a non-obvious *why* (Constitution IV).

---

## Phase 1: Setup

**Purpose**: A known-good baseline before anything changes.

- [X] T001 Run `pnpm vitest --run --project client src/lib/components/PublishDialog.svelte.test.ts src/lib/components/dialogChrome.svelte.test.ts` and `pnpm vitest --run --project server src/lib/pendingTree.test.ts src/lib/server/staging.test.ts src/lib/remotes/stage.test.ts src/lib/server/staging.perf.test.ts`; record the pass counts in this line so later regressions are visible. Baseline 2026-12-20: client 196 passed, 8 skipped (2 files); server 33 passed (4 files).

---

## Phase 2: Foundational — the `stage` command's new shape (blocks all stories)

**Purpose**: [contracts/stage.md](contracts/stage.md): `stage({ stage: Id[], unstage: Id[] })` in one transaction, with no `pending().refresh()` (research R1, R5). Every story sends this shape.

### Tests (write first, see them fail)

- [X] T002 [P] In src/lib/server/staging.test.ts, rewrite the existing `stageSpots` cases from `{ ids, staged }` / `{ all: true }` to `{ stage, unstage }`, and add: staging some ids & unstaging others in one call leaves exactly those states; an id that isn't the user's (another user's Spot) among many in either list throws 403 and leaves every flag unchanged; staging a non-pending own Spot throws `400 Spot #… has nothing to publish.` and changes nothing; unstaging an already-unstaged pending Spot is a no-op that still succeeds; the returned `{ staged }` counts pending Spots staged afterwards. Delete the `{ all: true }` case.
- [X] T003 [P] In src/lib/remotes/stage.test.ts, rewrite the `{ all: true }` and `{ ids, staged }` cases to `{ stage, unstage }`, and add: `{ stage: [], unstage: [] }` is refused with 400 by the schema; an id present in both lists is refused with 400; a missing key is refused with 400; no session is 401 (keep the existing case); the command no longer calls `pending().refresh()` (assert the mocked query's `refresh` is never called).
- [X] T004 [P] In src/lib/server/staging.perf.test.ts, add a case: with 1,000 pending Spots seeded by `seedWide`, `stageSpots({ stage: [one id], unstage: [] })` and then `({ stage: [], unstage: [that id] })` each take under 1,000 ms (spec SC-002, server share); convert the existing 1,000-id case to the new shape.
- [X] T005 [P] In src/lib/components/PublishDialog.svelte.test.ts, change every `expect(stage).toHaveBeenCalledWith({ ids, staged })` to the new shape (`{ stage: ids, unstage: [] }` when staging, `{ stage: [], unstage: ids }` when unstaging); run the file and see those cases fail against the unchanged dialog.

### Implementation

- [X] T006 In src/lib/server/staging.ts, change `stageSpots` to take `{ source, address, stage: Array<Id>, unstage: Array<Id> }`: one `pendingSpots()` read as now; throw `error(400, …)` if an id is in both lists; for ids not in the pending set run `assertOwned` and refuse staging them as today; `writeAll` the flags for both lists in one call; return `{ staged }` counted as now. Remove the `{ all: true }` branch. Keep `cleanStaged` unchanged.
- [X] T007 In src/lib/remotes/stage.remote.ts, replace `StageSchema` with `v.object({ stage: v.array(Id), unstage: v.array(Id) })` piped through a `v.check` that the lists together hold at least one id; call `stageSpots` inside `inTransaction` as now; delete `void pending().refresh()` and its import, with a one-line comment that the dialog applies the change to its own copy, so the tree isn't walked twice per click.
- [X] T008 In src/lib/components/PublishDialog.svelte, convert the two existing `restage(...)` calls (the mass-select `onchange` and `FoldingList`'s `onstage`) to the new shape, so the dialog keeps working before US1 rewrites it; T005's cases pass.
- [X] T009 Run T002–T005's files; all pass. Also moved the other server tests off `{ all: true }` / `{ ids, staged }` onto a new `stageAll()` in src/lib/server/testing.ts.

**Checkpoint**: The server takes the new shape, one tree walk per click; the dialog is unchanged to the user.

---

## Phase 3: User Story 1 — One list, where a clicked row stays put & shows it is working (Priority: P1) 🎯 MVP

**Goal**: Every pending Spot in one nested list, staged rows ticked; a click shows a spinner in place of the checkbox, no row moves, and the box comes back in its new state (FR-001 – FR-011).

**Independent Test**: With 500 pending Spots, some staged, open Publish: one nested list, staged rows ticked; click an unticked middle row: no row moves, its checkbox is busy with a spinner until `stage` resolves, then it is ticked in place (spec US1).

### Tests (write first, see them fail)

- [X] T010 [P] [US1] In src/lib/pendingTree.test.ts, add a `nest()` case over a merged list in path order where staged and unstaged siblings interleave (`/a/` staged, `/a/b/` unstaged, `/c/` staged, `/c/d/` unstaged, plus a Unicode name like `/c/𝔈 ü/`): rows nest by path regardless of `staged`, and each row's `pending` counts both.
- [X] T011 [US1] In src/lib/components/PublishDialog.svelte.test.ts, replace the section-based assertions with one-list ones: rewrite the `rows('Staged')` / `rows('Unstaged')` helpers into one `rows()` over `ul#fold` reporting each row's label, summary, and checkbox state; rewrite “lists staged & unstaged Spots by path, with a summary”, “stages & unstages a Spot by its checkbox”, “moves an unchecked row to “Unstaged” after the refresh” (now: stays in place, unticked), the nesting block (US1-1 – US1-6 of 006, dropping “shows a staged parent in Staged & its unstaged child under it in Unstaged” for: a staged parent and its unstaged child nest together, parent ticked, child not), and the folding block (“folds each section on its own” becomes: one fold state per path; FOLD_OVER counts staged and unstaged together). Assert no `section[aria-label]` and no Staged/Unstaged headings exist (US1-1).
- [X] T012 [US1] In src/lib/components/PublishDialog.svelte.test.ts, add a `describe('PublishDialog, toggling in place (020 US1)')` block where `stage` returns deferred promises (resolve/reject by hand). Cases: a click sets `aria-busy="true"` & `aria-disabled="true"` on that checkbox at once, and its `aria-describedby` names an element reading “Saving…”, gone once it settles and the list's row order and the clicked row's DOM node (`===`) are unchanged (US1-2, FR-005, FR-006); resolving flips `checked` and clears `aria-busy`, row still in place (US1-3, FR-009); a second click on a busy checkbox or its label calls `stage` no more (US1-4, FR-007); clicking a second row while the first is busy marks it busy at once, but its `stage` call starts only after the first resolves, in click order (US1-5, research R3); rejecting with an HttpError restores the box's prior `checked`, clears `aria-busy`, and shows the message in `output` (US1-6, FR-010); a row named with emoji & combining marks keeps its label and summary visible while busy (US1-7); Space on a focused checkbox shows it busy and `document.activeElement` stays that checkbox until and after it settles (FR-011); `pending` is not called again after a toggle resolves (research R1); a rejected save doesn't stop the next queued one, which still runs and settles (data-model `queue`); after a successful publish, the list shows a fresh `pending()` (mock it to answer differently after `commitPublish`) with its staged rows ticked.

### Implementation

- [X] T013 [US1] In src/lib/components/FoldingList.svelte, add a `saving: (spot: PendingSpot) => boolean` prop passed down to nested lists; on the checkbox set `aria-busy` and `aria-disabled` to `saving(spot) || undefined`, and while saving point its `aria-describedby` at a visually hidden “Saving…” element in the row (FR-011: `aria-busy` alone isn't reliably announced), return early from the click and Ctrl/⌘+Space handlers when saving (keeping 016's `preventDefault`), and style `input[aria-busy="true"]` with `appearance: none` and `#assets/spinner.svg` (relative `url()` per the repo's CSS convention, or imported and set through a CSS custom property) sized to the box, with a why-comment that `aria-disabled` keeps focus where `disabled` would drop it. Remove the `section` prop and default `id` to `fold`. — Done, with one change: the click’s toggle is undone by hand (`checked = spot.staged`), not by `preventDefault()`. The browser reverts a cancelled click after its handlers’ microtasks, so a quickly answered save was overwritten and Svelte didn’t set `checked` again. The hidden “Saving…” sits at the row’s end so the row’s text still reads label, count, summary.
- [X] T014 [US1] In src/lib/components/PublishDialog.svelte, replace `lists` and the `{#each Object.entries({ staged, unstaged })}` sections with dialog state per [data-model.md](data-model.md): on open (`load()`), await `pending()` once (keeping the `refresh()` it does now) and set `spots = [...staged, ...unstaged]` sorted by `comparePaths`-equivalent path order (the order `pendingSpots` returns; merge the two already-sorted arrays), `saving = new SvelteMap()` (id → how many queued steps hold it), `folds = {}`; render one `FoldingList rows={nest(spots)}` with `folded`/`toggle` keyed by `JSON.stringify(path)` alone and `saving={({ id }) => saving.has(id)}` (an id is deleted when its count reaches zero); keep the loading spinner and the `{:catch}` message for the initial load.
- [X] T015 [US1] In src/lib/components/PublishDialog.svelte, add `change(stage: Array<PendingSpot>, unstage: Array<PendingSpot>)`: increment every id's count in `saving` at once, then chain onto `queue` a step that, when it runs, drops the Spots already in the state asked for and, if any remain, calls `stage({ stage: <ids>, unstage: <ids> })`; on success set `staged` on those entries of `spots`; on failure leave them and set `status` to the message; in both cases decrement each id's count in `saving`, deleting it at zero, and catch inside the step so a failure doesn't break the chain for later steps; a row held by several queued steps stays saving until its last one settles. Comment why it's serial (concurrent `stage` transactions contend for JanusGraph locks). Wire `FoldingList`'s `onstage` for a plain click to `change` with the one Spot, skipping it if saving.
- [X] T016 [US1] Keep the existing mass-select checkbox working above the single list for now (it moves to US3's buttons), computing its ids from `spots` and sending them through `change`; after a successful publish, reload `spots` from a fresh `pending()` as `load()` does. Run src/lib/components/PublishDialog.svelte.test.ts and src/lib/pendingTree.test.ts; T010–T012 pass.

**Checkpoint**: US1 is shippable: one list, in-place spinners, no moves, serial saves, failures restored.

---

## Phase 4: User Story 2 — Ctrl-click sets a whole subtree, shown in place (Priority: P1)

**Goal**: 016's cascade in the single list, sending only rows that change, each showing a spinner until the one change is saved (FR-012 – FR-014).

**Independent Test**: With `/docs/` and three pending Spots below it unticked and `/art/` unticked, Ctrl-click `docs/`: four rows busy, `/art/` not; resolve: all four ticked, `/art/` unticked (spec US2).

### Tests (write first, see them fail)

- [X] T017 [US2] In src/lib/components/PublishDialog.svelte.test.ts, update the `describe('PublishDialog, cascading (016)')` block for one list and the new shape: “reaches below into the other section” becomes “reaches every pending descendant in the one list”; “includes a descendant that's already unstaged (US2-2)” becomes: a descendant already in the target state is not sent and shows no spinner (020 US2-3, FR-013); keep ⌘-click, label Ctrl-click, Ctrl+Space, folded-stays-folded, context-row gap, hint, and plain-click cases, asserting `stage` calls as `{ stage, unstage }`.
- [X] T018 [US2] In the same file, add cases with deferred `stage`: a Ctrl-click marks the clicked row and its changing descendants busy at once and `/art/` not (020 US2-1, US2-2); one `stage` call carries them all; resolving ticks them all in place; rejecting restores all their boxes and shows the message (US2-7, FR-014); a descendant already busy from an earlier plain click toward the *opposite* state (e.g. unstaging `d`, then Ctrl-click staging its parent) ends in the cascade's state once both settle, and one already busy toward the *same* state isn't sent twice (spec edge case); `docs/` folded stays folded and its row's count stays visible (US2-5).

### Implementation

- [X] T019 [US2] In src/lib/components/PublishDialog.svelte, make `onstage(spot, cascade)` call `change` with the target state (`!spot.staged`) and `[spot, ...(cascade ? below(spots, spot.path) : [])]`, marking them all saving at once, including descendants already saving; `change` decides which of them differ from the target when its queued request runs, after earlier requests have settled, and sends only those (a row with nothing left to send just stops saving). Run src/lib/components/PublishDialog.svelte.test.ts; T017–T018 pass.

**Checkpoint**: US1 and US2 both work on their own.

---

## Phase 5: User Story 3 — The same actions at both ends of the list (Priority: P2)

**Goal**: Two identical bars of Cancel, Select All, Unselect All, Publish replacing `#check-all` and Close; Cancel undoes the dialog's changes in one request (FR-015 – FR-023).

**Independent Test**: With 500 pending Spots: both ends show the four buttons in order and do the same; change some rows, press Cancel, reopen: every row as before; change a row, close with ✘, reopen: the change kept (spec US3).

### Tests (write first, see them fail)

- [X] T020 [P] [US3] In src/lib/components/dialogChrome.svelte.test.ts, update the Publish entry for two bars: labels `['Publish', 'Cancel']`; the open helper waits for `button.add` to number 2; and let an entry pick which menu to check (e.g. an optional `menu` selector, `'form menu'` for Publish) so the layout tests (S4, L3–L6) run against the bottom bar inside the form. Keep the other dialogs' entries unchanged.
- [X] T021 [US3] In src/lib/components/PublishDialog.svelte.test.ts, replace the “Stage Everything” / “Unstage Everything” tests with a `describe('PublishDialog, button bars (020 US3)')` block: two `menu.actions`, each with Cancel, Select All, Unselect All, Publish, the first before `ul#fold` and the second after it in document order, inside the form (US3-1, SC-004); either Select All sends one `{ stage: <unstaged ids>, unstage: [] }` with every unstaged row busy, folded ones included (US3-2); Unselect All likewise (US3-3); Select All disabled at both ends when all are staged, Unselect All and Publish disabled when none are (US3-4); the top Publish publishes with the typed comment exactly as the bottom one, checking `preparePublish` was called with `{ comment }` (US3-5); while any row is busy, Select All, Unselect All, and Publish are disabled at both ends (US3-6); no `#check-all` and no “Close” button remain (FR-023).
- [X] T022 [US3] In the same file, add a `describe('PublishDialog, Cancel (020 US3)')` block: open with `/` staged and `icon/hat/` unstaged, untick `/` and tick `hat/`, press Cancel: one `stage({ stage: [1], unstage: [2] })` call, then the dialog is closed (US3-7); with nothing changed, Cancel closes without calling `stage` (US3-8); a row toggled there and back is not sent (edge case); Cancel pressed while a toggle is still pending waits for it, then sends the diff (edge case); a rejected undo keeps the dialog open, rows as they were before Cancel, and the message shown (US3-9, FR-021); after a successful publish and a fresh `pending()`, Cancel sends only the changes made since (US3-10); ✘ closes without calling `stage`, and so does Escape (dispatch the dialog's `cancel` event, or press Escape with focus inside) (FR-022).

### Implementation

- [X] T023 [US3] In src/lib/components/PublishDialog.svelte, keep a `start: Map<Id, boolean>` set wherever `spots` is set (open, after publish); add `cancel()`: set `busy`, await `queue`, compute the Spots whose `staged` differs from `start`, and if any, send them through `change` (to-unstage those now staged, to-stage those now unstaged) and await it; on success, or with nothing to send, close the dialog (`document.querySelector<HTMLDialogElement>('#publish')!.close()` or a bound element ref); on failure stay open with the message; clear `busy` in `finally`.
- [X] T024 [US3] In src/lib/components/PublishDialog.svelte, add `{#snippet actions()}` with four `type="button"` buttons following 015's dialog conventions (action first in markup with `.add`, dismiss `.cancel`, displayed Cancel … Publish flush right): Publish → `publish()`, Unselect All → `change([], staged spots)`, Select All → `change(unstaged spots, [])`, Cancel → `cancel()`, disabled per [contracts/publish-dialog.md](contracts/publish-dialog.md); render it in a `menu.actions` above the list and in the form's `menu` below; remove `#mass-select`/`#check-all` with its CSS, and the “Close” button. Keep the ✘ button and Enter-to-publish in the comment field. Run src/lib/components/PublishDialog.svelte.test.ts and src/lib/components/dialogChrome.svelte.test.ts; T020–T022 pass. — Done. The top `menu.actions` copies the form menu’s row-reverse layout, and the dialog’s minimum width is now `max(33dvw, 30em)`, capped by T029 so the four buttons share one row where there’s room. (T029 later grouped them in pairs for narrow screens.) The busy-box Ctrl-click in T012 is sent with `dispatchEvent`, because Playwright won’t click an `aria-disabled` element.

**Checkpoint**: All three stories work; the dialog matches [contracts/publish-dialog.md](contracts/publish-dialog.md).

---

## Phase 6: Polish & cross-cutting

- [X] T025 [P] Add a browser test in src/lib/components/PublishDialog.svelte.test.ts: with 1,000 pending Spots (mixed staged, nested a few levels) and an instantly resolving `stage`, a click's row is busy within 100 ms and settles ticked within 1,000 ms (SC-001, SC-002 client share); ten rapid clicks on different rows all end ticked, with ten `stage` calls in order (SC-003). — Done: 1,025 Spots, none folded. These passed on first run, as they measure code already written.
- [X] T026 [P] Remove now-dead code: the `{ staged, unstaged }` destructuring and `titleCase` in src/lib/components/PublishDialog.svelte if unused, and any test helper left only for sections in src/lib/components/PublishDialog.svelte.test.ts.
- [X] T027 Run `pnpm run lint`, `pnpm run check`, and the full `pnpm vitest --run` for both projects; fix anything this feature broke, and note pre-existing failures (e.g. the route test file's Svelte `invariant_violation` errors) as such rather than fixing them here. — Done. Client: 587 passed, 8 skipped (21 files). Server: 1,013 passed (57 files); `publish.concurrent.test.ts` passed this run but is flaky without these changes too. Pre-existing and left alone: the route test file’s Svelte `invariant_violation` and “can’t be dropped here” unhandled errors; lint’s unused `_` in src/lib/gossip.ts; svelte-check’s two unused-selector warnings (FileBrowser `a.selected`, the route’s `#add-spot input`), 0 errors.
- [X] T029 [US3] Narrow screens (user request after implementing): in src/lib/components/PublishDialog.svelte, lay out each bar as a grid with named areas, one row (`cancel select unselect publish`, `space-between`) where its container is at least 20em wide, two rows otherwise, Cancel & Publish on the top bar’s upper row & the bottom bar’s lower row (FR-015a); each `menu.actions` sits in a `.bar` with `container-type: inline-size`. Cap the dialog’s `min-width` at the browser’s modal `max-width` so it no longer overflows a phone. Tests in src/lib/components/PublishDialog.svelte.test.ts: one row at 1,024 px, two at 280 px, & a 280–640 px sweep with no button cut off or overlapping; dialogChrome.svelte.test.ts’s L5 check reads nested buttons.
- [X] T030 [US3] After publishing (user request): in src/lib/components/PublishDialog.svelte, close `dialog#publish` once `commitPublish` answers and open a new `dialog#published` showing only “Published Update N”, the comment, and the CID as a link (✘ to close); clear the comment; drop the reload after publish, as reopening loads afresh. Tests in src/lib/components/PublishDialog.svelte.test.ts: closes & shows the receipt, no comment shown when none given, ✘ closes it, reopening lists afresh with an empty comment, Cancel after reopening sends only the changes since.
- [ ] T028 Walk the manual steps in specs/020-in-place-stage-toggle/quickstart.md and record each step's result in this line; it needs a signed-in wallet session, so if it can't be driven from the session, say so here and leave the box unticked. — Not done: the walk-through needs a signed-in wallet in a browser, which this session can’t drive. Left for a person to run.

---

## Dependencies & Execution Order

- **Phase 1 → Phase 2**: the baseline first.
- **Phase 2 blocks all stories**: every story sends `{ stage, unstage }`.
- **US1 (Phase 3)** depends on Phase 2.
- **US2 (Phase 4)** depends on US1: it reuses `change()`, `saving`, and the single list.
- **US3 (Phase 5)** depends on US1 (`change()`, `spots`, the single list); it doesn't need US2, so Phase 4 and Phase 5 can proceed in either order after Phase 3.
- **Polish (Phase 6)** after the stories it covers.

Within each story: tests first and seen to fail, then implementation in the order listed (the dialog tasks touch one file, so they run sequentially).

## Parallel Opportunities

- Phase 2 tests: T002, T003, T004, T005 touch different files and run together.
- Phase 3: T010 (pendingTree.test.ts) alongside T011/T012 (PublishDialog.svelte.test.ts).
- Phase 5: T020 (dialogChrome.svelte.test.ts) alongside T021/T022.
- Phase 6: T025 and T026 together.

```text
# Phase 2, together:
T002 staging.test.ts   T003 stage.test.ts   T004 staging.perf.test.ts   T005 PublishDialog.svelte.test.ts
# Phase 3, together:
T010 pendingTree.test.ts   T011 → T012 PublishDialog.svelte.test.ts
```

## Implementation Strategy

- **MVP**: Phases 1–3 (US1). This is the user's main complaint: a fast, in-place toggle in one list, with failures restored.
- **Increment 2**: US2 keeps 016's cascade in the new model.
- **Increment 3**: US3's button bars and Cancel.
- After each checkpoint, run that phase's test files plus `pnpm run lint` and `pnpm run check`.
