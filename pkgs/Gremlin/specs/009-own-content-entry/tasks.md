---
description: "Task list for Own Content Entry"
---

# Tasks: Own Content Entry

**Input**: Design documents from `specs/009-own-content-entry/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/ui.md](contracts/ui.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story writes its tests first and sees them fail.

**Organization**: US1 shows the `⨷` entry. US2 makes it open B through `?best`. US3 places drops on any entry by name. Each one can be tested on its own. US2 and US3 build on US1’s tile.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to (US1–US3)
- All paths are relative to the package root `pkgs/Gremlin/`

## Conventions for every task

- **Style:**
  - Two-space indents.
  - `if(` / `for(` with no space before the parenthesis.
  - Single-expression arrow bodies wrapped in parentheses, with the body on its own indented line.
  - Chain continuation lines aren’t indented.
  - Trailing commas.
  - Real glyphs.
- **Imports:** `#lib/…`, with a `.js` extension for `.ts` modules.
- **Running tests:** `pnpm exec vitest run --project server <files>` or `--project client <files>`.
- **`FileBrowser.svelte.test.ts`:**
  - It mocks `listing` (give children a `childCount`), `addFiles`, and the remotes.
  - It records every `dropGenerator` call’s options in `drops`.
  - Find screens by `data-screen`.
- **Comments:** only for a non-obvious *why*. The expected one: `⨷`’s `{#each}` key is `''` because children are keyed by name, and one may be named `⨷` (R5).

---

## Phase 1: Setup

- [X] T001 Run `pnpm exec vitest run --project server src/lib/views.test.ts src/lib/index.test.ts`, `pnpm exec vitest run --project client`, and `pnpm run check`. Record any failures under “Notes” at the bottom of `specs/009-own-content-entry/tasks.md`, and fix none of them.

---

## Phase 2: Foundational

None. US1’s tile is the base the other stories extend.

---

## Phase 3: User Story 1 — See a folder’s own Contents among its children (Priority: P1) 🎯 MVP

**Goal**: Screen A lists `⨷` first, in both layouts, when the Spot has children and Contents (FR-001–FR-004, FR-008, FR-009).

**Independent Test**: Render a Spot with two children and two Contents in each layout, and check that `⨷` comes first with the best Content and a choice count of 2.

### Tests for User Story 1 ⚠️ (write first, see them fail)

- [X] T002 [US1] In `src/lib/components/FileBrowser.svelte.test.ts`, add `describe('the own-Contents entry (US1)')`, seen to fail. Use a listing at `['art']` whose `contents` are `[picture('a1'), picture('a2')]` and whose children are `sketches` and `prints`.
  - **Icons layout:** the first `[data-screen="A"] > li` has class `own`. Its link text is `⨷`, with `title` and `aria-label` “Its own Contents”. Its `img` `src` contains `bafya1`, and its `b.choices` reads `2`. Then come `sketches` and `prints`.
  - **Table layout:** the first `tbody tr` has class `own`, and its cells after the icon read `['⨷', 'image/png', '2', '', <size of a1>]`.
  - **Absence (FR-004):**
    - no `.own` with children and no Contents;
    - with Contents and no children, `data-screen="B"` shows, and there is no `.own`.
  - **Not a Spot (FR-008):** the `.own` entry and its `img` have no `draggable="true"` and no `data-kind`.
  - **A child named `⨷` (FR-009):** with a child named `⨷` as well, both entries render, the `.own` one first, with no error.
  - **Root:** at path `[]`, with Contents and children, `.own` comes first.
  - **No inline display:** a best Content of type `application/pdf` shows its type’s icon (`alt` is its glyph), as a child’s tile does.
  - **Contents from a mounted layer (US1-5):** a listing whose `layers` are `[1, 9]` and whose only Contents come from layer 9 (`spot: 9`) still lists `⨷` first.

### Implementation for User Story 1

- [X] T003 [US1] In `src/lib/components/FileBrowser.svelte`:
  - Build the `⨷` tile from `here.contents` when `here.children.length > 0 && here.contents.length > 0`, and put it before the children’s tiles. Its fields are as in data-model.md: `own: true`, name `⨷`, the best Content’s `src`/`alt`/`type`/`size`, and `choices`.
  - Share the icon and preview computation with `tileFor()`; don’t copy it.
  - Render it in both layouts with class `own`, the link `title`/`aria-label` “Its own Contents”, and the `{#each}` key `''`.
  - Leave out `use:dropSource`, `draggable`, and `data-*`.
  - Leave its table Children cell empty.
  - For now, its link may point at the listed path. US2 sets its address and click.
  - Make T002 pass.

**Checkpoint**: `⨷` shows correctly. US1 is shippable, with clicking it handled next.

---

## Phase 4: User Story 2 — Open the Contents from the entry (Priority: P1)

**Goal**: Clicking `⨷` shows B at `?best`, and Ctrl+click offers Contents and Versions only (FR-005, FR-006).

**Independent Test**: Click `⨷`: B shows the best Content at the same path, and clicking it there shows C.

### Tests for User Story 2 ⚠️ (write first, see them fail)

- [X] T004 [P] [US2] In `src/lib/views.test.ts`, seen to fail:
  - **Round-trip:** `{ screen: 'best' }` ↔ `'?best'`.
  - **Precedence:** `?contents&best` gives `contents`; `?content=u&best` gives `content`; `?best` alone gives `best`.
  - **`screenOf`:**
    - `best` with Contents and children gives `{ screen: 'B', content: contents[0] }`;
    - `best` with Contents and no children gives the same;
    - `best` with no Contents gives `{ screen: 'A' }`.
- [X] T005 [P] [US2] In `src/lib/components/FileBrowser.svelte.test.ts`, add `describe('opening the own-Contents entry (US2)')`, seen to fail:
  - **Address:** `⨷`’s link `href` ends `/art/?best`.
  - **Click:** a plain click shows `data-screen="B"` with `bafya1`, and the `path` prop stays `['art']`.
  - **From B:** clicking the Content there shows `data-screen="C"`.
  - **`?best` given:** rendering with `view: { screen: 'best' }` shows B straight away.
  - **Menu (FR-006):** Ctrl+click on `⨷` opens the menu with “Contents” and “Versions”, and no “Rename”, “Resolve move”, or “Delete”.
- [X] T006 [P] [US2] In `src/routes/[...path]/page.svelte.test.ts`, under the address tests, seen to fail (FR-005):
  - **Load:** the page at `/art/?best` shows `data-screen="B"`.
  - **Back:** an `afterNavigate` to `/art/` with no query shows `data-screen="A"` with `.own` first.
  - **Forward:** an `afterNavigate` back to `?best` shows B again.

### Implementation for User Story 2

- [X] T007 [US2] In `src/lib/views.ts`:
  - Add `{ screen: 'best' }` to `View`, and export `BEST`.
  - `viewOf` reads `?best` below `contents`; `queryOf` writes `'?best'`.
  - `screenOf` maps `best` to B with `contents[0]`, or A when there are none.
  - Make T004 pass.
- [X] T008 [US2] In `src/lib/components/FileBrowser.svelte`, set `⨷`’s link:
  - `href={addressOf(BEST)}`;
  - `onclick={navigateOnClick({ target: path, set: () => view = BEST, menu })}`, with `{...menuOn(menu)}` on its `li`/`tr`;
  - `menu = menuFor({ target: path, contents: true, content: best })`.
  - Make T005 and T006 pass.

**Checkpoint**: `⨷` opens the Spot’s best Content, and its menu reaches C and E.

---

## Phase 5: User Story 3 — Drop files on any entry, by name (Priority: P2)

**Goal**: Drops on any entry, in either layout, follow FR-007/FR-011, and `⨷` moves no dragged Spot (FR-008).

**Independent Test**: Drop `prints.jpg`, `jpg.jpg`, and `cover.jpg` on the child `prints`. The first two go onto `prints` as new Contents ranked last, and the third goes to `prints/cover`.

### Tests for User Story 3 ⚠️ (write first, see them fail)

- [X] T009 [P] [US3] In `src/lib/index.test.ts`, add `describe('landsOn (FR-007)')` for a new pure `landsOn(fileName, named)`, seen to fail. It is true when the file goes onto the entry’s Spot.

  | File | Named | Lands on the Spot? |
  | ---- | ----- | ------------------ |
  | `'png.png'` | `'prints'` | true |
  | `'prints.jpg'` | `'prints'` | true |
  | `'cover.jpg'` | `'prints'` | false |
  | `'Prints.jpg'` | `'prints'` | false |
  | `'my.photo.jpg'` | `'my.photo'` | true |
  | `'my.photo.jpg'` | `'my'` | false |
  | `'README'` | `'README'` | true |
  | `'帽子 🎩.png'` | `'帽子 🎩'` | true |
  | `'x.png'` | `null` (the root) | false |
  | `'png.png'` | `null` | true |

  In the same file:
  - **`describe('placeFile (FR-007)')`** for a new pure `placeFile(placement, fileName, named)` that returns the `{ onto, alternative }` passed to `addFiles` for a top-level file:
    - `'nest'` gives `{ onto: false, alternative: false }`, whatever the name;
    - `'alternative'` gives `{ onto: true, alternative: true }`, whatever the name;
    - `'entry'` with a matching name (`prints.jpg`/`prints`, `png.png`) gives `{ onto: true, alternative: true }`;
    - `'entry'` with another name (`cover.jpg`/`prints`) gives `{ onto: false, alternative: false }`.
  - **C1, `describe('dropGenerator moves (FR-008)')`:** a drop that carries no files, with a dragged Spot as the drag source, on a target made with `moves: false`, calls no move remote and throws nothing. With `moves` left at its default, it still calls the move, as today.
    - Mock the move remote that `src/lib/index.ts` imports.
    - Build the drop as a `DragEvent` with an empty `DataTransfer`, after a `dragstart` on an element with `data-kind="spot"`, `data-id`, and `data-from`.
    - If this needs the DOM, put it in a new `src/lib/drops.svelte.test.ts` in the client project instead.
- [X] T010 [P] [US3] In `src/lib/components/FileBrowser.svelte.test.ts`, rewrite `describe('where dropped files go …')` against the recorded `drops` options, seen to fail:
  - **Children:** each child’s entry, in each layout, has `placement()` `'entry'`, `named` equal to its name, and `moves` not `false`, at path `[...path, name]`.
  - **`⨷` at `['art']`:** path `['art']`, `placement()` `'entry'`, `named: 'art'`, `moves: false`.
  - **`⨷` at the root:** `named: null`.
  - **Background:** still `'nest'` on A and `'alternative'` on C.
  - Replace the old “versions a file’s tile” expectations.

### Implementation for User Story 3

- [X] T011 [US3] In `src/lib/index.ts`:
  - `Placement` becomes `'nest' | 'alternative' | 'entry'`, dropping `version`, and its doc comment is updated to FR-007.
  - Export `landsOn(fileName, named)`, using `splitName()` from `#lib/mimetypes.js`: `title === ext || title === named`.
  - Export `placeFile(placement, fileName, named)`, which returns `{ onto, alternative }`:
    - `nest` gives both `false`;
    - `alternative` gives both `true`;
    - `entry` gives both `landsOn(fileName, named)`.
  - `dropGenerator()` takes `named?: string | null` and `moves = true`.
    - Its top-level files pass `placeFile(placed, file.name, named)` to `addFiles`. Nested files pass `{ onto: false, alternative: false }`, as now.
    - With `moves: false`, a drop carrying no files returns before any move.
  - Make T009 pass.
- [X] T012 [US3] In `src/lib/components/FileBrowser.svelte`:
  - Remove `placement` from `tileFor()`, and the comment “A file dropped on a file’s tile is its new version.”
  - Each child’s `dropGenerator` gets `placement: () => 'entry'` and `named: name`.
  - `⨷`’s target is `dropGenerator({ path: () => path, log, placement: () => 'entry', named: path.at(-1) ?? null, moves: false })`.
  - Drop the now-unused `Placement` import if nothing else needs it.
  - Make T010 pass.

**Checkpoint**: All three stories work.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T013 [P] Bring the earlier specs into line:
  - **`specs/008-child-count-column/spec.md`:** reword FR-002 so the count is of the child Spots its listing shows, excluding `⨷` (spec 009 FR-010).
  - **`specs/004-candidate-contents/spec.md`:** note under FR-018 that spec 009 FR-007/FR-011 replace its tile rule.
  - **`specs/007-file-view-screens/spec.md`:** note under FR-018 that only drops on screen A’s background nest, and that drops on its entries follow spec 009 FR-007.
- [X] T014 Run `pnpm run lint`, `pnpm run check`, `pnpm exec vitest run --project server`, and `pnpm exec vitest run --project client`. Fix anything this feature introduced, and record the results under Notes against T001.
  - Also record SC-003 under Notes: the `⨷` entry is built from the listing already loaded and makes no request, so a listing shows no later than before. There’s nothing to measure beyond rendering one more tile.
- [ ] T015 Walk through `quickstart.md` “Manual” steps 1–5 in `pnpm dev`, and record the result under Notes.

---

## Dependencies & Execution Order

- **Setup (T001)** → US1 → US2 → US3 → Polish.
- **US1:** T002 → T003.
- **US2:** T004, T005, and T006 in parallel (different files), then T007 → T008. T008 needs T003’s tile.
- **US3:** T009 and T010 in parallel, then T011 → T012. T012 needs T003’s tile.
- **Polish:** T013 can run any time. T014 comes after every story, then T015.

## Parallel Example

```text
# US2 tests:
T004 src/lib/views.test.ts
T005 src/lib/components/FileBrowser.svelte.test.ts
T006 src/routes/[...path]/page.svelte.test.ts

# US3 tests:
T009 src/lib/index.test.ts
T010 src/lib/components/FileBrowser.svelte.test.ts
```

## Implementation Strategy

1. **MVP:** T001–T003. `⨷` is visible.
2. **Usable:** T004–T008. `⨷` opens B and has its menu.
3. **Complete:** T009–T012, the drop rule for every entry.
4. **Polish:** T013–T015.

## Notes

- **T001 baseline (2026-12-05):** everything green. The views and index tests passed 37/37, the client tests 192/192, and `pnpm run check` showed 0 errors with 3 existing warnings.
- **T002:** the two absence checks (FR-004) passed before T003, so they act as guards. The other seven failed as planned.
- **T003:** the preview and icon logic moved from `tileFor()` into `faceOf()`, shared with `ownTile()`. Both layouts render children and `⨷` from one `{#each}`, keyed by `key`. A `dragAs` action makes only Spots drag sources.
- **T008:** `FileBrowser.svelte` gained a file-level `svelte/no-navigation-without-resolve` exception, with its reason, like `ChoicesTable` and `ContentView`, because entries’ hrefs come from `tileFor()`/`addressOf()`.
- **T009:** the no-move test needs real drag events, so it lives in `src/lib/drops.svelte.test.ts` (client project).
- **T010:** stale drop targets came from the previous test’s component, which re-rendered when the global `afterEach` reset `settings.detailsView`. That `afterEach` now calls `cleanup()` from `vitest-browser-svelte` first.
- **T014 found an older bug:** spec 008’s “renamed link onto a sibling’s name” test failed intermittently.
  - **Cause:** `compareKeys` ranked a segment marker as `-Infinity`, so two keys with a `/` at the same position compared as `NaN`, which `sort()` treats as equal. Layers mounted below a path segment therefore kept the graph’s arbitrary order rather than their `order`.
  - **Fix:** the segment now ranks as `-Number.MAX_VALUE`, still below any order.
  - **Tests:** `compareKeys` tests were added in `listing.test.ts`. The listing tests then passed 54/54 three times running.
- **T014 result:**
  - `pnpm run lint` is clean.
  - `pnpm run check` shows 0 errors and the same 3 warnings.
  - Server tests: 665/665, across 38 files.
  - Client tests: 211/211, across 10 files.
- **SC-003:** `⨷` is built from the listing already loaded and makes no request, so a listing shows no later than before. There’s nothing further to measure.
- **T015** is open: the manual walk-through needs `pnpm dev` and a browser.
