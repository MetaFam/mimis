---

description: "Task list for Keep the Context Menu on Screen"
---

# Tasks: Keep the Context Menu on Screen

**Input**: Design documents from `specs/013-context-menu-placement/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/menu-placement.md](contracts/menu-placement.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III): every story includes test tasks written first and seen to fail.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2)
- All work is in `src/lib/components/FileBrowser.svelte` and `src/lib/components/FileBrowser.svelte.test.ts`, so almost nothing runs in parallel.

## Shared test helpers

The placement tests live in a new `describe('where the menu opens (013)')` in `src/lib/components/FileBrowser.svelte.test.ts`. They use these helpers, which T002 adds:

- `sized(width, height)`: calls `page.viewport(width, height)` from `vitest/browser`. An `afterEach` restores the size recorded from `window.innerWidth`/`innerHeight` before the first resize.
- `openAt(x, y, selector = 'nav.details li')`: renders FileBrowser with `me: '0xme'` (so all five entries can show), dispatches a Ctrl `contextmenu` at `clientX: x, clientY: y` on `selector`, waits for `menu.context` to match `:popover-open`, and returns `menu.getBoundingClientRect()`.
- `near(actual, expected)`: `expect(Math.abs(actual - expected)).toBeLessThanOrEqual(2)` (SC-002).

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run `npx vitest run --project client src/lib/components/FileBrowser.svelte.test.ts` and note any failures that predate this feature.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Anchor the menu to a point (research R2, R4, R5). The base placement must look exactly as today (SC-004) before any fallback is added.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 Add the shared helpers above, then these tests in `src/lib/components/FileBrowser.svelte.test.ts`:
  - (a) at 1200×800, `openAt(100, 100)` gives `left ≈ 100` and `top ≈ 100` (FR-001, SC-004);
  - (b) the menu is open and in place in the same task as the event, with no `requestAnimationFrame` wait before measuring (SC-003);
  - (c) with two FileBrowsers rendered at once, each `menu.context`’s `position-anchor` equals its own anchor element’s `anchor-name`, and the two names differ (R4);
  - (d) with `vi.spyOn(CSS, 'supports').mockReturnValue(false)`, `openAt(100, 100)` leaves the menu’s inline `left`/`top` at `100px`, and the anchor is not moved (FR-008).

  Run them and see (c) and (d) fail; (a) and (b) may already pass.
- [X] T003 In `src/lib/components/FileBrowser.svelte`:
  - add `const uid = $props.id()`;
  - inside `{#if !published}`, render `<span class="menu-at" aria-hidden="true" bind:this={menuAt} style:anchor-name="--menu-at-{uid}"></span>` before the `<menu>`, and give the `<menu>` `style:position-anchor="--menu-at-{uid}"`;
  - in `openMenu()`, if `CSS.supports('position-anchor', '--a')`, set `menuAt.style.left/top` to the point; else set `contextMenu.style.left/top` as today. Add one why-comment: flips mirror around an anchor, so the point must be one;
  - in the `<style>`, add `.menu-at { position: fixed; width: 0; height: 0; pointer-events: none }` and, on `menu.context`, `top: anchor(top); left: anchor(left)` after its `inset: auto`.

  Make T002 pass and keep the existing `the context menu` tests green.

**Checkpoint**: The menu opens exactly where it did, now through an anchor.

---

## Phase 3: User Story 1 - The menu opens leftward near the right edge (Priority: P1) 🎯 MVP

**Goal**: Near the right edge, the menu’s right edge sits at the point, wholly visible (FR-002).

**Independent Test**: At 1200×800, open the menu at `x = 1190`. Its right edge is about 1190, and `left ≥ 0`.

### Tests for User Story 1 ⚠️

- [X] T004 [US1] Add tests to the `where the menu opens (013)` describe in `src/lib/components/FileBrowser.svelte.test.ts`:
  - (a) at 1200×800, `openAt(1190, 100)` gives `right ≈ 1190`, `top ≈ 100`, `left ≥ 0` (contract row 2);
  - (b) the same via long press: a `pointerdown` with `pointerType: 'touch'` at `(1190, 100)`, then wait past 600 ms for the menu, then the same assertions (FR-007, acceptance 2);
  - (c) `openAt(100, 100)` after (a), in the same render, opens below-right again, so no side is remembered (Edge Cases: reopening).

  See (a) and (b) fail.

### Implementation for User Story 1

- [X] T005 [US1] In `menu.context`’s CSS in `src/lib/components/FileBrowser.svelte`, add `position-try-fallbacks: flip-inline`. Make T004 pass.

**Checkpoint**: The reported bug is fixed.

---

## Phase 4: User Story 2 - The menu opens upward near the bottom edge (Priority: P2)

**Goal**: Near the bottom edge, the menu opens above the point; near the bottom-right corner, above and to the left (FR-003, FR-004).

**Independent Test**: At 1200×800, open the menu at `(100, 790)`; its bottom edge is about 790. At `(1190, 790)` it is above-left.

### Tests for User Story 2 ⚠️

- [X] T006 [US2] Add tests to the same describe in `src/lib/components/FileBrowser.svelte.test.ts`:
  - (a) `openAt(100, 790)` gives `bottom ≈ 790`, `left ≈ 100` (contract row 3);
  - (b) `openAt(1190, 790)` gives `right ≈ 1190`, `bottom ≈ 790` (row 4);
  - (c) in both, the box is within `[0, innerWidth] × [0, innerHeight]` (SC-001).

  See them fail.

### Implementation for User Story 2

- [X] T007 [US2] Extend the fallbacks in `src/lib/components/FileBrowser.svelte` to `position-try-fallbacks: flip-inline, flip-block, flip-block flip-inline`. Make T006 pass, along with T004.

**Checkpoint**: Both edges and the corner are handled.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T008 Add tests in `src/lib/components/FileBrowser.svelte.test.ts` for FR-005:
  - with the viewport sized so the menu fits in neither direction horizontally (e.g. width = menu width + 40, measured from a first open), opening at the middle gives `left ≈ 0` and `right ≤ innerWidth`;
  - the same vertically gives `top ≈ 0` and `bottom ≤ innerHeight`.

  See them fail.
- [X] T009 In `src/lib/components/FileBrowser.svelte`, add `@position-try --pinned-block { top: 0; bottom: auto }` and append `--pinned-block` to `position-try-fallbacks` (no horizontal pin is needed: the menu’s entries wrap to fit, per T008’s narrow-window test) (research R3). Svelte scopes `@position-try` names only if they’re used in the same `<style>`; mark them `:global` if svelte-check or the build flags them. Make T008 pass.
- [X] T010 Add tests in `src/lib/components/FileBrowser.svelte.test.ts` for FR-007’s other openers, each at `(1190, 100)` on a 1200×800 viewport:
  - the listing’s background: Ctrl `contextmenu` on `nav.details` itself;
  - a Content’s row in the Contents table (screen C): render a listing that opens on C, and dispatch on a `ChoicesTable` row.

  Each gives `right ≈ 1190`.
- [ ] T011 Run `pnpm run lint && pnpm run check && pnpm test`. All must pass, apart from failures recorded in T001 and the known flaky timing and concurrency tests.
- [ ] T012 Walk through the manual steps 1–7 in `specs/013-context-menu-placement/quickstart.md` on `pnpm dev`, including Firefox or Safari if available.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup. Blocks every story: the fallbacks need the anchor.
- **US1 (Phase 3)**: after Phase 2.
- **US2 (Phase 4)**: after Phase 2. It edits the same declaration as US1, so do it after US1 to avoid conflicts.
- **Polish (Phase 5)**: T008–T009 after US2 (they extend the same fallback list). T010 after US1. T011–T012 last.

### Within Each Phase

- Tests are written and fail before implementation: T002 → T003, T004 → T005, T006 → T007, T008 → T009.

### Parallel Opportunities

- Few: every task touches the same two files. T010’s tests can be written while T008–T009 are in progress if they go in separate `it` blocks, but they still share a file, so they aren’t marked [P].

---

## Parallel Example: User Story 1

```bash
# Single file; run in order:
Task: "right-edge & long-press placement tests in src/lib/components/FileBrowser.svelte.test.ts"  # T004
Task: "position-try-fallbacks: flip-inline in src/lib/components/FileBrowser.svelte"              # T005
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. T001 baseline, then T002–T003: the anchor, with nothing visibly changed.
2. T004–T005: the right edge, the reported bug.
3. **Stop and validate**: quickstart steps 1, 4 and 5.

### Incremental Delivery

1. Foundation: the anchored menu, identical to today.
2. US1: left flip.
3. US2: up and corner flips.
4. Polish: pinning for tiny windows, the other openers, the full suite, and the manual walkthrough.

---

## Notes

- Follow the project’s style: two-space indents, `if(` with no space, parenthesised single-expression arrow bodies, and real glyphs in prose.
- Measure real layout in Chromium; don’t mock `getBoundingClientRect` (Constitution III).
- Commit only when asked.
