---

description: "Task list for Show the Status of Dropped Uploads"
---

# Tasks: Show the Status of Dropped Uploads

**Input**: Design documents from `specs/014-drop-upload-status/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/upload-status.md](contracts/upload-status.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III): every story includes test tasks written first and seen to fail.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- All tests run in Vitest browser mode: `npx vitest run --project client <file>`.

## Shared test helpers

T006 adds these to `src/lib/drops.svelte.test.ts`, and later stories reuse them. They follow the stand-in already used by “reports a file drop that fails” in that file:

- `fileEntry(name, { contents = 'x', fails })`: an object with `isFile: true, isDirectory: false, name`, and `file(done, fail)`, which calls `fail(new DOMException(fails, 'NotReadableError'))` when `fails` is given, and otherwise `done(new File([contents], name))`.
- `dirEntry(name, children, { fails })`: `isDirectory: true, name`, and `createReader()` returning a reader whose `readEntries(done, fail)` hands over `children` on its first call and `[]` after, or calls `fail(new DOMException(fails, 'NotReadableError'))` when `fails` is given.
- `dropEntries(target, ...entries)`: dispatches a cancelable `drop` on `target` whose `dataTransfer` is `{ types: ['Files'], items: entries.map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry })) }`.
- `afterEach` also calls `dismiss()` after letting active drops settle, so the store starts empty in each test.

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run `npx vitest run --project client` and `pnpm run check` from the repo root and record, in this task’s line, any failures that predate this feature. Baseline: 291/291 client tests pass, with 3 unhandled Svelte `invariant_violation` (“Batch has scheduled effects”) errors from `src/routes/[...path]/page.svelte.test.ts`; check has 0 errors and 3 warnings (FileBrowser `log` captured locally, unused `a.selected`, unused `#add-spot input`).

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The session store that every drop target writes to and the window reads (research R2, R6, [data-model.md](data-model.md)).

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T002 Write `src/lib/uploads.svelte.test.ts` covering the store in [contracts/upload-status.md](contracts/upload-status.md). Each test ends with `dismiss()`.
  - (a) `begin(['a', 'b'])` appends a drop with that `destination`, `reading: true`, `state: 'uploading'`, no items; sets `uploads.open`; `active()` is true.
  - (b) `drop.found('x/ü 1.txt')` appends an item `{ path: 'x/ü 1.txt', outcome: 'waiting' }`, and items keep their order.
  - (c) `item.run(work)` sets `uploading` while `work` is pending, then `added` when it resolves.
  - (d) `item.run()` resolves without throwing when `work` rejects, leaving the item `failed` with `reason` from `failureOf`.
  - (e) `drop.settle()` ends the drop `finished`, and `active()` turns false once no drop is uploading.
  - (f) With `open` cleared by `dismiss()` while active, settling the last uploading drop sets `open` again. Settling one of two drops doesn’t (FR-011).
  - (g) `dismiss()` while active keeps `drops` and clears only `open`. When idle, it empties `drops` and clears `open`.
  - (h) A second `begin()` while one is active joins the same session: both drops are in `drops` (FR-014).
  - (i) `failureOf`: an `HttpError` from `error(403, 'Not yours.')` gives `'Not yours.'`; `new TypeError('Failed to fetch')` gives `` `Unable to connect to IPFS daemon @ ${settings.ipfsAPI}.` ``; `new Error('boom')` gives `'boom'`; `'odd'` gives `'odd'`.

  Run it and see it fail.
- [X] T003 Create `src/lib/uploads.svelte.ts`, shaped like `src/lib/relocations.svelte.ts`:
  - a default-exported `$state` `{ drops, stopping: false, open: false }`;
  - `begin()`, `dismiss()`, `active()` and `failureOf()` as in the contract, with `Drop` and `UploadItem` as in the data model;
  - `found()`, `run()` and `settle()` as methods on objects kept in the `$state` array, so their changes are reactive.

  Leave `stop()` and the `stopped` state to US3. `settle()` always ends as `finished` for now. Make T002 pass.

**Checkpoint**: The store works on its own. Nothing writes to it or shows it yet.

---

## Phase 3: User Story 1 - See that a drop is uploading and when it is done (Priority: P1) 🎯 MVP

**Goal**: Dropping files or folders opens a window that names the destination, counts files found and added, names the file now uploading, lists each finished file, and ends with a summary (FR-001–FR-005, FR-009, FR-011–FR-016).

**Independent Test**: Drop a folder of 20 small files on the listing. The window opens at once, counts to `Added 20 of 20`, lists 20 ✓ lines, and ends with `Upload complete` and `20 files added to /…` (quickstart steps 1–3, 7–10).

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T004 [P] [US1] Write `src/lib/components/UploadsDialog.svelte.test.ts`. It renders `UploadsDialog` with `vitest-browser-svelte`, drives the real store from `#lib/uploads.svelte.js`, and calls `dismiss()` in `afterEach`. Cover these rows of [contracts/upload-status.md](contracts/upload-status.md):
  - (a) `begin(['photos', '2026'])` opens `dialog#uploads` (`open` attribute), with heading `Uploading to /photos/2026`. `begin([])` gives `Uploading to /`.
  - (b) While `reading`, with 3 found and 1 added: `Added 1 of 3 found so far…` and a `<progress>` with `value=1 max=3`. Once `reading` is false, `Added 1 of 3`.
  - (c) An item `run()` with a pending `work` shows `Now: trip/day 1/beach.jpg`. No `Now:` line shows when nothing is uploading.
  - (d) Finished items are listed newest first as `✓ <path>`. `waiting` items aren’t listed.
  - (e) After `settle()` with 1 item added: heading `Upload complete` and `1 file added to /photos/2026.` With 2 added: `2 files added …`. With no items: `No files were found.`
  - (f) Two drops to different destinations: heading `Uploading to 2 folders`, with `/a` and `/b` listed.
  - (g) Clicking Close while active closes the dialog, and settling the drop reopens it (FR-011). Pressing Esc does the same.
  - (h) Clicking Close when idle closes it and empties `uploads.drops` (FR-013).
  - (i) While active, `window.dispatchEvent(new Event('beforeunload', { cancelable: true }))` returns `false` (`defaultPrevented`). After settling, it returns `true` (FR-012).
  - (j) A 300-character Unicode path wraps inside the dialog: the `li`’s `scrollWidth` is at most its `clientWidth`.

  See them fail.
- [X] T005 [P] [US1] In `src/lib/drops.svelte.test.ts`, add `import uploads, { dismiss } from '#lib/uploads.svelte.js'` and the shared helpers above.
- [X] T006 [US1] In `src/lib/drops.svelte.test.ts`, add `describe('dropGenerator reports file drops (014 US1)')`:
  - (a) Dropping `fileEntry('a.txt')` and `fileEntry('b.txt')` on a target at `['a', 'b']` begins a drop with destination `['a', 'b']` before `addFiles` resolves. Use an `addFiles` held on a deferred promise, and assert `uploads.drops` has one drop with `reading` or items present while it is pending (FR-001).
  - (b) With the deferred released, both items end `added` in order, the drop is `finished`, and `reading` is false.
  - (c) A nested drop, `dirEntry('trip', [dirEntry('day 1', [fileEntry('🏖 beach.jpg')]), fileEntry('map.png')])`, gives item paths `['trip/day 1/🏖 beach.jpg', 'trip/map.png']`. `addFiles` is called with `path: ['a', 'b', 'trip', 'day 1']` and `['a', 'b', 'trip']`, each `{ onto: false, alternative: false }`.
  - (d) Top-level files keep `placeFile()` placement: with `placement: () => 'alternative'`, `addFiles` gets `{ onto: true, alternative: true }`.
  - (e) Every item is gathered before the first `addFiles` call: when `addFiles` is first called, the drop already has all its items and `reading` is false (R3).
  - (f) An empty folder, `dirEntry('none', [])`, ends a `finished` drop with no items, and `addFiles` isn’t called.
  - (g) `listing({ path: ['a', 'b'] }).refresh` is called once after the first file of each top-level folder. With two top-level folders of two files each, that is 2 calls before the drop settles and 1 after (R7).
  - (h) A Spot move (`dragSpot()`) and a Content move (`dragContent()`) leave `uploads.drops` empty (FR-015).
  - (i) A second drop while the first is held joins the same session: two drops, both counted (FR-014).

  See them fail.
- [X] T007 [P] [US1] In `src/lib/components/ChoicesTable.svelte.test.ts`, extend “are a new version of its Content, not a page’s alternative”: after the drop, `uploads.drops` holds one drop with destination `['image', 'hat']` and one item `🎩 new hat.svg` that ends `added`. Import `uploads` and `dismiss` from `#lib/uploads.svelte.js`, and call `dismiss()` in `afterEach`. See it fail.

### Implementation for User Story 1

- [X] T008 [US1] Rework `dropGenerator()` in `src/lib/index.ts` per [contracts/upload-status.md](contracts/upload-status.md):
  - remove the `log` option;
  - in `dropped()`, when there are entries, call `begin(drop.destination)`, then gather and upload;
  - **gather**: walk the entries with `readDirEntry` and `entriesOf`, calling `drop.found(relativePath)` for each file and keeping `{ item, entry, path, top, root }`; set `drop.reading = false` after;
  - **upload**: for each kept file in order, `await item.run(async () => addFiles({ files: [await fileOf(entry)], path, ...placement }))`. After the first `added` item of each top-level folder (`root`), call `listing({ path: destination }).refresh()`;
  - end with `drop.settle()` and the existing final refresh.

  Add one why-comment on gathering before uploading (R3). Make T006 and the existing move tests pass.
- [X] T009 [US1] Remove the now-unused `log` prop from `src/lib/components/FileBrowser.svelte` (its declaration and the three `dropGenerator({ log, … })` call sites) and from `src/lib/components/FileView.svelte` (its declaration and its pass to FileBrowser). In `src/routes/[...path]/+page.svelte`, stop passing `{log}` to both FileViews. The page’s own `log()` and `#logs` dialog stay for Receive Update.
- [X] T010 [P] [US1] Create `src/lib/components/UploadsDialog.svelte`, a `<dialog id="uploads">` that renders the store per the contract table:
  - **the heading**;
  - **the progress line and `<progress>`**;
  - **the `Now:` line**;
  - **the newest-first list** of finished items in an `<ol reversed>`;
  - **the summary**, pluralizing `file`/`files`;
  - **a Close button**, which calls `dismiss()` then `close()`. Handle the dialog’s `close` event (Esc) the same way.

  Also:
  - an `$effect` calls `showModal()` when `uploads.open` is set and the dialog isn’t open;
  - an `$effect` adds a `beforeunload` listener calling `preventDefault()` while `active()`, and removes it otherwise;
  - styling follows `#logs` in `+page.svelte` (`max-height: 90dvh`, scrolling list), with `overflow-wrap: anywhere` on list items.

  Run the Svelte autofixer on it. Make T004 pass.
- [X] T011 [US1] Mount `<UploadsDialog/>` in `src/routes/[...path]/+page.svelte`, beside `<ImportDirectoryDialog>`.
- [X] T012 [US1] In `addVersion()` in `src/lib/components/ChoicesTable.svelte`, wrap the upload in the store: `const drop = begin(path)`, `drop.found(file.name)`, `drop.reading = false`, `await item.run(() => addFiles(…))`, `drop.settle()`, then the existing refreshes. Keep `busy` and the “Drop one file…” `onerror`. Make T007 pass.

**Checkpoint**: A drop shows its progress and summary. The reported bug is fixed.

---

## Phase 4: User Story 2 - Learn which files failed without losing the rest (Priority: P2)

**Goal**: A failed file is marked with a readable reason, the rest keep uploading, and the summary separates added from failed (FR-006–FR-008).

**Independent Test**: Drop a folder holding one unreadable file among readable ones. That file shows ✗ with a reason, every other file ✓, and the summary reads `N files added, 1 failed.` (quickstart steps 4–5).

### Tests for User Story 2 ⚠️

- [X] T013 [P] [US2] Write `src/lib/ipfs.svelte.test.ts`:
  - mock `kubo-rpc-client` so `create()` returns `{ addAll: async function*(files) { for(const _ of files) yield { cid: { toString: () => 'bafyX' } } } }`;
  - mock `#lib/remotes/addFiles.remote.js`’s `addFiles`.

  Cover:
  - (a) `addFiles({ files: [new File(['x'], 'x.txt')], path: ['a'] })` resolves to the command’s result when it is `[{ id: 1 }]`;
  - (b) it rejects with `Error('“text/plain” can’t be a version of “image/svg+xml”.')` when the command returns `[{ error: that message }]` (FR-008);
  - (c) it rejects with the first `{ error }` when results mix successes and errors.

  See (b) and (c) fail.
- [X] T014 [P] [US2] In `src/lib/drops.svelte.test.ts`, add `describe('dropGenerator keeps going past failures (014 US2)')`:
  - (a) Five top-level files where the third is `fileEntry('c.txt', { fails: 'Can’t read c.txt' })`: four items `added`, `c.txt` `failed` with `'Can’t read c.txt'`, and `addFiles` called four times (FR-007).
  - (b) `addFiles` rejecting for `b.txt` only, with `error(500, 'Graph down.')`: `b.txt` `failed` with `'Graph down.'`, and the rest `added`.
  - (c) `addFiles` rejecting with `new TypeError('Failed to fetch')`: the reason names `settings.ipfsAPI` (FR-006).
  - (d) A folder whose reader fails, `dirEntry('locked', [], { fails: 'Permission denied' })`, beside `fileEntry('ok.txt')`: one item `locked` `failed` with `'Permission denied'`, and `ok.txt` `added` (R3).
  - (e) None of these calls `onerror`.

  Rewrite the existing “reports a file drop that fails” test in the same file to expect the item `x.txt` to be `failed` with `'IPFS is down.'` and `onerror` not called. See them fail.
- [X] T015 [P] [US2] In `src/lib/components/UploadsDialog.svelte.test.ts`, add:
  - (a) a failed item is listed as `✗ <path>` with its reason in a separate element (contract);
  - (b) after `settle()` with 18 added and 2 failed: `18 files added, 2 failed.` With 1 and 1: `1 file added, 1 failed.`;
  - (c) failed items stay listed after settling until Close (FR-013).

  See them fail.
- [X] T016 [P] [US2] In `src/lib/components/ChoicesTable.svelte.test.ts`, change “report a version the Spot refuses”. The test mocks `#lib/ipfs.js`, whose `addFiles()` now throws on a refusal (T017), so make the mock reject with `new Error('“text/plain” can’t be a version of “image/svg+xml”.')` instead of resolving to `[{ error: … }]`. Expect the store’s item `hat.txt` `failed` with that reason, and `onerror` not called. See it fail.

### Implementation for User Story 2

- [X] T017 [US2] In `addFiles()` in `src/lib/ipfs.ts`, after `filesToSpot(…)` resolves, throw `new Error(String(found.error))` for the first result that is an object with `error`. Add a why-comment: the command reports per-file refusals as values, and a refusal must never pass as added (R4). Make T013 pass.
- [X] T018 [US2] In `src/lib/index.ts`, make the gather step catch a rejected `entriesOf()` for a folder: record `drop.found(folderPath)` and fail it at once with `failureOf(err)` (via `item.run(() => Promise.reject(err))`), then go on with its siblings. Make T014 pass (T014 (a)–(c) should already pass through `run()` once T017 is in).
- [X] T019 [P] [US2] In `src/lib/components/UploadsDialog.svelte`, render failed items as `✗ <path>: <span class="reason">…</span>`, and the summary as `A file(s) added, X failed.` when any failed. Make T015 pass.
- [X] T020 [P] [US2] In `src/lib/components/ChoicesTable.svelte`, delete `addVersion()`’s own `'error' in added` check, since `addFiles()` now throws. Its failure now lands on the store item. Make T016 pass.
- [X] T021 [P] [US2] In `src/lib/components/ImportDirectoryDialog.svelte`, replace `doImport()`’s inline `Failed to fetch` mapping with `log(failureOf(err))`, importing `failureOf` from `#lib/uploads.svelte.js`.

**Checkpoint**: Failures are visible per file and never stop the rest.

---

## Phase 5: User Story 3 - Stop a drop partway (Priority: P3)

**Goal**: Stop prevents any further file from starting. Files already added stay, and the summary reports the stop (FR-010, SC-005).

**Independent Test**: Drop a folder of 200 files, press Stop after about 10. No more are added, and the window reads `Upload stopped` and `Stopped after adding N files.` (quickstart step 6).

### Tests for User Story 3 ⚠️

- [X] T022 [P] [US3] In `src/lib/uploads.svelte.test.ts`, add:
  - (a) `stop()` sets `uploads.stopping`;
  - (b) `settle()` after `stop()` ends the drop `stopped`, and its unrun items stay `waiting`;
  - (c) `begin()` when idle clears `stopping` left by an earlier session. `begin()` while active keeps it.

  See them fail.
- [X] T023 [P] [US3] In `src/lib/drops.svelte.test.ts`, add `describe('dropGenerator stops (014 US3)')`:
  - (a) With five files and `addFiles` held per call, call `stop()` while the second is uploading, then release. Exactly two items are `added`, three stay `waiting`, `addFiles` was called twice, and the drop is `stopped` (SC-005).
  - (b) `stop()` while folders are still being read (a `dirEntry` whose `readEntries` is held) means no further folder batch is read and no `addFiles` call is made.
  - (c) Two concurrent drops both stop.

  See them fail.
- [X] T024 [P] [US3] In `src/lib/components/UploadsDialog.svelte.test.ts`, add:
  - (a) a Stop button shows while active and calls `stop()` when clicked;
  - (b) once stopping, it is disabled and reads `Stopping…`;
  - (c) after a stopped `settle()` with 10 added: heading `Upload stopped`, `Stopped after adding 10 files.`, and no Stop button;
  - (d) no Stop button shows after a `finished` drop.

  See them fail.

### Implementation for User Story 3

- [X] T025 [US3] In `src/lib/uploads.svelte.ts`, add `stop()`. Have `settle()` end as `stopped` when `uploads.stopping` is set, and `begin()` clear `stopping` when nothing is active. Make T022 pass.
- [X] T026 [US3] In `src/lib/index.ts`, check `uploads.stopping` before each upload and before each `entriesOf()` batch in the gather, breaking out when set. Make T023 pass.
- [X] T027 [P] [US3] In `src/lib/components/UploadsDialog.svelte`, add the Stop button (`Stop`, or `Stopping…` and disabled once `uploads.stopping` is set), shown only while `active()`, and the stopped heading and summary. Make T024 pass.

**Checkpoint**: All three stories work independently.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T028 Remove debug-only progress logging made redundant by the window: the `if(settings.debugging) log?.(…)` block is already gone with T008. Keep the `console.debug` calls in `src/lib/ipfs.ts` and `src/lib/remotes/addFiles.remote.ts`, which are for developers (spec edge case “Developer logging”). Confirm no user-facing progress or failure is reported only to the console: `grep -n "console\." src/lib/index.ts src/lib/components/ChoicesTable.svelte`.
- [X] T029 Run `pnpm run lint && pnpm run check && pnpm test` from the repo root. All must pass, apart from failures recorded in T001 and the known flaky timing and concurrency tests. Result: lint clean; check 0 errors, 2 pre-existing warnings; 1178/1179 unit tests pass, the one failure being the timing test `listing.perf.test.ts`, which passes alone; the 3 baseline page errors remain; e2e passes.
- [ ] T030 Walk through manual steps 1–11 in `specs/014-drop-upload-status/quickstart.md` on `pnpm dev`, signed in, with Kubo running (and stopped, for step 4).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup. Blocks every story: all of them write to or read the store.
- **US1 (Phase 3)**: after Phase 2.
- **US2 (Phase 4)**: after Phase 2 for T013/T017 (ipfs.ts) and T021 (ImportDirectoryDialog). T014, T018, T019, T020 build on US1’s `dropGenerator`, dialog and ChoicesTable changes, so do them after US1.
- **US3 (Phase 5)**: T022/T025 (store) after Phase 2. T023/T026 and T024/T027 after US1.
- **Polish (Phase 6)**: last.

### Within Each Phase

- Tests are written and fail before implementation: T002 → T003; T004–T007 → T008–T012; T013–T016 → T017–T021; T022–T024 → T025–T027.
- T008 before T009 (FileBrowser stops passing `log` once `dropGenerator` no longer takes it).
- T010 before T011.
- T017 before T020 (ChoicesTable relies on `addFiles()` throwing).

### Parallel Opportunities

- **US1 tests**: T004 (dialog test), T005/T007 (drop and ChoicesTable test files) touch different files.
- **US1 implementation**: T010 (new dialog) runs beside T008 (`index.ts`).
- **US2**: T013, T015, T016 are separate files. T014 shares `drops.svelte.test.ts` with nothing else in this phase. T019, T020 and T021 are separate files.
- **US3 tests**: T022, T023, T024 are three different files.

---

## Parallel Example: User Story 1

```bash
# Tests first, in separate files:
Task: "T004 UploadsDialog tests in src/lib/components/UploadsDialog.svelte.test.ts"
Task: "T005–T006 drop status tests in src/lib/drops.svelte.test.ts"
Task: "T007 version-drop store test in src/lib/components/ChoicesTable.svelte.test.ts"

# Then implementation:
Task: "T008 dropGenerator gather → upload in src/lib/index.ts"
Task: "T010 UploadsDialog in src/lib/components/UploadsDialog.svelte"
```

## Parallel Example: User Story 2

```bash
Task: "T013 addFiles refusal tests in src/lib/ipfs.svelte.test.ts"
Task: "T015 failed rows & summary in src/lib/components/UploadsDialog.svelte.test.ts"
Task: "T016 refused version in src/lib/components/ChoicesTable.svelte.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1: Setup (T001).
2. Phase 2: the store (T002–T003).
3. Phase 3: US1 (T004–T012).
4. **Stop and validate**: quickstart steps 1–3 and 7–10. Because `run()` never rethrows, a failure already no longer stops the drop, but refusals can still show as ✓ until US2.

### Incremental Delivery

1. Setup + store → foundation ready.
2. US1 → the window shows progress and a summary (MVP).
3. US2 → failures are honest and readable.
4. US3 → Stop.
5. Polish → full test suite and the manual walkthrough.

---

## Notes

- Code style: two-space indents, `if(`/`for(`/`catch(` with no space, unindented `.method()` chain continuations, single-expression arrow bodies in parens on their own line, trailing commas on own-line entries, `#lib/…` imports with `.js` extensions.
- Prose in the window uses real glyphs (`…`, `✓`, `✗`, `’`), never ASCII stand-ins.
- Commit after each phase’s checkpoint.
