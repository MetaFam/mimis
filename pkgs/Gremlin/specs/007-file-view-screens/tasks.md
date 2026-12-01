---
description: "Task list for File View Screens"
---

# Tasks: File View Screens

**Input**: Design documents from `specs/007-file-view-screens/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/ui.md](contracts/ui.md), [contracts/versions.md](contracts/versions.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story includes test tasks that are written first and seen to fail.

**Organization**: Tasks are grouped by user story, so each story can be built and tested on its own. US4 (E) comes before US3 (the menu): both are P2, and the menu's "Versions" entry needs screen E to land on.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: Which user story the task belongs to (US1–US5)
- All paths are relative to the package root `pkgs/Gremlin/`

## Conventions for every task

- **Style:**
  - Two-space indents.
  - `if(` / `for(` / `while(` / `catch(` with no space before the parenthesis.
  - Single-expression arrow bodies are wrapped in parentheses, with the body on its own indented line.
  - `.method()` chain continuation lines aren't indented.
  - Trailing commas on multi-line entries.
  - Real glyphs (… → ⇒) in user-facing text.
- **Imports:** `#lib/…`, with a `.js` extension for `.ts` modules, such as `#lib/views.js`. `.svelte` keeps its extension.
- **Tests:**
  - Component tests run in the client project (Playwright Chromium) with the remotes mocked, as `FileBrowser.svelte.test.ts` already mocks `listing`, `ranking`, and `addFiles`.
  - Pure tests run in the server project.
  - Graph tests run against JanusGraph inside `transaction()` from `src/lib/server/testing.ts`, rolled back. Seed with `seedUser`, `attach`, `markPublished`, and `putRepresentation`.
- **Screens:** every screen's root element carries `data-screen="A" | "B" | "C" | "D" | "E"`. Assertions about which screen is showing use that attribute (SC-003).
- **Comments:** only for a non-obvious *why*. The expected ones:
  - macOS still needs the `contextmenu` path, because Ctrl+click fires no `click` there (R6).
  - A video's caption is its link, because the video's controls take its clicks (R7).
  - The version chain is ordered in JS, because `repeat()` is breadth-first (R4).
- **Terms:**
  - **View** and **Screen** are as defined in data-model.md.
  - The **address** of a view is `resolve(path)` followed by `queryOf(view)`.
  - The **item menu** is the `menu.context` popover in `FileBrowser.svelte`.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Know what's already red before changing anything. The working tree holds uncommitted changes to `Breadcrumbs`, `FileBrowser`, `FileView`, the page, and `views.ts`, which this feature builds on.

- [X] T001 Run `pnpm run test:unit -- --run src/lib/components src/routes src/lib/server/listing.test.ts` and `pnpm run check`, and record any failures that come before this feature under "Notes" at the bottom of `specs/007-file-view-screens/tasks.md`. Fix none of them here.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The `View` value and `screenOf()` that every story renders from, and the switch from `showContents` to `view` (research R1–R3, R9, R10).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 [P] Create `src/lib/views.test.ts` (server project), seen to fail. Cover the following.
  - **`viewOf` / `queryOf` round-trips (FR-015):** `SPOTS` ↔ `''`, `{ screen: 'contents' }` ↔ `'?contents'`, `{ screen: 'content', content }`, `{ screen: 'content', content, version }`, and `{ screen: 'versions', content }`.
  - **Values:** a uuid and a cid with `&`, `=`, spaces, and `帽子 🎩` survive the round trip.
  - **Precedence:** `?versions=a&content=b&contents` gives `versions` for `a`. `?content=b&contents` gives `content`. `?version=x` alone gives `SPOTS`. An unknown key gives `SPOTS`.
  - **`screenOf` (R2):**
    - a Spot with children → A;
    - a Spot with no children and no contents → A;
    - a Spot with children and contents, under `SPOTS` → A;
    - a leaf with contents, under `SPOTS` → B with `contents[0]`;
    - `contents` → C, for a leaf and for a Spot with children;
    - `content` with a listed uuid → D with that Content, carrying `version` when given;
    - `versions` with a listed uuid → E with that Content;
    - `content` or `versions` with an unlisted uuid → C with `gone` set to the uuid (FR-016).
- [X] T003 Implement `View`, `Screen`, `SPOTS`, `viewOf`, `queryOf`, and `screenOf` in `src/lib/views.ts` per contracts/ui.md, until T002 passes. Keep `visible()`. Leave `CONTENTS` and `showsContents` in place until T004 moves their callers.
- [X] T004 Replace the `showContents` boolean with `view: View` in `src/routes/[...path]/+page.svelte`, `src/lib/components/FileView.svelte`, `src/lib/components/FileBrowser.svelte`, and `src/lib/components/Breadcrumbs.svelte`, without changing what's shown yet. Specifically:
  - **The page:** `view = $state(viewOf(page.url.searchParams))`. `afterNavigate` sets `view = viewOf(to.url.searchParams)`. The URL effect compares and builds with `queryOf(view)`.
  - **FileView and FileBrowser:** `view = $bindable(SPOTS)`.
  - **FileBrowser rendering:** it decides from `screenOf(listing, view)`, and the root element of each existing branch gets its `data-screen`. Drop `placement` is `'nest'` on screen A and `'alternative'` otherwise. `enter()` sets `view = SPOTS`.
  - **Breadcrumbs:** a crumb click sets `view = SPOTS`. The facet toggles between `SPOTS` and `{ screen: 'contents' }`, and is pressed when the screen is C.
  - **Cleanup:** remove `CONTENTS` and `showsContents` from `src/lib/views.ts`.
  - **Tests:** update `src/lib/components/FileView.svelte.test.ts`, `src/lib/components/FileBrowser.svelte.test.ts`, and `src/routes/[...path]/page.svelte.test.ts` only where they pass `showContents` or expect `?contents`, so that they pass `view`. Every existing test keeps its meaning and passes, except "heads a file's page with its choices", which US1 rewrites.

**Checkpoint**: The app behaves as before, driven by `View`. `pnpm run check` is clean.

---

## Phase 3: User Story 1 — Browsing into Spots lands on the right screen (Priority: P1) 🎯 MVP

**Goal**: Opening the app shows A. Opening a Spot with children, or an empty Spot, shows A. Opening a leaf shows B in either layout.

**Independent Test**: Seed a root containing `image/`, `image/hat` with two Contents, and `image/empty`. Click through, and check `data-screen` after each click.

### Tests for User Story 1 ⚠️

- [X] T005 [US1] In `src/lib/components/FileBrowser.svelte.test.ts`, add a `describe('landing screens (US1)')` block, seen to fail where behaviour changes. Cover the following.
  - **The root:** it shows A, as icons by default and as a table after `settings.detailsView = 'table'`.
  - **A Spot with children:** clicking its tile shows A.
  - **A Spot with children and Contents:** clicking it shows A.
  - **An empty Spot:** clicking it shows A, and a file dropped on it still nests.
  - **A leaf:** clicking it shows B with `contents[0]` in the icon layout, and also in the table layout. Rewrite "heads a file's page with its choices" to expect B, not the choices table.
  - **Search results:** opening a leaf from them shows B.
  - **The layout switch:** it persists. Switch to table on one Spot, open a child with children, and it's still a table.
  - **Breadcrumbs:** in `src/lib/components/FileView.svelte.test.ts`:
    - a breadcrumb click onto a leaf's crumb shows B;
    - on a Spot with children and Contents, the facet shows C (`[data-screen="C"]`, facet `aria-pressed="true"`), and pressing it again shows A.

### Implementation for User Story 1

- [X] T006 [US1] In `src/lib/components/FileBrowser.svelte`, make B independent of `settings.detailsView`. Screen B renders the existing figure of `contents[0]` with `data-screen="B"`, and `settings.detailsView` applies only on screen A. Search results' `enter` sets `view = SPOTS`. T005 then passes.

**Checkpoint**: US1 works on its own. A leaf always opens on its best Content.

---

## Phase 4: User Story 2 — From the best file to its alternatives and back (Priority: P1)

**Goal**: Clicking B shows C, clicking a row of C shows D, and clicking D shows C. C shows each Content's version count.

**Independent Test**: Seed `hat` with three Contents. Click B → C → row 3 → D → C, and check `data-screen` and the shown cid at each step.

### Tests for User Story 2 ⚠️

- [X] T007 [P] [US2] In `src/lib/server/listing.test.ts`, add tests seen to fail, checking `versions` on `listingAt(...).contents` and on children's `contents`:
  - a fresh Content has 1;
  - after `markPublished` and a `putRepresentation` of new data, it has 2;
  - a second `putRepresentation` over the unpublished Blob still has 2;
  - a proxy reports its target's count;
  - `rankingAt` rows carry the same counts.
- [X] T008 [P] [US2] In `src/lib/components/FileBrowser.svelte.test.ts`, add `describe('Contents & one Content (US2)')`, seen to fail. Cover the following.
  - **The B → C → D → C flow:**
    - clicking B's image shows C, listing three rows in rank order with a Versions column;
    - clicking row 3 shows D, displaying row 3's cid;
    - clicking D's image shows C.
  - **Newest version (FR-005):** B's image `src` is `toHTTP({ cid })` of `contents[0]`, the current cid the listing reports.
  - **Video:** for a `video/mp4` best Content, the figcaption is the link, and a click on the `<video>` element doesn't change the screen.
  - **Content that can't be shown inline (FR-017):** for an `application/pdf` best Content, B shows its icon, name, type, size, and a link to its data, and clicking the icon shows C. The same holds on D for a non-inline row chosen from C.
  - **Drops (FR-018):** a file dropped on B, C, or D calls `addFiles` with `alternative: true`.
  - **Links (FR-019):** each of these is an `<a>` whose `href` is the target screen's address.

### Implementation for User Story 2

- [X] T009 [US2] In `src/lib/server/listing.ts`, add a `versions` projection to `contentsOf()`. It counts `IS` edges after `emit().repeat(__.out('MOUNT').hasLabel('Content').simplePath()).times(MAX_PROXIES)`, as `currentBlob()` walks. Also add `versions: number` to `Content`, and carry it through `rankedContents()`. Add `versions` to every hand-built `Content` in the test fixtures, so `pnpm run check` stays clean: `src/lib/components/FileBrowser.svelte.test.ts`, `src/lib/components/FileView.svelte.test.ts`, `src/lib/components/ChoicesTable.svelte.test.ts`, `src/routes/[...path]/page.svelte.test.ts`, and any other file `pnpm run check` names. T007 then passes.
- [X] T010 [P] [US2] Create `src/lib/components/ContentView.svelte` per contracts/ui.md and research R7.
  - **Props:** `content`, `version?`, `name`, `href`, and `menu?`.
  - **Image:** inside `<a {href}>`, still `draggable` with `dropSource`'s `data-kind="content"`.
  - **Video or `<object>`:** outside the link, with a `<figcaption>` holding the link.
  - **Other types:** the `iconFor()` icon inside the link, plus name, type, `sizeOf(size)`, and an external link to `toHTTP({ cid })`.
  - **Data shown:** `toHTTP({ cid: version ?? content.cid })`.
  - **Clicks:** a plain click calls `navigateOnClick`-style handling through an `onopen` callback, so the parent sets `view`.
- [X] T011 [US2] In `src/lib/components/ChoicesTable.svelte`:
  - add an `open?: (content: Content) => void` prop and an `href?: (content: Content) => string` prop;
  - wrap each row's preview and type cells in `<a href={href(row)}>` that calls `open` on a plain click, leaving drag-to-rank untouched;
  - add a "Versions" column showing `versions`.
- [X] T012 [US2] In `src/lib/components/FileBrowser.svelte`, render screens B and D with `ContentView`, replacing the inline `<figure id="media">`:
  - **B:** clicking goes to `{ screen: 'contents' }`.
  - **C:** passes `open` / `href` to `ChoicesTable`, going to `{ screen: 'content', content: uuid }`.
  - **D:** renders the chosen Content with `data-screen="D"`, and clicking goes to `{ screen: 'contents' }`.

  T008 then passes.

**Checkpoint**: US1 and US2 work. Every candidate file is reachable and viewable.

---

## Phase 5: User Story 4 — Seeing a file's versions (Priority: P2)

**Goal**: Screen E lists a Content's versions newest first. Clicking one shows it on D, marked as older, and clicking that returns to E.

**Independent Test**: Render `FileBrowser` with `view = { screen: 'versions', content }` over a mocked three-version chain. Check the rows, then click to D and back.

### Tests for User Story 4 ⚠️

- [X] T013 [P] [US4] Create `src/lib/server/versions.test.ts` (server project, real JanusGraph, rolled-back transaction), seen to fail, covering every case in contracts/versions.md for `versionsOf()` and `versionsAt()`:
  - **Chains:**
    - one version gives one row;
    - a three-version chain, built with `markPublished` and `putRepresentation`, comes newest first, with `current` only on the first and `published` per edge;
    - an unpublished overwrite still gives one row, with the new cid.
  - **Proxy:** it lists its target's versions.
  - **Authors:** `authors` is the owner's `INCLUDES.author`.
  - **Lookup by `versionsAt()`:**
    - it finds a Content by uuid under a Unicode path (`/帽子 🎩/été/`), and at the root path `[]`;
    - it finds a Content that the user only sees through a mounted layer;
    - it throws a 404 `HttpError` (check with `isHttpError(err, 404)`) for an unknown uuid, and for a uuid held by another Spot but not at `path`.
  - **Errors** (each thrown):
    - a seeded branch, where two Blobs name the same `PREVIOUS`;
    - a seeded unreached Blob;
    - a Content with no current Blob.
- [X] T014 [P] [US4] Create `src/lib/components/VersionsTable.svelte.test.ts` (client project, `versions` remote mocked), seen to fail. It checks that:
  - rows come in the given order, showing created time, author, `sizeOf(size)`, and published or unpublished, with the current row marked;
  - each row is an `<a>` to the address of `{ screen: 'content', content: uuid, version: cid }`;
  - a plain click calls `open(version)`;
  - a rejected `versions` call reports through `onerror`;
  - with 50 versions, all 50 rows render and the table's container scrolls (`scrollHeight > clientHeight`) rather than growing the page.
- [X] T015 [US4] In `src/lib/components/FileBrowser.svelte.test.ts`, add `describe('versions (US4)')`, seen to fail, with `versions` mocked. It checks that:
  - `view = { screen: 'versions', content }` shows E;
  - clicking the oldest row shows D with `.older` and that cid's data;
  - clicking D's Content shows E;
  - clicking the current row shows D with no `.older`, and clicking it shows E;
  - a file dropped on E calls `addFiles` with `alternative: true` (FR-018).

### Implementation for User Story 4

- [X] T016 [US4] In `src/lib/server/versions.ts`, per research R4, data-model.md → Version, and contracts/versions.md → Server functions:
  - create `versionsOf({ source, content })`, which follows `MOUNT`, reads every `IS` edge with its Blob and its Blob's `PREVIOUS` id, orders by walking from the current Blob, and throws on any broken chain, with `authors` from `ownersOf()`;
  - create `versionsAt({ source, from, path, content })`, which drops empty path segments, finds the Content by uuid in `listingAt({ source, from, path }).contents`, throws `error(404, …)` when it's absent, and returns `versionsOf()` for its id.

  T013 then passes.
- [X] T017 [US4] Create the `versions` query in `src/lib/remotes/versions.remote.ts` per contracts/versions.md, as a thin wrapper with no logic of its own.
  - **Input:** Valibot `{ path, content }`.
  - **Result:** `versionsAt({ source: g(), from: await writeLayer(), path, content })`.
  - **Errors:** through `rethrow('Versions', err)`, which passes the 404 through.
- [X] T018 [US4] Create `src/lib/components/VersionsTable.svelte`.
  - **Props:** `path`, `content`, `href(version)`, `open(version)`, and `onerror`.
  - **Data:** it awaits `versions({ path, content: content.uuid })`.
  - **Rendering:** a table in `ChoicesTable`'s style, with `data-screen="E"` on its root.

  T014 then passes.
- [X] T019 [US4] In `src/lib/components/FileBrowser.svelte`:
  - render E with `VersionsTable`, where `open` sets `view = { screen: 'content', content: uuid, version: cid }`;
  - on D, pass `version` to `ContentView`, show an `.older` badge when `version` is set and differs from `content.cid`, and send a click to `{ screen: 'versions', content: uuid }` whenever `version` is set.

  T015 then passes.

**Checkpoint**: E works when reached through its view. US1 and US2 are unaffected.

---

## Phase 6: User Story 3 — Reaching Contents and versions from any item (Priority: P2)

**Goal**: Ctrl+Left Click, or a long-press, on a tile, a C row, or the Content shown on B or D opens the item menu with "Contents" and "Versions", on every platform.

**Independent Test**: Seed a Spot that both CONTAINS Spots and holds Contents. Ctrl+click its tile, choose each entry, and check `data-screen`. Repeat from a C row and from B and D.

### Tests for User Story 3 ⚠️

- [X] T020 [P] [US3] Create `src/lib/index.test.ts` (server project), seen to fail. It covers `navigateOnClick({ target, set, menu })` with event objects carrying `button`, the modifier flags, `defaultPrevented`, `preventDefault`, and `stopPropagation` spies:
  - **A plain primary click** calls `set(target)` and prevents the default.
  - **A primary click with Ctrl only** calls `menu(evt)`, not `set`, and prevents the default and stops propagation.
  - **Ctrl with no `menu` given** does neither and doesn't prevent the default.
  - **Meta, Shift, Alt, Ctrl+Shift, and the middle button** each do neither and don't prevent the default (FR-019).
  - **An event already `defaultPrevented`** does nothing.
- [X] T021 [US3] In `src/lib/components/FileBrowser.svelte.test.ts`, add `describe('the item menu reaches C & E (US3)')`, seen to fail, with `versions` mocked. It covers:
  - **A tiles (icons and table layouts):**
    - a Ctrl+click `click` event opens `menu.context` with "Contents" and "Versions" beside the existing entries;
    - "Contents" shows C for that Spot, even though it has children;
    - "Versions" shows E for its `contents[0]`.
  - **A tile with no Contents:** no "Contents" or "Versions" entries.
  - **A C row:** Ctrl+click offers "Versions", which shows E for that row's Content.
  - **B and D:** Ctrl+click on the shown Content offers "Versions" (E for it), "Contents" (C), and "Edit … in VS Code".
  - **Touch:** a long-press (a touch `pointerdown`, then 600 ms with fake timers) opens the same menu.
  - **macOS path:** a `contextmenu` event with `ctrlKey` still opens it.
  - **Other modifiers:** a ⌘ click (`metaKey`) neither opens the menu nor prevents the default.

### Implementation for User Story 3

- [X] T022 [US3] Add the optional `menu` callback to `navigateOnClick` in `src/lib/index.ts` per contracts/ui.md. T020 then passes.
- [X] T023 [US3] In `src/lib/components/FileBrowser.svelte`:
  - **The menu target:** generalise `MenuTarget` to `{ target, tile?, content? }`, where `content` is the Content the item stands for: a tile's `contents[0]`, a row's Content, or B's or D's Content.
  - **"Contents":** shown when the item's Spot holds Contents. It sets `path = target` and `view = { screen: 'contents' }`.
  - **"Versions":** shown when `content` is set. It sets `path = target` and `view = { screen: 'versions', content: content.uuid }`.
  - **Wiring:** pass `menu` to each tile's and table row's `navigateOnClick`, keeping the `contextmenu` + `ctrlKey` and long-press handlers.
- [X] T024 [US3] Add `menu?: (evt: MouseEvent, content: Content) => void` to `src/lib/components/ChoicesTable.svelte`. It is opened on Ctrl+click, `contextmenu` + `ctrlKey`, and long-press of a row. In `src/lib/components/ContentView.svelte`, wire its `menu` the same way, and have `FileBrowser.svelte` pass both. T021 then passes.

**Checkpoint**: Every screen is reachable from the menu. US1, US2, and US4 are unaffected.

---

## Phase 7: User Story 5 — Every screen has an address (Priority: P3)

**Goal**: Reload, sharing, and back/forward reproduce each screen. A stale address falls back to C with a notice.

**Independent Test**: Load the page at each screen's address. Check `data-screen`, then step back and forward.

### Tests for User Story 5 ⚠️

- [X] T025 [US5] In `src/routes/[...path]/page.svelte.test.ts`, add `describe('addresses (US5)')`, seen to fail, mocking `page.url` and `goto` as the file already does. It checks that:
  - **Each address loads its screen:**
    - `/image/hat/` → B;
    - `?contents` → C;
    - `?content=<uuid>` → D;
    - `?content=<uuid>&version=<cid>` → D with `.older`;
    - `?versions=<uuid>` → E.
  - **Navigation records an entry:** going B → C → D calls `goto` with each address in turn, never with `replaceState`.
  - **Back and forward:** an `afterNavigate` to an earlier address restores its screen.
  - **Stale addresses:**
    - a stale `?content=` uuid → C with `[role="status"]` naming it;
    - a `version` cid not in the Content's `versions` → C with `[role="status"]`.
  - **The second pane:** with Dual Panes on, changing its screen leaves the first pane's address and screen alone.

### Implementation for User Story 5

- [X] T026 [US5] In `src/lib/components/FileBrowser.svelte`:
  - render a `<p role="status">` above C when `screenOf()` returns `gone`;
  - on D with a `version`, check the cid against `versions({ path, content: uuid })`, and fall back to C with `gone` set to the cid when it's absent.
- [X] T027 [US5] In `src/routes/[...path]/+page.svelte`, make the URL effect and `afterNavigate` keep `path` and `view` in step with the address as one value, so each screen change is one history entry and back/forward restores both. In `src/lib/components/FileView.svelte`, the second pane keeps its own unbound `view`. T025 then passes.

**Checkpoint**: All stories work. Addresses are shareable.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T028 [P] Remove dead code: the old inline figure, any leftover `showContents` names, and imports nothing uses. Run `grep -rn "showContents\|showsContents\|CONTENTS" src` until only `{ screen: 'contents' }` remains.
- [X] T029 [P] Check SC-003. Each transition — A→A, A→B, B→C, C→D, D→C, A→C, A→E, C→E, E→D, and D→E — needs at least one assertion on `[data-screen]` in the test files. Add any that are missing to `src/lib/components/FileBrowser.svelte.test.ts`. Also check SC-002 from the US2 and US3 flows:
  - any Content is displayed within 3 actions of its parent listing (tile → B → C → row);
  - any version is displayed within 5 (tile → B → C → row menu → "Versions" → row).

  Add a test that walks the longest path and counts the clicks if no existing test already does.
- [X] T030 Run `pnpm run lint`, `pnpm run check`, and `pnpm test`, and fix anything this feature introduced. Compare against T001's notes.
- [ ] T031 Walk through quickstart.md → "Manual" steps 1–7 in `pnpm dev`, on Linux, plus macOS or a touch device if available. Record the results under "Notes" below.

---

## Dependencies & Execution Order

```text
Setup (T001) ─ Foundational (T002 → T003 → T004)
  └─ US1 (T005 → T006)
       └─ US2 (T007 ∥ T008 → T009 ∥ T010 → T011 → T012)
            └─ US4 (T013 ∥ T014 ∥ T015 → T016 → T017 → T018 → T019)
                 └─ US3 (T020 ∥ T021 → T022 → T023 → T024)
                      └─ US5 (T025 → T026 → T027)
                           └─ Polish (T028 ∥ T029 → T030 → T031)
```

- **Story order**:
  - US2 renders through `ContentView`, which US4's D reuses.
  - US3's "Versions" entry lands on E from US4.
  - US5's stale-version check uses US4's `versions` query.
- **The server side of US4** (T013, T016, T017) depends only on Foundational, so it can be built alongside US1 and US2.
- **Shared files**:
  - `FileBrowser.svelte` is edited by T004, T006, T012, T019, T023, T024, and T026, so those run in order.
  - `FileBrowser.svelte.test.ts` is edited by T004, T005, T008, T015, T021, and T029, so those run in order too.
- **Within each story**, tests come first and are seen to fail.

## Parallel Example

```bash
# Once Foundational is done, three independent files:
Task: "T007 versions counts in src/lib/server/listing.test.ts"
Task: "T013 versionsOf tests in src/lib/server/versions.test.ts"
Task: "T020 navigateOnClick tests in src/lib/index.test.ts"

# Within US2:
Task: "T009 versions projection in src/lib/server/listing.ts"
Task: "T010 ContentView in src/lib/components/ContentView.svelte"
```

## Implementation Strategy

- **MVP**: Setup, Foundational, and US1. Leaves open straight onto their best file.
- **Then**:
  - US2 reaches every alternative;
  - US4 shows versions;
  - US3 makes C and E reachable from any item;
  - US5 makes every screen shareable.

  Each is checked at its checkpoint.

## Notes

- There is no graph schema change, and nothing new is written (Constitution I).
- Commit after each task or logical group.
- T001 baseline (2026-11-30), from before this feature:
  - `pnpm run test:unit -- --run src/lib/components src/routes src/lib/server/listing.test.ts`: 19 failed and 677 passed.
    - `PublishDialog.svelte.test.ts`: 17 tests expect row labels without the fold glyph (`▶ ` / `▼ `) the component now renders.
    - `FileBrowser.svelte.test.ts:154` (“names the best Content’s type when it can’t be shown”): the tile has no `aside`.
    - `FileBrowser.svelte.test.ts:405` (“versions a file’s tile…”): `a/hat` gets `nest`, but the test expects `version`.
  - `pnpm run check`: 2 errors, both from mocked `listing` types in `FileView.svelte.test.ts:115` and `page.svelte.test.ts:255`, plus 3 warnings.
- T030 result (2026-11-30):
  - `pnpm run lint`: clean.
  - `pnpm run check`: 0 errors. The 2 fixture errors from before are fixed, and the 3 warnings from before remain.
  - `pnpm test`: unit tests are 786 passed and 19 failed, across 46 files. The 19 failures are exactly T001's baseline: 17 in `PublishDialog` and 2 in `FileBrowser` tiles and drops. This feature caused no new failures. The e2e stage didn't run, because `pnpm test` chains it after the unit stage with `&&`.
- T031 is open: the manual walkthrough needs a browser against a running JanusGraph and Kubo.
