---

description: "Task list for Drag a Spot’s Own Content to Another Spot"
---

# Tasks: Drag a Spot’s Own Content to Another Spot

**Input**: Design documents from `specs/012-own-content-drag/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/drag-and-move.md](contracts/drag-and-move.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III): every story includes test tasks written first and seen to fail.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Paths are relative to the repository root (`pkgs/Gremlin`); tests sit beside their sources.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm a green baseline before changing behaviour.

- [X] T001 Run `pnpm run lint && pnpm run check && pnpm test` and note any failures that predate this feature, so they aren’t mistaken for regressions (see [quickstart.md](quickstart.md))

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Drags must report the element carrying `data-kind`/`data-id`/`data-from`, not the descendant the pointer was on (research R1). This affects every table-row drag, Spot or Content.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 Add a test in `src/lib/drops.svelte.test.ts`: register `source` on an `<tr>` with `data-kind="spot"`, `data-id="5"`, `data-from="4"` and a child `<a>`, then dispatch `dragstart` from the `<a>` (bubbling) and `drop` on a target at `/a/b`. Expect `moveSpot` to be called with `{ what: 5, from: 4, to: 3 }`. Run it and see it fail.
- [X] T003 In `source()` in `src/lib/index.ts`, record `evt.currentTarget` instead of `evt.target` as `drug` (one-line why-comment: a drag starting on a row’s link must still read the row). Run T002 and see it pass.

**Checkpoint**: Spot rows dragged by their name move; user stories can begin.

---

## Phase 3: User Story 1 - Move the shown Content out of `⨷` onto another Spot (Priority: P1) 🎯 MVP

**Goal**: The `⨷` entry, in both layouts, drags its best Content to a child or a breadcrumb without error. Dropping it on its own Spot does nothing.

**Independent Test**: Open `art` (children `sketches`, `prints`; one image Content), drag `⨷` onto `prints` in the table layout. No error; `prints` holds the image; `art` shows no `⨷`.

### Tests for User Story 1 ⚠️

> Write these tests FIRST and see them FAIL before implementation.

- [X] T004 [P] [US1] Add tests in `src/lib/server/listing.test.ts` (real JanusGraph, rolled-back tx) that `listingAt()` returns `own`: (a) the user’s Spot id for a path in their own tree; (b) that same id when a layer is mounted into it, while `contents[0].spot` is the mounted layer’s id when that layer’s Content ranks first; (c) `null` for a path reached through a mounted link into another author’s tree; (d) the root’s id at the empty path `[]`.
- [X] T005 [P] [US1] Add tests in `src/lib/server/published.test.ts` that a published listing has `own: null`.
- [X] T006 [P] [US1] In `src/lib/components/FileBrowser.svelte.test.ts`, replace `keeps ⨷ from being dragged as a Spot (FR-008)` with tests that, for a listing whose `own` equals `contents[0].spot`:
  - (a) in the table layout, the `⨷` `<tr>` has `draggable="true"`, `data-kind="content"`, `data-id` = the best Content’s id and `data-from` = its `spot`;
  - (b) in the icons layout, the `⨷` tile’s `<img>` has the same attributes;
  - (c) no element of `⨷` ever has `data-kind="spot"`;
  - (d) when `contents[0].spot !== own` (best Content from a mounted layer), no element of `⨷` is draggable or has `data-kind`, and clicking it still opens screen B;
  - (e) in a published view, `⨷` is not draggable;
  - (f) a child literally named `⨷` still carries `data-kind="spot"`.

  Add `own` to every Listing fixture in this file and in `src/lib/components/FileView.svelte.test.ts`.
- [X] T007 [P] [US1] Add tests in `src/lib/drops.svelte.test.ts`:
  - (a) an element with `data-kind="content"`, `data-id="7"`, `data-from="4"` dropped on a target at `/a/b` (spotId mocked to 3) calls `moveContent` with `{ what: 7, from: 4, to: 3 }` and refreshes both `/a` and `/a/b`;
  - (b) the same drag dropped on a target with `moves: false` calls neither `spotId` nor `moveContent`;
  - (c) when `spotId` resolves to `from` (4), neither `moveContent` nor `moveSpot` is called, no error is thrown, and nothing is refreshed (FR-006);
  - (d) the same no-op holds for a `data-kind="spot"` drag whose `from` equals the target’s Spot.

  Mock `moveContent` with a `vi.hoisted` spy as `moveSpot` is.

### Implementation for User Story 1

- [X] T008 [US1] In `src/lib/server/listing.ts`, add `own: Id | null` to `Listing` (doc: the user’s own Spot among `layers`) and set it in `assembleListing()` from `layersOf(rows)`: the first layer with `own` true, else `null`. Make T004 pass.
- [X] T009 [US1] In `src/lib/server/published.ts` (the Listing built near `layers: [spot.uuid]`), set `own: null`. Make T005 pass and run `pnpm run check`.
- [X] T010 [US1] In `src/lib/components/FileBrowser.svelte`:
  - change `tileFor`/`ownTile`’s `drag` to `{ kind: 'spot' | 'content', id, from } | null`, with `kind: 'spot'` for children;
  - make `ownTile(contents)` take the listing’s `own` and return `drag: { kind: 'content', id: best.id, from: best.spot }` when `!published && best.spot === own`, else `null`;
  - in both the table `<tr>` and the icons `<img>`, render `data-kind={drag?.kind}` in place of the hard-coded `'spot'`;
  - update the `dragAs` doc comment (“if it’s a Spot” → “if it can be moved”).

  Make T006 pass.
- [X] T011 [US1] In `target()`’s `onDrop` in `src/lib/index.ts`, after resolving `to`, return without moving or refreshing when `to === from`, for both kinds. Make T007 pass.

**Checkpoint**: `⨷` moves its best Content in both layouts and onto breadcrumbs (Breadcrumbs.svelte already uses `dropGenerator().target`). Moves still rank the Content last until US2.

---

## Phase 4: User Story 2 - The incoming Content takes first place (Priority: P1)

**Goal**: Every Content move, from `⨷` or screen B, puts the moved Content first in the destination’s ranking. The rest keep their order (clarification Q1, research R3).

**Independent Test**: Move `a.png` onto `prints` holding `p1.jpg`, `p2.jpg`; `holdingsOf(prints)` ranks `a.png`, `p1.jpg`, `p2.jpg`.

### Tests for User Story 2 ⚠️

- [X] T012 [P] [US2] In the `hold & release` describe of `src/lib/server/edits.test.ts`, add tests (real JanusGraph, rolled-back tx) for `hold({ …, first: true })`:
  - (a) into an empty Spot: the new `AS` has no `after`;
  - (b) into a Spot holding one Content `H`: the new edge has no `after`, `H`’s edge has `after` = the new Content’s uuid, and `holdingsOf` ranks `[new, H]`;
  - (c) into a Spot holding `H`, `I`, `J`: ranks `[new, H, I, J]`, and only `H`’s `after` changed;
  - (d) without `first`, it still appends last, as before.
- [X] T013 [P] [US2] In the `relinkContent` describe of `src/lib/server/moves.test.ts`:
  - replace `ranks it last beside a Content of its type (FR-020)` with `ranks it first beside a Content of its type`, expecting `[content, there]`;
  - add a case with two Contents already there, expecting `[content, first, second]`;
  - keep the existing relink test (the source keeps `[next, last]`, with `next` as head);
  - add a case where the destination’s own head is a proxy `P` of a lower layer’s `X`: after the move, `holdingsOf(to)` ranks `[content, P]`, and `stack()` of the destination’s layers (own `[content, P]` over `[Y, X, Z]`) gives `[Y, content, P, Z]` (research R3, spec Assumptions).

### Implementation for User Story 2

- [X] T014 [US2] In `hold()` in `src/lib/server/edits.ts`, add `first?: boolean`. When it is set:
  - add the edge with no `after`;
  - then, if the Spot had a head, set the head’s `AS` `after` to the moved Content’s uuid, read with `source.V(content).values('uuid')`.

  Update its doc comment (“to the end of” → “to the start, if `first`, or the end of”). Make T012 pass.
- [X] T015 [US2] In `relinkContent()` in `src/lib/server/moves.ts`, pass `first: true` to `hold()` and update its doc comment (“to the end of `to`’s” → “to the start of `to`’s”). Make T013 pass.

**Checkpoint**: Moves from `⨷` and from screen B both rank first. US1 and US2 together satisfy the reported bug and request.

---

## Phase 5: User Story 3 - Clear messages for drags that can’t move (Priority: P3)

**Goal**: A drop that fails leaves everything unchanged and tells the user why, on the page (FR-009, research R5). Today drop errors are unhandled rejections that never reach the screen.

**Independent Test**: Drop an element with no `data-*` on an entry; the page’s error message reads “This can’t be dropped here.” Then drop a Spot onto a child already holding that name; the page shows the server’s `409` reason.

### Tests for User Story 3 ⚠️

- [X] T016 [P] [US3] In `src/lib/drops.svelte.test.ts`, add tests for a `dropGenerator({ …, onerror })` target, with `onerror` a spy:
  - (a) a drop with no registered drag source calls `onerror('This can’t be dropped here.')` and none of `spotId`, `moveSpot`, `moveContent`;
  - (b) the same for an element whose `data-kind` is `link`, and for one whose `data-id` isn’t a number;
  - (c) when `moveContent` rejects with an HTTP error (`error(403, 'Not yours.')` from `@sveltejs/kit`), `onerror` gets `Not yours.` and nothing is refreshed;
  - (d) when it rejects with a plain `Error('boom')`, `onerror` gets `boom`;
  - (e) a file drop whose `addFiles` rejects reports through `onerror` too;
  - (f) without `onerror`, the drop’s promise rejects, as before. To test this, make the handler reachable, e.g. export the inner `onDrop` factory or dispatch and await `vi.waitFor` on a `window` `unhandledrejection` spy. Pick one and use it for (f) only.
- [X] T017 [P] [US3] In `src/lib/components/FileBrowser.svelte.test.ts`, add a test that FileBrowser’s `onerror` prop receives `This can’t be dropped here.` when an unidentified element is dropped on a child entry (table layout) and on the listing’s background.

### Implementation for User Story 3

- [X] T018 [US3] In `dropGenerator()` in `src/lib/index.ts`:
  - add `onerror?: (msg: string) => void` to its options;
  - wrap `onDrop`’s body after `preventDefault`/`stopPropagation` in `try`/`catch`; report `isHttpError(err) ? err.body.message : (err as Error).message` through `onerror`, or rethrow if none was given;
  - change the fallback message to `This can’t be dropped here.`

  Make T016 pass.
- [X] T019 [US3] Pass `onerror` into every `dropGenerator` call:
  - in `src/lib/components/FileBrowser.svelte`, the page-level `dropped` and the per-entry ones in both layouts;
  - in `src/lib/components/Breadcrumbs.svelte`, its crumb targets.

  Both components already take an `onerror` prop. Make T017 pass.

**Checkpoint**: All stories done.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T020 [P] Update the Notes in `specs/012-own-content-drag/checklists/requirements.md`, which still say first place applies only to `⨷` drags (superseded by clarification Q1).
- [X] T021 [P] Add a note under spec 004’s FR-020 in `specs/004-candidate-contents/spec.md` and spec 009’s FR-008 in `specs/009-own-content-entry/spec.md` that spec 012 supersedes or revises them.
- [X] T022 Run `pnpm run lint && pnpm run check && pnpm test`. All must pass, apart from failures recorded in T001.
- [ ] T023 Walk through the manual steps 1–8 in `specs/012-own-content-drag/quickstart.md` on `pnpm dev`, in both layouts.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup. Blocks US1’s table-row drags (T006 (a) and quickstart step 5 rely on it).
- **US1 (Phase 3)**: after Phase 2.
- **US2 (Phase 4)**: after Phase 2. Server-only, so independent of US1 and can run in parallel with it.
- **US3 (Phase 5)**: after Phase 2. Touches `src/lib/index.ts`, `src/lib/drops.svelte.test.ts`, and `FileBrowser.svelte` like T007, T010, and T011, so do it after US1 to avoid edit conflicts.
- **Polish (Phase 6)**: after all stories.

### Within Each User Story

- Tests are written and fail before implementation.
- US1: T008 → T009 (type must exist before `published.ts` compiles) → T010 (needs `own` on the listing) → T011.
- US2: T014 → T015.
- US3: T018 → T019.

### Parallel Opportunities

- T004, T005, T006, T007 (different files) in parallel.
- All of US2 (T012–T015) in parallel with US1 implementation, as it touches only `edits.ts`, `moves.ts`, and their tests.
- T016 and T017 in parallel.
- T020 and T021 in parallel.

---

## Parallel Example: User Story 1

```bash
# Write US1’s failing tests together:
Task: "Listing.own tests in src/lib/server/listing.test.ts"           # T004
Task: "published listing own: null in src/lib/server/published.test.ts" # T005
Task: "⨷ drag attributes in src/lib/components/FileBrowser.svelte.test.ts" # T006
Task: "content drops & same-Spot no-op in src/lib/drops.svelte.test.ts"   # T007

# Meanwhile, US2 on the server:
Task: "hold({ first }) tests in src/lib/server/edits.test.ts"   # T012
Task: "relinkContent first-place tests in src/lib/server/moves.test.ts" # T013
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 and Phase 2: baseline, then the `currentTarget` fix.
2. Phase 3 (US1): `⨷` drags without error.
3. **Stop and validate**: quickstart steps 1–6. Order is still last at this point.

### Incremental Delivery

1. Setup + Foundational: Spot rows dragged by name already work.
2. US1: the reported bug is fixed.
3. US2: the requested first-place ranking, for every Content move.
4. US3: drop failures shown on the page, with plain reasons.
5. Polish: cross-spec notes and the full quickstart.

---

## Notes

- [P] tasks = different files, no dependencies on incomplete tasks.
- Follow the project’s style: two-space indents, `if(`/`catch(` without a space, parenthesised single-expression arrow bodies, unindented `.method()` chains, and real glyphs (`…`, `’`) in messages.
- Graph tests use a real JanusGraph in a rolled-back transaction (Constitution III).
- Commit after each phase or logical group, only when asked.
