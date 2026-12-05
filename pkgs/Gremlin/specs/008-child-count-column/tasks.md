---
description: "Task list for Child Count Column"
---

# Tasks: Child Count Column

**Input**: Design documents from `specs/008-child-count-column/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/listing.md](contracts/listing.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story writes its tests first and sees them fail.

**Organization**: Both stories are P1. US1 adds the column, counting each child’s own links. US2 then makes the count agree with the child’s listing across mounted layers and renamed links, by switching to the batched precedence walk (R3) and sharing the uuid rule (R4). Splitting them this way lets US2’s tests fail against US1’s simpler count before US2 fixes them.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to (US1, US2)
- All paths are relative to the package root `pkgs/Gremlin/`

## Conventions for every task

- **Style:**
  - Two-space indents.
  - `if(` / `for(` / `while(` / `catch(` with no space before the parenthesis.
  - Single-expression arrow bodies are wrapped in parentheses, with the body on its own indented line.
  - `.method()` chain continuation lines aren’t indented.
  - Trailing commas on multi-line entries.
  - Real glyphs in user-facing text.
- **Imports:** `#lib/…`, with a `.js` extension for `.ts` modules.
- **Running tests:** `pnpm exec vitest run --project server <files>` or `--project client <files>`, because `pnpm run test:unit -- --run <file>` ignores the filter.
- **Graph tests:**
  - Run against JanusGraph in `transaction()` from `src/lib/server/testing.ts`, rolled back.
  - Seed with `seedUser`, `seed`/`seedTree`, `seedWide`, `link`, `mount`, `mountLink`, and `attach`, as the existing `listing.test.ts` describes do.
  - A Spot’s children come back from `listingAt()` in no fixed order, so look each one up by name and never by index.
- **Comments:** only for a non-obvious *why*. The one expected: the count groups rows per start because a layer shared by two children ranks separately for each (R3).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Know what’s already red before changing anything.

- [X] T001 Run `pnpm exec vitest run --project server src/lib/server/listing.test.ts src/lib/server/renames.test.ts`, `pnpm exec vitest run --project client`, and `pnpm run check`. Record any failures under “Notes” at the bottom of `specs/008-child-count-column/tasks.md`. Fix none of them here.

---

## Phase 2: Foundational (Blocking Prerequisites)

None. Both stories extend `listingAt()`. US1 introduces the `childCount` field, and US2 changes only how it’s computed.

---

## Phase 3: User Story 1 — See how full each folder is before opening it (Priority: P1) 🎯 MVP

**Goal**: Screen A’s table shows a “Children” column, giving each listed Spot’s number of direct children, with 0 for Spots that contain nothing.

**Independent Test**: List a Spot whose children contain 0, 1, and several Spots in the table layout, and check each row’s count. The icons layout and screens C and E are unchanged.

### Tests for User Story 1 ⚠️ (write first, see them fail)

- [X] T002 [P] [US1] In `src/lib/server/listing.test.ts`, add `describe('child counts (US1)')`, seen to fail. Each case calls `listingAt()` and finds children by name.
  - **Direct children:** a tree `{ a: { docs: { x: {}, y: {}, z: {} }, hat: {} } }` listed at `['a']` gives `docs` 3 and `hat` 0.
  - **Direct only (FR-003):** `docs` holding `x` with `x` holding `deep` still gives `docs` 3, not 4.
  - **Contents only (FR-004):** a Spot holding Contents (`attach`) and no Spots gives 0, while its `contents` is non-empty.
  - **Link mounts:** a `MOUNT` link with a `path` under the child (`mountLink`) counts as one child.
  - **Moved links:** a child whose link has moved (as the moved-link tests in `mounted links (FR-012, FR-013)` set up) counts as a child.
  - **Unicode:** children named `帽子 🎩` and `café` each count once.
  - **Root:** listing `[]` gives counts for the root’s children too.
  - **Agreement:** for each case, every child’s `childCount` equals `(await listingAt({ …, path: [...path, child.name] })).children.length`. Write this as a shared `agrees(path)` helper; US2 reuses it.
- [X] T003 [P] [US1] In `src/lib/components/FileBrowser.svelte.test.ts`, add `describe('the Children column (US1, FR-001, FR-005, FR-006)')`, seen to fail. Give each listing fixture’s children a `childCount`.
  - **Header (table layout):** reads, in order, `['Icon', 'Name', 'Type', 'Choices', 'Children', 'Size']`. Read the text of the `th` cells, where the icon header is visually hidden.
  - **Cells:** read `childCount` for each row, including `0`. Update the existing table test that reads `[['docs', 'folder', '0', ''], …]` to include the new column.
  - **Alignment:** the Children cell has class `count`.
  - **Icons layout:** no element reads “Children”.
  - **Screen C:** `.alternatives` has no “Children” header (FR-006).

### Implementation for User Story 1

- [X] T004 [US1] In `src/lib/server/listing.ts`:
  - Make `Listing` generic, `Listing<C extends Child = Child>`, with `children: Array<C>`.
  - Add `export interface Listed extends Child { childCount: number }`.
  - `listingAt()` returns `Listing<Listed>`.
  - In `src/lib/remotes/listing.remote.ts`, export `Listed as Child` and `Listing<Listed> as Listing`, so the client’s `Child` and `Listing` carry `childCount` (contracts/listing.md). `assembleListing()` and `fsEntries.ts` keep the plain `Child`.
- [X] T005 [US1] In `listingAt()` in `src/lib/server/listing.ts`, after `assembleListing()`:
  - Run one traversal over every child’s `ids` that projects `id` and `names` as `__.outE('CONTAINS', 'MOUNT').has('path').values('path').fold()`.
  - For each child, `childCount` is the size of the union of its ids’ names.
  - If there are no children, skip the traversal.
  - Make T002 pass.
- [X] T006 [US1] In `src/lib/components/FileBrowser.svelte`, screen A’s table:
  - Add `<th scope="col">Children</th>` after “Choices”.
  - Add `<td class="count">{childCount}</td>` after the Choices cell, destructuring `childCount` from the tile.
  - Pass `childCount` through `tileFor()` from the `Child`.
  - Make T003 pass.
- [X] T007 [US1] Give every `Child` fixture typed from `#lib/remotes/listing.remote.js` a `childCount`, until `pnpm run check` has no new errors:
  - `src/lib/views.test.ts`
  - `src/lib/components/FileView.svelte.test.ts`
  - `src/routes/[...path]/page.svelte.test.ts`
  - the rest of `src/lib/components/FileBrowser.svelte.test.ts`

**Checkpoint**: The table shows a correct Children count for Spots in one layer. US1 is shippable.

---

## Phase 4: User Story 2 — The count agrees with what opening the Spot shows (Priority: P1)

**Goal**: A row’s count always equals the number of entries the Spot’s own listing shows, across mounted layers, same-named Spots, and renamed links (FR-002, SC-001).

**Independent Test**: For each row, open the Spot and compare its number of listed entries with the row’s count, in trees with mounted layers and renamed links.

### Tests for User Story 2 ⚠️ (write first, see them fail)

- [X] T008 [US2] In `src/lib/server/listing.test.ts`, add `describe('child counts across layers (US2)')`, using T002’s `agrees(path)` plus an explicit expected count in each case. These are seen to fail against T005.
  - **Mounted layer (US2-1):** the listed child `docs` mounts a layer (a `MOUNT` without `path`) holding `p` and `q`, and holds `x` itself. It gives 3.
  - **Shared name (US2-1, US2-2):** `docs` exists in the user’s tree (holding `x`, `y`) and in a layer mounted at the parent (holding `y`, `z`). It gives 3, with `y` once.
  - **Renamed link (FR-013 of spec 005):**
    - The child’s own tree holds a link of uuid U named `new`.
    - Its mounted layer holds U named `old`.
    - It gives 1: the higher layer’s name wins, and `old` isn’t listed.
  - **Shadowing by a sibling’s name:** a lower layer holds U named `x`, and the child’s higher layer holds `x` (another link) and U named `y`. It gives 2.
  - **Mount cycle:** the child mounts a layer that mounts the child back. The count is finite and agrees.
  - **Depth:** mounts nested to `maxDepth` agree, and one past it doesn’t count.
  - **Layer under the parent:** a child reached only through a layer mounted at the listed path is counted by its own listing’s rules.

### Implementation for User Story 2

- [X] T009 [US2] Refactor `src/lib/server/listing.ts` without changing behaviour (R4):
  - Extract `visibleLinks()`’s precedence loop into a helper that, given layers in precedence order and each one’s links, yields the links whose uuid no higher layer showed. It keeps throwing on a link that is both a link and a layer, and on a uuid mounted twice.
  - Extract `layerRows()`’s re-keying of rows after their start into a helper.
  - `visibleLinks()` and `layerRows()` use the helpers.
  - `listing.test.ts`, `renames.test.ts`, `ranking.test.ts`, and `fsEntries.test.ts` stay green.
- [X] T010 [US2] Replace T005’s count in `listingAt()` with the batched walk (R3):
  - **Starts:** build each child’s starts from the visible links (`id`, `key: [...layer.key, SEGMENT]`, `own: layer.own && label === 'CONTAINS'`). This needs the layer’s key and the link’s label alongside each visible link.
  - **Traversal:** `withMounts()` from all starts at once, projecting `start`, `id`, `precedence()` key, and `links` as `{ uuid: values('uuid').fold(), name: path }` for `outE('CONTAINS', 'MOUNT').has('path')`.
  - **Re-key** the rows with T009’s helper.
  - **Count:** per child, take the rows whose start is one of its starts, sort and dedupe them as `layersOf()` does, apply T009’s uuid helper, and count the distinct names.
  - Make T008 pass, with T002 still green.

**Checkpoint**: Counts agree with child listings in every layered case. Both stories are complete.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T011 [P] Create `src/lib/server/listing.perf.test.ts` (SC-003, R5) in the style of `publish.perf.test.ts`:
  - **Seed:** with `seedWide`, seed 100 listed Spots containing 10 each, and one containing 1,000.
  - **Baseline:** `assembleListing(await layerRows({ source, starts: await resolveSpots(…) }))`.
  - **Measure:** best of 3 timings each.
  - **Assert:** `listingAt()`’s time is at most the baseline plus 100 ms.
- [X] T012 If T011 fails, add R5’s fallback in `src/lib/server/listing.ts`: a child whose name merges a single Spot with no mounted layers is counted with an in-graph `count()` of its distinct link names. Keep the batched walk for the rest. Re-run T002, T008, and T011. If T011 passes, record “not needed” under Notes and skip this task.
- [X] T013 Run `pnpm run lint`, `pnpm run check`, and `pnpm exec vitest run --project server` and `--project client`. Fix anything this feature introduced, and record the results under Notes against T001’s baseline.
- [ ] T014 Walk through `quickstart.md` “Manual” steps 1–5 in `pnpm dev`, and record the result under Notes.

---

## Dependencies & Execution Order

- **Setup (T001)** → US1 → US2 → Polish.
- **US1:** T002 and T003 in parallel, then T004 → T005 (server) and T006 (UI), then T007.
- **US2** depends on US1 (it replaces T005’s computation and reuses T002’s helper). T008 → T009 → T010.
- **Polish:** T011 needs T010. T012 is only needed if T011 fails. Then T013, then T014.

## Parallel Example

```text
# US1 tests, different files:
T002 src/lib/server/listing.test.ts
T003 src/lib/components/FileBrowser.svelte.test.ts

# After T004, server & UI in parallel:
T005 src/lib/server/listing.ts
T006 src/lib/components/FileBrowser.svelte
```

## Implementation Strategy

1. **MVP:** T001–T007. The column shows correct counts for single-layer trees.
2. **Agreement:** T008–T010. The counts match listings across layers and renames.
3. **Polish:** T011–T014. Performance is checked and the fallback added only if the measurement asks for it; then the full validation.

## Notes

- **T001 baseline (2026-12-01):** everything green. The listing and renames tests passed 76/76, the client tests 189/189, and `pnpm run check` showed 0 errors with 3 existing warnings (`log` captured once and two unused CSS selectors).
- **T008:**
  - The shared-name and layer-under-the-parent cases passed against T005’s count before T010. A union of the children’s own link names already handles them, so they serve as regression guards.
  - The other five failed as planned: the mounted layer, the renamed link, the rename onto a sibling’s name, the cycle, and depth.
- **T010:** each `VisibleLink` gains `located`, the `Located` a step to its target would give. `childrenOf()` projects the edge’s `label` for its `own`.
- **T011 result:** listing 101 Spots (100 with 10 children each, and one with 1,000) took 21 ms without counts and 80 ms with them, best of 3 each: +59 ms, within SC-003’s 100 ms.
- **T012:** not needed, since T011 passed.
- **T013 result:**
  - `pnpm run lint` is clean.
  - `pnpm run check` shows 0 errors and the same 3 warnings.
  - Server tests: 639/639, across 38 files.
  - Client tests: 192/192, across 9 files.
- **T014** is open: the manual walk-through needs `pnpm dev` and a browser.
