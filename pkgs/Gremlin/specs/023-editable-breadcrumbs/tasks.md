---

description: "Task list for 023 Editable Breadcrumbs"
---

# Tasks: Editable Breadcrumbs

**Input**: Design documents from `specs/023-editable-breadcrumbs/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/typedPath.md](contracts/typedPath.md), [contracts/PathInput.md](contracts/PathInput.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story's test tasks come first and must be seen to fail.

**Organization**: Tasks are grouped by user story. US1 is usable alone. US2 needs US1's input, and US3 needs US2's list.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on unfinished tasks).
- **[Story]**: Which user story the task belongs to (US1–US3).

## Conventions for every task

- **Code style**:
  - Two-space indent and no semicolons.
  - `if(`/`for(`/`catch(` with no space before the parenthesis.
  - Single-expression arrow bodies wrapped in parens, with the body on its own line.
  - `.method()` chain continuations not indented.
  - Trailing commas on entries that sit on their own line.
  - `#lib/…` imports with `.js` extensions.
  - Real Unicode glyphs in text.
- **Running tests**: `*.svelte.test.ts` files run in Chromium with `pnpm vitest --run --project client <file>`. `typedPath.test.ts` runs in Node with `--project server`.
- **Key presses in tests**: use `userEvent` from `vitest/browser` (`keyboard`, `tab`, `click`). A synthetic `KeyboardEvent` doesn't move focus or the text cursor, so it can't show that `preventDefault()` was called where it must be.
- **Remote queries in tests**: mock `#lib/remotes/listing.remote.js` and `#lib/remotes/published.remote.js` with `vi.hoisted`, as `FileView.svelte.test.ts` does.
- **Comments**: only a non-obvious *why* (Constitution IV). Expected ones:
  - the end padding that makes the input scroll its own text (R1)
  - the explicit `scrollLeft`, which Chromium and Firefox need when only the padding changes (R1)
  - `blur` with the input still active, which is the window losing focus (R8)
  - the caught read (R5)

---

## Phase 1: Setup

- [X] T001 Run `pnpm vitest --run --project client src/lib/components/FileView.svelte.test.ts` and `pnpm run lint && pnpm run check` before changing anything, and note any failures under T021, so they aren't taken for this feature's. No code changes.

---

## Phase 2: Foundational

**Purpose**: Get `Breadcrumbs.svelte` ready for the swap, and stop it failing on names a user can now type.

- [X] T002 In `src/lib/components/FileView.svelte.test.ts`, in `describe('the breadcrumbs')`, add cases that crumbs show names as they are (R9). See them fail:
  - path `['100%']` renders a crumb reading `100%/`
  - path `['a%41']` renders `a%41/`, not `aA/`
- [X] T003 In `src/lib/components/Breadcrumbs.svelte`:
  - Replace `decodeURI(toHere.at(-1) ?? '¡ℍ𝕖𝕣𝕖!' as 'Here')` with the name itself, and rename the `decoded` constant to `name`, including where it is passed to `facet`.
  - ~~Move the last crumb's `await hereAt(path)` up beside the `<ol>`.~~ Undone: it broke climbing from a file (research.md ▸ R8).

  T002 and every existing `FileView` test pass.

**Checkpoint**: the crumbs look and act as before, and survive a `%`.

---

## Phase 3: User Story 1 — Type where to go (Priority: P1) 🎯 MVP

**Goal**: Clicking an empty part of the bar turns it into an input holding the path. Enter goes there. Escape, or leaving the input, brings back the crumbs.

**Independent Test**: At `/docs/notes/`, click the empty bar, check the input's value, change it to `/docs/`, press Enter, and the pane shows `/docs/` with its crumbs back (quickstart ▸ By hand, steps 1–2).

### Tests for User Story 1 ⚠️ (write first, see them fail)

- [X] T004 [P] [US1] Create `src/lib/typedPath.test.ts` with one case per row of contracts/typedPath.md ▸ `textOf` and `pathOf`, including the round trip over names with `%`, `?`, `#`, `&`, spaces, accents and emoji.
- [X] T005 [P] [US1] Create `src/lib/components/PathInput.svelte.test.ts` with the query mocks and a `typing(text, props?)` helper that renders `PathInput` with spies for `go` and `close`, and returns the input. Write `describe('typing a path')`:
  - (a) On mount it is focused, holds `text`, and has the cursor at the end. No list shows and nothing has been read.
  - (b) Editing it and pressing Enter calls `go` with the names typed, then `close`.
  - (c) `docs//notes`, an empty input, and `///` go to `['docs', 'notes']`, `[]` and `[]`.
  - (d) Enter with the text unchanged calls `close` and not `go` (SC-005).
  - (e) Escape calls `close` and not `go`.
  - (f) Focusing another element, and clicking something that takes no focus, each call `close`.
  - (g) A `blur` dispatched while the input is still `document.activeElement` doesn't call `close` (the window losing focus).
  - (h) Enter and Escape with `isComposing: true` do nothing. Synthetic events are right for this one.
  - (i) It has the role, label and attributes of contracts/PathInput.md ▸ Markup, with `aria-expanded="false"`.
- [X] T006 [P] [US1] In `src/lib/components/FileView.svelte.test.ts`, write `describe('editing the breadcrumbs (023 US1)')`:
  - (a) Clicking the `<ol>` itself replaces it with an input holding `/docs/notes/`. At the root it holds `/`.
  - (b) A leaf, and a Spot showing its own Contents, give no trailing `/`.
  - (c) A users list's entry gives its whole name, not the shortened one.
  - (d) Clicking a crumb's link, its ⇨, its facet, or the crumb's own `<li>` shows no input (FR-003).
  - (e) A `contextmenu` on the `<ol>` shows no input.
  - (f) Enter on a changed path shows that path's crumbs, and goes from Contents to what the Spot holds.
  - (g) Opening it on a Spot's Contents and pressing Enter leaves the Contents showing (SC-005, FR-004).
  - (h) `relocate()`, as in the relocation test above it, brings the crumbs back at the new path. Going back to the old path then doesn't open the input again.
  - (i) With `published: { author, device }`, Enter reads the new path with the same author and device, and `listing` is never called.
  - (j) With two `FileView`s, editing and submitting one leaves the other's crumbs and path as they were.
  - (k) Submitting `/100%/` shows the crumb `100%/`.

### Implementation for User Story 1

- [X] T007 [US1] Create `src/lib/typedPath.ts` with `textOf` and `pathOf`. Make T004 pass.
- [X] T008 [US1] Create `src/lib/components/PathInput.svelte` with the props of contracts/PathInput.md: the input, its focus and cursor on mount, Enter, Escape, `isComposing`, and `blur`. It fills the bar and inherits its font. Leave out `published` until T014, so nothing is unused. Make T005 pass.
- [X] T009 [US1] In `src/lib/components/Breadcrumbs.svelte`:
  - Hold whether it's being edited in a `$derived` of `path` that opening and closing assign to, so a new `path` resets it (R8).
  - Open on a click whose `target` is the `<ol>`, with a `svelte-ignore` for the two a11y rules about clicks on non-interactive elements.
  - Show `PathInput` in place of the `<ol>`, with `text` from `textOf(path, !inContents)`, and `go` setting `path` and `view = SPOTS`.
  - Give the `<ol>` `cursor: text` and its `<li>`s `cursor: auto`.

  Make T006 pass.

**Checkpoint**: a path can be typed, pasted, copied and gone to.

---

## Phase 4: User Story 2 — Complete names from the keyboard (Priority: P1)

**Goal**: Typing lists the matching entries below the cursor. The arrow keys choose among them, and Tab completes.

**Independent Test**: With `notes` and `novels` in `/docs/`, type `/docs/no`, press Down twice and Tab. The input holds `/docs/novels/` and lists that folder's entries (quickstart ▸ By hand, step 3).

### Tests for User Story 2 ⚠️ (write first, see them fail)

- [X] T010 [P] [US2] In `src/lib/typedPath.test.ts`, add one case per row of contracts/typedPath.md ▸ `nameAt` and `completed`. For `startsWith`, cover case, `é` as one and as two code points each way, an empty `typed`, and a match only in the middle, which is false.
- [X] T011 [US2] In `src/lib/components/PathInput.svelte.test.ts`, write `describe('suggesting')`:
  - (a) Typing `/docs/no` lists `notes` and `novels`, in the listing's order, and not `readme`.
  - (b) Typing on within a name reads nothing more. Typing a `/` reads the new folder.
  - (c) An answer for a folder the text has since left is never shown, even when it arrives last (R6).
  - (d) No match, a rejected read, and a `missing` or `refused` answer each show no list, and typing goes on.
  - (e) In the user's own tree, an answer with `walks` is followed by a `published` read of the same path. With an author, only `published` is read, with the author and device. `children`, a conglomeration's `children`, and `entries` all give suggestions (R5).
  - (f) A users list's entry shows its shortened name, has its whole name as `title`, and completes the whole name.
  - (g) With the cursor moved into the middle of the path, suggestions are for the name it is in.
- [X] T012 [US2] In the same file, write `describe('choosing')`, one case per row of contracts/PathInput.md ▸ Keys, and ▸ Pointer and focus:
  - (a) Down and Up from none, through the list, and wrapping at each end. The text and cursor don't change, and `aria-activedescendant` and `aria-selected` follow.
  - (b) Tab with one highlighted, and with none. The input keeps focus. A folder, an empty folder (`container: false`, no Contents), and a users list each get a `/`, and a file doesn't (R7). The completed folder's own entries are listed next.
  - (c) Completing in the middle of a path replaces the whole name, keeps what follows, and leaves the cursor after it.
  - (d) Enter with one highlighted goes to the completed path. With none, it goes to the text as typed.
  - (e) Escape hides the list without closing, and a second closes. Down brings the list back.
  - (f) Tab with no list, and Shift+Tab with one, move focus on and call `close`.
  - (g) Clicking a suggestion completes it, and the input keeps focus.
  - (h) Typing another letter clears the highlight.
  - (i) In a list too long to show, the highlighted suggestion is within the list's visible box after each press, including on wrapping.
  - (j) Down, Up and Tab with `isComposing: true` do nothing.

### Implementation for User Story 2

- [X] T013 [US2] In `src/lib/typedPath.ts`, add `nameAt`, `startsWith` and `completed`, with the `TypedName` type. Take the last `/` from `text.slice(0, caret)`, not from `lastIndexOf('/', caret - 1)`, which finds a leading `/` when the cursor is at 0. Make T010 pass.
- [X] T014 [US2] In `src/lib/components/PathInput.svelte`, add the `published` prop and reading suggestions, and pass it from `Breadcrumbs.svelte`:
  - Follow `selectionStart` on `selectionchange` and `input`.
  - Read the folder in an `$effect` while suggestions are wanted, by the table in research.md ▸ R5, and keep the answer with its folder (data-model.md).
  - Don't use `$derived(await …)`, which holds back keystrokes (R6).

  Make T011 pass, once T015 renders the list.
- [X] T015 [US2] In the same file, add the listbox, the highlight, and the keys and pointer handling of contracts/PathInput.md:
  - The highlight is a `$derived` that goes back to `null` when the folder or the typed part changes.
  - `mousedown` on the list is prevented, so the input keeps focus.
  - The list is placed at the cursor by the hidden span of R3, below the bar, over the file browser's view buttons (`z-index: 1`), at most `50dvh` tall, and scrolling.

  Make T011 and T012 pass.

**Checkpoint**: whole paths can be entered from the keyboard, wherever the list fits.

---

## Phase 5: User Story 3 — See the suggestions of a long path (Priority: P2)

**Goal**: The list is always wholly on screen below the cursor, because the text slides to make room, with `…` where its start is hidden.

**Independent Test**: In a 400px window, type a path that nearly fills the bar. The list ends within the window and starts at the cursor, and `…` shows (quickstart ▸ By hand, step 4).

### Tests for User Story 3 ⚠️ (write first, see them fail)

- [X] T016 [US3] In `src/lib/components/PathInput.svelte.test.ts`, write `describe('fitting the suggestions')`, using `page.viewport()` and measured boxes. The cursor's place is worked out in the test with its own canvas `measureText`, not from the component's hidden span:
  - (a) With a short path, the list starts within 2px of the cursor, nothing is reserved, and there is no `…`.
  - (b) At widths 320, 400 and 800, with a path longer than the bar, the list's right edge is within the viewport, it starts within 2px of the cursor, and `…` shows (SC-004).
  - (c) With a path that fits the bar but leaves no room for the list, the text shifts only as far as needed: the list's right edge is within 2px of the viewport's.
  - (d) Pressing Escape on (c) brings `scrollLeft` back to 0, and `…` goes.
  - (e) In (b), `input.value`, and the path passed to `go`, are whole and hold no `…`.
  - (f) In (b), Home brings `scrollLeft` to 0 and `…` goes.
  - (g) Names longer than the list's width are ellipsed, and the list is at most 60% of the bar.
  - (h) In the left half of a wide window, the list runs past the bar's own end without shifting the text.
  - (i) Narrowing the window while the list shows keeps it on screen.

### Implementation for User Story 3

- [X] T017 [US3] In `src/lib/components/PathInput.svelte`, add placement by research.md ▸ R1–R4:
  - A fixed start gutter, with the `…` in it while `scrollLeft > 0`.
  - The list's width `max-content`, at most `min(24em, 60%)`, and measured.
  - The end padding, then an explicit `scrollLeft` that keeps the cursor in what is left. Work the room out from the bar's width and the paddings, never from `clientWidth` or `scrollWidth`, which WebKit counts differently.
  - Placing again when the text, the cursor, the list's width, or the bar's or window's width changes, and on the input's `scroll`.

  Make T016 pass.

**Checkpoint**: all three stories are done.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T018 [P] Check the comments in `src/lib/components/PathInput.svelte` and `src/lib/typedPath.ts` against Conventions (Constitution IV).
- [X] T019 [P] Check in `pnpm dev` that a folder of 1,000 entries lists within half a second of its `/`, and that typing on narrows it with no visible delay (SC-003). If rendering is what's slow, record it in research.md before changing anything.
- [ ] T020 Walk through quickstart.md ▸ By hand, steps 1–8, including Firefox and Safari (or Playwright's WebKit). Record any deviation in research.md.
  - Done by script in Chromium, Firefox and WebKit, on a published tree with no session: opening, Escape, Enter, Back, completing, long paths, `100%`; and in Chromium, two panes and dark mode (research.md ▸ R12).
  - Still to do by hand, signed in: steps 1–3 in one's own tree, and step 5's users list there; switching windows and back; copying a long path; Safari itself.
- [X] T021 Run `pnpm run lint`, `pnpm run check` and `pnpm test`, and fix what this feature broke. T001 found these first: `lint` reports an unused `_` at `src/lib/gossip.ts:73`, and `check` warns of 2 unused CSS selectors. All 18 `FileView` tests passed.
  - `server`: all 1103 pass, in 6 minutes. A run cut short leaves an orphaned transaction, so let it finish.
  - `client`: all pass but two under full load, `WalletPicker` "says it's looking for wallets…" and `wallet.phone` "lists the registry's apps…", which pass on their own. The page tests also report an unhandled Svelte `invariant_violation`, with or without this feature.
  - `lint` and `check`: only what T001 found.

---

## Dependencies & Execution Order

- **Setup (T001)** comes first.
- **Foundational (T002–T003)** blocks T006 and T009, which build on the reworked crumbs.
- **US1 (T004–T009)**: T007 before T008 before T009.
- **US2 (T010–T015)** needs T008, the input. T013 before T014 before T015.
- **US3 (T016–T017)** needs T015, the list.
- **Polish (T018–T021)** comes last.

Tests in each story come before its implementation, and are seen to fail.

### Parallel Opportunities

- T004, T005 and T006 are three separate test files.
- T010 is a separate file from T011 and T012.
- T018 and T019 can run together.

`PathInput.svelte` is worked on in every story, so the implementation tasks are one after another.

## Parallel Example: User Story 1

```text
# The story's tests, together:
T004 src/lib/typedPath.test.ts
T005 src/lib/components/PathInput.svelte.test.ts
T006 src/lib/components/FileView.svelte.test.ts
```

## Implementation Strategy

### MVP (US1)

1. T001–T003: baseline, and the crumbs made ready.
2. T004–T009: the bar becomes an input and goes where it's told.
3. **Stop and validate**: quickstart.md steps 1, 2 and 7.

### Then

4. T010–T015: suggestions and completion (US2). With US1, this is everything both P1 stories ask for.
5. T016–T017: long paths and narrow windows (US3).
6. T018–T021: polish and the full manual pass.
