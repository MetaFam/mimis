---

description: "Task list for Consistent Dialog Buttons & a ✘ to Close"
---

# Tasks: Consistent Dialog Buttons & a ✘ to Close

**Input**: Design documents from `specs/015-dialog-button-layout/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/dialog-chrome.md](contracts/dialog-chrome.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story’s tests are written first and seen to fail.

**Organization**: Tasks are grouped by user story. Both stories are P1, and each can ship alone: US1 is the layout and colors, US2 is the ✘.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2)
- All tests run in Vitest browser mode: `npx vitest run --project client <file>`.

## The shared harness (`src/lib/components/dialogChrome.svelte.test.ts`)

T002 creates this file, and both stories add `describe` blocks to it. It begins with `import '../../routes/app.css'`, so the global styles apply (R6). It exports nothing. Its core is `const dialogs: Array<Case>`, one entry per row of [data-model.md](data-model.md):

```ts
type Case = {
  name: string                                   // e.g. 'Rename'
  open: () => Promise<HTMLDialogElement>         // renders & shows it, resolves once `open`
  applied: () => boolean                         // true if the dismissed work happened anyway (B2)
  focused: (dialog: HTMLDialogElement) => Element // where focus should be on open (B4)
  disable?: (dialog: HTMLDialogElement) => void   // puts the action in its disabled state (C3)
}
```

How to open each one (mocks are `vi.hoisted` + `vi.mock`, as in the existing tests):

- **Add Spot**: render `NewSpot`, then call `showModal()` on `document.querySelector('#add-spot')`. Mock `#lib/remotes/spotId.remote.js`, `#lib/remotes/upsertSpot.remote.js` and `#lib/remotes/listing.remote.js`. `applied` reports whether `upsertSpot` was called, and `disable` empties the path.
- **Add Files**: `NewFiles`, `#add-files`, and `showModal()`. Mock `#lib/ipfs.js` `addFiles`; `applied` reports whether it was called. `disable` is already true, because no files are chosen.
- **Directory to Spider**: `ImportDirectoryDialog` with `path: []`, `#begin-dir`, and `showModal()`. Mock `#lib/dirHandles2JSTree.js` `spiderDirHandles`; `applied` reports whether it was called. Before rendering, stub `window.showDirectoryPicker` so the supported branch renders. `disable` is already true, because no directory is chosen.
- **Files to Import**: render `ImportDirectoryDialog`, stub `showDirectoryPicker` to resolve a fake handle, and have the `spiderDirHandles` mock resolve a one-file `DirNode`. Click Select Directory, then Spider, and wait for the `Files to Import` legend. Mock `#lib/fileTree2CIDTree.js` `fileTreeToCIDTree`; `applied` reports whether it was called.
- **Regex to Unselect, Clear Unselected**: from Files to Import, click the Filter or Erase tool button. `applied` reports whether the file tree changed: count the checked boxes and `li`s in `#files` when it opens, and compare.
- **Rename**: render as `RenameDialog.svelte.test.ts` does, with the same mocks. `applied` reports whether `renameSpot` was called, and `disable` types `''`.
- **Settings**: render `ConfigDialog`, then `#config` and `showModal()`. `applied` reports whether a `vi.spyOn(settings, 'save')` from `#lib/settings.svelte.js` was called.
- **Publish**: render `PublishDialog` with `me: ME`, using the mocks from `PublishDialog.svelte.test.ts`, then `#publish` and `showModal()`. `applied` reports whether `preparePublish` or `signTypedData` was called. `disable` leaves `staged` empty.
- **Connection-error prompt**: set `settings.janusGraphURL = 'ws://dead:1'` and `settings.publicJanusGraphURL = 'wss://public:2'`, then render `ErrorDialog` with `error: 'Connection Error: refused'`. Its effect calls `showModal()`. `applied` reports whether `settings.janusGraphURL` is no longer `'ws://dead:1'`.

Shared helpers in the same file:

- `close(dialog) => dialog.querySelector(':scope > button.close')`
- `action(dialog)` and `dismiss(dialog)`: the `button.add` and `button.cancel` of the dialog’s own bottom menu, the last `menu` that contains both.
- `reference(cls)`: appends a detached `<button class={cls}>` to `document.body` and returns `getComputedStyle(...).backgroundColor`, for C1 and C2.
- `scheme(value)`: sets `document.documentElement.style.colorScheme = value`.
- `afterEach`: `document.body.innerHTML = ''`, reset `colorScheme`, clear mocks, and restore `settings`.

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run `npx vitest run --project client` and `pnpm run check` from the repo root. Record any failures that predate this feature in this task’s line. Spec 014 is still uncommitted, so its state counts as the baseline. Baseline: 350/350 client tests pass, with 3 unhandled Svelte `invariant_violation` errors from `src/routes/[...path]/page.svelte.test.ts`. The check has 0 errors and 2 warnings (unused `a.selected` in FileBrowser, unused `#add-spot input` in the page).

---

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T002 Create `src/lib/components/dialogChrome.svelte.test.ts` with the `Case` table, the per-dialog `open` functions and the helpers described in “The shared harness” above. Add one `describe('opening', …)` that only asserts each case’s `open()` resolves an open dialog and that `focused(dialog)` is `document.activeElement`. This must **pass** before any change, because it pins today’s focus behavior for B4. Fix the harness, not the components, until it does.

**Checkpoint**: All 10 dialogs open in the harness, and their focus is recorded.

---

## Phase 3: User Story 1 - Find the buttons in the same place in every dialog (Priority: P1) 🎯 MVP

**Goal**: In all 10 dialogs, a red dismiss button and then a green action sit together at the bottom right, in both color schemes. A disabled action stays green but dimmed.

**Independent Test**: The US1 rows of the contract (S4, L3–L6, C1–C3) pass for every case. Quickstart steps 1, 4 (layout), 5 (layout), 6 and 8 hold by eye.

### Tests for User Story 1 ⚠️

> Write these first and confirm they FAIL (Rename, the prompt, Settings and Clear Unselected should fail) before implementing.

- [X] T003 [US1] In `src/lib/components/dialogChrome.svelte.test.ts`, add `describe.each(dialogs)('layout: %s', …)` covering:
  - S4: `action` precedes `dismiss` in the markup (`compareDocumentPosition`).
  - L3: `dismiss.right <= action.left`, and their `top`s are equal.
  - L4: `menu.getBoundingClientRect().right - action.right <= 1`.
  - L6: no element of the menu’s form lies below the menu’s `bottom`.
  - L5: at `page.viewport(280, 600)` (`import { page } from 'vitest/browser'`), every menu button’s `right` is within 1 px of the menu’s `right` or of the next button’s `left`.
  
  Reset the viewport in `afterEach`.
- [X] T004 [US1] In the same file, add `describe.each(dialogs)('color: %s', …)` that, for `scheme('light')` and then `scheme('dark')`, covers:
  - C1: `getComputedStyle(action).backgroundColor === reference('add')`.
  - C2: `getComputedStyle(dismiss).backgroundColor === reference('cancel')`.
  - C3, for cases with `disable`: after `disable(dialog)`, the action is `disabled`, C1 still holds, and `Number(getComputedStyle(action).opacity) < 1`.
  
  Also add one assertion that the two references differ in each scheme (FR-005).
- [X] T005 [P] [US1] In `src/lib/components/RenameDialog.svelte.test.ts`, add “shows Cancel then Rename at the right”: Rename has class `add` and Cancel has class `cancel`, and in the menu’s markup `button.add` comes before `button.cancel`. Keep the existing focus test (`opens with the name filled in & selected`) unchanged, as the FR-011 guard.

### Implementation for User Story 1

- [X] T006 [US1] In `src/routes/app.css`:
  - Add `flex-wrap: wrap` to `form { & menu { … } }`, with a one-line why-comment: “row-reverse makes flex-start the right edge, so action-first markup shows Cancel · Action at the right”.
  - Delete the duplicate `.adder { & menu { … } }` block.
  - Change `button:disabled { … }` to `:where(button:disabled) { … }`.
  - Add `button:is(.add, .cancel):disabled { opacity: 0.5; }`.
- [X] T007 [P] [US1] In `src/lib/components/RenameDialog.svelte`, reorder the menu to `<button type="submit" class="add" …>Rename</button>` then `<button type="button" class="cancel" …>Cancel</button>`. Delete the `menu { … }` rule from `<style>`.
- [X] T008 [P] [US1] In `src/lib/components/ConfigDialog.svelte`, delete the `form > menu { … }` rule, including its `&:first-of-type { margin-inline-start: auto }`, from `<style>`.
- [X] T009 [P] [US1] In `src/lib/components/PublishDialog.svelte`, delete the `menu { … }` rule from `<style>`.
- [X] T010 [P] [US1] In `src/lib/components/ErrorDialog.svelte`, in the `#janus-graph-url` form, reorder the menu to `<button class="add">Ok</button>` then `<button class="cancel">Cancel</button>`. The Cancel *behavior* is fixed in US2 (T020). Delete the `menu { … }` rule from `<style>`.
- [X] T011 [P] [US1] In `src/lib/components/FileTree.svelte`, in the Clear Unselected dialog, add `class="add"` to Clear and `class="cancel"` to Cancel.
- [X] T012 [US1] Run `npx vitest run --project client src/lib/components/dialogChrome.svelte.test.ts src/lib/components/RenameDialog.svelte.test.ts`. All layout and color rows must pass for all 10 cases. Then check that the out-of-scope menus did not move: in `src/routes/[...path]/page.svelte.test.ts` or by eye, the Logs dialog’s Close and the import log’s Clear stay at the left because of `div.spacer`.

**Checkpoint**: US1 is complete. The buttons are consistent everywhere, and nothing has a ✘ yet except Publish’s old header one.

---

## Phase 4: User Story 2 - Close a dialog from its corner (Priority: P1)

**Goal**: Every dialog in scope has a ✘ in its upper-right corner. The ✘ does exactly what the dismiss button does, overlaps nothing, works by keyboard, and doesn’t take focus on open.

**Independent Test**: The US2 rows of the contract (S1–S3, L1–L2, B1–B8) pass for every case. Quickstart steps 1–5, 7 and 9 hold by eye.

### Tests for User Story 2 ⚠️

> Write these first and confirm they FAIL before implementing. They all fail, because no `button.close` exists, and Publish’s ✘ has no class or label.

- [X] T013 [US2] In `src/lib/components/dialogChrome.svelte.test.ts`, add `describe.each(dialogs)('✘: %s', …)` covering:
  - S1: `dialog.lastElementChild` is `close(dialog)`.
  - S2: its `textContent` is `✘`, and `page.getByRole('button', { name: 'Close dialog' })` scoped to the dialog finds exactly it.
  - S3: `type === 'button'`, and clicking it fires no `submit` on any form in the dialog.
  - L1: `dialog.right - close.right` and `close.top - dialog.top` are both `<=` one `em` of the dialog’s computed font size.
  - L2: its rect doesn’t intersect the first `h2, legend, label` in the dialog, at the default viewport and at 280 px.
  - B1: a click leaves `dialog.open === false`.
  - B2: `applied()` is false.
  - B3: after reopening, focus the ✘ via `userEvent.tab()` until it’s active, then press `{Enter}`; the dialog closes. Repeat with `{ }` (Space).
  - B4: on open, `document.activeElement === focused(dialog)` and `!== close(dialog)`.
- [X] T014 [P] [US2] Create `src/lib/components/FileTree.svelte.test.ts`. Render `FileTree` with a two-file `DirNode` (one name Unicode, e.g. `héllo.txt`) and `onsubmit` and `oncancel` spies. Cover:
  - B5: open Filter, leave the `required` regex field empty, and click Cancel. The Regex dialog closes.
  - B6: open Filter, click its ✘. Only the Regex dialog closes, both files stay selected, and `oncancel` is not called. Repeat for Erase’s ✘ and Cancel: no node removed.
  - Unselect with a regex matching one file still unselects only it, and Clear still removes unselected nodes, as regression guards for removing the `'cancel'` checks.
- [X] T015 [P] [US2] Create `src/lib/components/ErrorDialog.svelte.test.ts`. With `settings.janusGraphURL !== settings.publicJanusGraphURL` and `error = 'Connection Error: …'`, cover:
  - B8: Cancel closes the dialog, leaves `settings.janusGraphURL` unchanged, and clears the bound `error`. The same holds for ✘.
  - Ok still sets `settings.janusGraphURL` to the input’s value.
  - With a non-connection error, only the plain Ok form shows, and no `button.close` is rendered (the spec scopes the plain notice out).
- [X] T016 [P] [US2] In `src/lib/components/ConfigDialog.svelte.test.ts`, add B7. Open `#config`, toggle Debug Logging, then click ✘. Reopen: the checkbox shows the saved value, and `settings.save` is not called. Repeat closing with Cancel, and with `userEvent.keyboard('{Escape}')`. Also check that Save, then reopen, shows the new value (the revert in `onclose` must not undo a save).
- [X] T017 [P] [US2] In `src/lib/components/RenameDialog.svelte.test.ts`, add “✘ closes without renaming”: type `hats`, click `button.close`. Expect `renameSpot` not called, `onclose` called, and the dialog closed.
- [X] T018 [P] [US2] In `src/lib/components/PublishDialog.svelte.test.ts`, add “✘ closes without publishing”: open, click `button.close`. Expect the dialog closed, and `preparePublish` and `signTypedData` not called. Also update any existing query for the `✘` text to the `Close dialog` name.

### Implementation for User Story 2

- [X] T019 [US2] In `src/routes/app.css`, add the shared ✘ rules:
  - `dialog > button.close { position: absolute; inset-block-start: 0.25em; inset-inline-end: 0.25em; background: transparent; border: none; cursor: pointer; }`.
  - `dialog:has(> button.close) { padding-block-start: 2em; }`, so the ✘ has its own band (FR-013).
  
  Add a one-line why-comment where each dialog places its ✘: last, so the modal focusing steps keep focusing the first field. Done in `app.css`, above the rule. Also added: `fieldset { min-inline-size: 0 }` and `dialog input { min-inline-size: 0; max-inline-size: 100% }`. At 280 px, Add Spot, Regex to Unselect and the prompt overflowed sideways, and the scroll container then pulled the absolute ✘ inward (L1).
- [X] T020 [P] [US2] In `src/lib/components/ErrorDialog.svelte`:
  - Add `function dismiss() { error = null; dialog?.close() }`.
  - Make the prompt’s Cancel `type="button" onclick={dismiss}`.
  - Inside the connection-error `{#if}` branch, after the form, add `<button type="button" class="close" aria-label="Close dialog" onclick={dismiss}>✘</button>`. This is still a direct child of `<dialog>`, since `{#if}` adds no element.
- [X] T021 [P] [US2] In `src/lib/components/RenameDialog.svelte`, add `<button type="button" class="close" aria-label="Close dialog" onclick={() => dialog?.close()}>✘</button>` as the last child of `<dialog>`.
- [X] T022 [P] [US2] In `src/lib/components/ConfigDialog.svelte`:
  - Add `onclose={() => (values.values = settings)}` to the `<dialog>`.
  - Make Cancel `type="button" command="close" commandfor="config" class="cancel"`, with no `onclick`.
  - Add `<button type="button" class="close" aria-label="Close dialog" command="close" commandfor="config">✘</button>` as the dialog’s last child.
- [X] T023 [P] [US2] In `src/lib/components/PublishDialog.svelte`:
  - Replace the `<header>…</header>` with just the `<h2>Publish</h2>`.
  - Add `<button type="button" class="close" aria-label="Close dialog" command="close" commandfor="publish">✘</button>` as the dialog’s last child, after `<output>`.
  - Delete the `header { … }` rule from `<style>`.
- [X] T024 [P] [US2] In `src/lib/components/NewSpot.svelte` and `src/lib/components/NewFiles.svelte`, add `<button type="button" class="close" aria-label="Close dialog" command="close" commandfor="add-spot">✘</button>` (`add-files` in NewFiles) as the dialog’s last child. Delete the now-dead `submitter.value !== 'cancel'` branch in `addSpot` and `filesAdded`, since their Cancel is `type="button"`. Delete NewSpot’s empty `<style></style>`.
- [X] T025 [P] [US2] In `src/lib/components/ImportDirectoryDialog.svelte`:
  - Make the Spider-step Cancel `type="button" class="cancel" onclick={close}`, dropping `name` and `value`.
  - Delete the `if(submitter.value !== 'cancel') … else { dir = undefined; self?.close() }` branching in `beginSpider`, keeping only the spider path. Also delete the dead `'cancel'` check in `doImport`.
  - Add `<button type="button" class="close" aria-label="Close dialog" onclick={close}>✘</button>` as the last child of `#begin-dir`, so there is one ✘ for every state.
- [X] T026 [P] [US2] In `src/lib/components/FileTree.svelte`:
  - In both the Regex and Clear dialogs, make Cancel `type="button" class="cancel" onclick={() => regexDialog?.close()}` (`eraseDialog` for Clear), and add `<button type="button" class="close" aria-label="Close dialog" onclick={…same…}>✘</button>` as each dialog’s last child.
  - Delete the `submitter.value !== 'cancel'` checks in `regexFilter` and `clearUnselected`, keeping their bodies unconditional.
- [X] T027 [US2] Run `npx vitest run --project client src/lib/components/dialogChrome.svelte.test.ts src/lib/components/FileTree.svelte.test.ts src/lib/components/ErrorDialog.svelte.test.ts src/lib/components/ConfigDialog.svelte.test.ts src/lib/components/RenameDialog.svelte.test.ts src/lib/components/PublishDialog.svelte.test.ts`. Everything passes, including T002’s focus pins and US1’s layout and color rows.

**Checkpoint**: Both stories are complete. All 10 dialogs share the layout, colors and ✘.

---

## Phase 5: Polish & Cross-Cutting Concerns

- [X] T028 Run `pnpm run lint && pnpm run check && pnpm test` from the repo root, and fix anything this feature introduced. Compare against T001’s baseline. Lint was clean, after adding the `.vercel/` build output to `globalIgnores` in `eslint.config.ts`. The check matches the baseline: 0 errors and the same 2 warnings. Client: 510 passed, 8 skipped, with the same 3 pre-existing `invariant_violation` errors from `page.svelte.test.ts`. Server: 1 failure, `listing.perf.test.ts` SC-003 at 105 ms against a 100 ms limit. It is a graph timing check this feature doesn’t touch. The e2e step builds, but no `*.e2e.*` files exist.
- [ ] T029 Walk through [quickstart.md](quickstart.md) steps 1–9 in `pnpm dev`, in light and dark schemes. Record any mismatch in this task’s line and fix it. Partly done: screenshots of Add Spot, Files to Import, Rename, Settings, Publish and the prompt, light and dark, were rendered in Chromium with `app.css` and looked as specified. The signed-in walk-through in `pnpm dev`, including step 7’s dead JanusGraph URL, is still to do by hand.
- [X] T030 [P] Review the diff against Constitution II and IV:
  - No leftover `submitter.value === 'cancel'` in an in-scope dialog: `grep -rn "'cancel'" src/lib/components`.
  - No local `menu` rules remain in the edited dialogs.
  - Only the two planned why-comments were added.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001)**: none.
- **Foundational (T002)**: after T001. It blocks both stories, which both extend the harness.
- **US1 (T003–T012)** and **US2 (T013–T027)**: each starts after T002. They touch some of the same files (RenameDialog, ConfigDialog, PublishDialog, ErrorDialog, FileTree, app.css), so run them in order (US1 then US2) unless the edits are coordinated.
- **Polish (T028–T030)**: after both stories.

### Within Each Story

- Tests (T003–T005; T013–T018) come before implementation, and are seen to fail.
- `app.css` (T006; T019) first, then the component edits, which are [P] across files, then the story’s run task (T012; T027).
- T010 (prompt reorder) before T020 (prompt behavior), since they edit the same file.

### Parallel Opportunities

- US1: T005 runs beside T003 and T004, which share a file. T007–T011 are five different files.
- US2: T014–T018 are five different test files. T020–T026 are seven different component files.

## Parallel Example: User Story 2

```text
# Tests, after T013:
T014 FileTree.svelte.test.ts · T015 ErrorDialog.svelte.test.ts · T016 ConfigDialog.svelte.test.ts · T017 RenameDialog.svelte.test.ts · T018 PublishDialog.svelte.test.ts

# Components, after T019:
T020 ErrorDialog · T021 RenameDialog · T022 ConfigDialog · T023 PublishDialog · T024 NewSpot+NewFiles · T025 ImportDirectoryDialog · T026 FileTree
```

## Implementation Strategy

### MVP First (User Story 1)

1. T001–T002: baseline and harness.
2. T003–T012: consistent placement and colors. Most of it is deleting local CSS.
3. **Stop and validate**: quickstart steps 1, 4, 5, 6 and 8 for layout. This alone answers the first half of the request.

### Incremental Delivery

1. Add US2 (T013–T027): the ✘, plus the two Cancel bug fixes (FR-012, FR-015) it brings.
2. Finish with polish (T028–T030).
