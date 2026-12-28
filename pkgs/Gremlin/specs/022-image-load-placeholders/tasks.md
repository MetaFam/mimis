---

description: "Task list for 022 Image Load Placeholders"
---

# Tasks: Image Load Placeholders

**Input**: Design documents from `specs/022-image-load-placeholders/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/placeheld.md](contracts/placeheld.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story's test tasks come first and must be seen to fail.

**Organization**: Tasks are grouped by user story, so each can be implemented and tested on its own. US1 and US2 are both P1 and ship together. Without US2, a failed load would keep showing the placeholder.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies).
- **[Story]**: Which user story the task belongs to (US1–US3).

## Conventions for every task

- **Code style**:
  - Two-space indent and no semicolons.
  - `if(`/`for(`/`catch(` with no space before the parenthesis.
  - Single-expression arrow bodies wrapped in parens, with the body on its own line.
  - `.method()` chain continuations not indented.
  - Trailing commas on entries that sit on their own line.
  - `#lib/…` imports with `.js` extensions, and assets as `#assets/….svg?url`.
  - Real Unicode glyphs in text.
- **Test project**: `*.svelte.test.ts` files run in the browser project `client`. Run one with `pnpm vitest --run --project client <file>`.
- **Comments**: only a non-obvious *why* (Constitution IV). Expected ones:
  - why a probe and not the visible `<img>` (partial drawing, R1)
  - why `1250px` (Chromium's lazy distance, R2)
  - why fallbacks skip the probe (they're bundled, R5)
- **The attachment owns `src`**: a placeheld `<img>` has no `src` attribute in markup. What an image is *of* is in its `data-src`, and its state is in `data-image` (contracts/placeheld.md).
- **Real pictures in tests**: successes are PNG `blob:` URLs drawn on an `OffscreenCanvas` (`convertToBlob()`), and failures are `blob:` URLs of non-image bytes. Only `decode()`'s *timing* is ever controlled (R7).
- **Component tests and the gateway**: nothing serves the test CIDs or `/api/picture/…`, so in component tests a placeheld image always ends `broken` (or `fallback`). The document-level `error` holders the old tests used (`held`) don't affect a probe, which is detached. Remove them and assert `data-src`, then `vi.waitFor` the final `data-image`.
- **Uncommitted work**: `src/lib/components/SIWE.svelte` has unrelated uncommitted changes. Leave it out of this feature's commits.

---

## Phase 1: Setup

**Purpose**: Confirm the inputs the plan relies on.

- [X] T001 Confirm `src/assets/image.svg` and `src/assets/image.broken.svg` import as `#assets/image.svg?url` and `#assets/image.broken.svg?url` through `package.json` `imports`. Confirm that `svelte` ≥ 5.29 provides `svelte/attachments` (`Attachment` type), so `{@attach}` is available. No code changes.

---

## Phase 2: Foundational

**Purpose**: Test fixtures shared by every story's attachment tests.

- [X] T002 Create `src/lib/placeheld.svelte.test.ts` with these shared helpers (no cases yet):
  - `picture()`: a fresh PNG `blob:` URL, a 2×2 `OffscreenCanvas` filled with a colour and `convertToBlob({ type: 'image/png' })`.
  - `garbage()`: a `blob:` URL of `new Blob(['not a picture'], { type: 'image/png' })`.
  - `gated()`: spies on `HTMLImageElement.prototype.decode` so each call waits on a gate the test opens, then runs the real `decode`. It returns `{ calls, open(index?) }`.
  - `img(attrs?)`: makes an `<img alt="…">` appended to `document.body`.
  - `afterEach`: restore the spies, revoke the URLs, and empty the body.

  Each case should make its own `picture()`, because decoded sources are remembered for the page's life (R3).

**Checkpoint**: fixtures in place, and story work can begin.

---

## Phase 3: User Story 1 — See that an image is on its way (Priority: P1) 🎯 MVP (with US2)

**Goal**: A network image shows `image.svg` until its picture is fully decoded, then the picture. Cached ones show at once, lazy ones wait until they're near, and a changed source only ever shows its newest picture.

**Independent Test**: With `decode` gated, a mounted image is `data-image="loading"` with the placeholder `src`. Opening the gate makes it `loaded` with the real `src`. In the app on Slow 4G, every picture tile shows the placeholder first (quickstart ▸ By hand, steps 1–3).

### Tests for User Story 1 ⚠️ (write first, see them fail)

- [X] T003 [US1] In `src/lib/placeheld.svelte.test.ts`, write `describe('loading')` with these cases, one per contracts/placeheld.md row:
  - (a) After `placeheld(src)(el)`, synchronously: `el.getAttribute('src')` is the placeholder URL, `data-image="loading"` and `data-src=src`.
  - (b) With `decode` gated, it stays `loading` until the gate opens, then becomes `loaded` with `src === src`. A visible partial picture is never set (FR-002).
  - (c) A source that decoded earlier in the same test is `loaded` synchronously on a fresh `<img>`, and `decode` isn't called again (FR-008, R3).
  - (d) With `{ remote: false }`, `src` is set at once and `data-image` is removed from an `<img>` that had one, with no `decode` call (FR-007).
- [X] T004 [US1] In the same file, write `describe('a changed source')`:
  - (a) Attach `a`, tear it down, attach `b`. With the gate, open `b` before `a`, then `a`. The final `src` is `b`, and `data-src` is `b` (FR-005).
  - (b) Attach `a` and tear it down before its gate opens. Opening it leaves `src` as the placeholder and `data-image="loading"` (spec edge case: removed before load).
- [X] T005 [US1] In the same file, write `describe('lazily')`:
  - (a) An `<img loading="lazy">` placed below a 4000px spacer stays `loading`, and `decode` isn't called after two animation frames (FR-009).
  - (b) Scrolling it into view (`el.scrollIntoView()`) calls `decode` and it ends `loaded`.
  - (c) Teardown before it nears the viewport unobserves it: scrolling afterwards calls no `decode`.
  - (d) An eager `<img>` (no `loading`) calls `decode` at once, even far below the fold.
- [X] T006 [P] [US1] In `src/lib/components/SearchResults.svelte.test.ts`, change the thumbnail assertion at about line 143 from `getAttribute('src')` to `dataset.src`, and add `data-image` is `loading` (then any end state). Keep the folder thumbnail at about line 152 asserting `src` is `Folder` with no `data-image` (FR-007). The video at about line 147 is unchanged.
- [X] T007 [P] [US1] In `src/lib/components/ChoicesTable.svelte.test.ts`, change the preview assertion at about line 78 to `dataset.src` containing `bafyA`, and assert the preview starts `loading`.
- [X] T008 [P] [US1] In `src/lib/components/WalletPicker.phone.svelte.test.ts`, change the app-icon assertion at about line 89 to `dataset.src` and assert each starts `loading`. In `src/lib/components/WalletPicker.svelte.test.ts` at about line 46, keep the browser wallets' (EIP-6963 data URI) icons asserting `src` with no `data-image`.
- [X] T009 [US1] In `src/lib/components/FileBrowser.svelte.test.ts`, switch every assertion that a tile, row or `#media` image is *of* a Content from `getAttribute('src')` to `dataset.src`. The ones found are at about lines 170, 202, 607, 674, 814, 922, 1056, 1154, 1160, 1172, 1242, 1291, 1303 and 1510; `grep -n "getAttribute('src')"` for the rest.
  - Keep `src` where it asserts a bundled icon (lines about 210, 901, 1822), and add that those have no `data-image` (FR-007).
  - Add one case: in both `icons` and `table` layouts, an image Content's tile starts `data-image="loading"` with the placeholder `src` and keeps `loading="lazy"`.
- [X] T010 [US1] In `src/lib/components/FileView.svelte.test.ts`, assert that the `#media img` at about line 128 is placeheld: it has `data-src` and `data-image`.

### Implementation for User Story 1

- [X] T011 [US1] Create `src/lib/placeheld.ts`, exporting `placeheld(src: string, { fallback, remote = true }: { fallback?: string, remote?: boolean } = {}): Attachment<HTMLImageElement>`, per contracts/placeheld.md:
  - **`remote: false`**: set `img.src` and `dataset.src`, delete `dataset.image`, and return.
  - **Decoded earlier**: check the module `const decoded = new Set<string>()`, and show the picture at once if `src` is in it.
  - **Otherwise**: show the placeholder with `loading`. Then `start()` the probe (`new Image()`, `probe.src = src`):
    - if `probe.complete && probe.naturalWidth > 0`, show the picture synchronously
    - otherwise `probe.decode().then(…)`: add to `decoded` and show it
  - **Lazy**: if `img.loading === 'lazy'`, defer `start()` to a module-level, lazily created `IntersectionObserver` with `rootMargin: '1250px'`, which keeps a `WeakMap<Element, () => void>` of starters and unobserves on start.
  - **Teardown**: set `live = false` (outcomes check it) and unobserve. Leave `src` as it is.
  - **Failures**: leave them as a stub (`catch(() => {})`) until T017.

  Make T003–T005 pass.
- [X] T012 [P] [US1] In `src/lib/components/ContentView.svelte`, replace the image view's `{src}` with `{@attach placeheld(src)}`. Keep `use:drag` and the `data-*` attributes. Make T010 pass.
- [X] T013 [P] [US1] In `src/lib/components/ChoicesTable.svelte`, replace `src={toHTTP({ cid })}` on the preview with `{@attach placeheld(toHTTP({ cid }))}`. Make T007 pass.
- [X] T014 [P] [US1] In `src/lib/components/SearchResults.svelte`, replace `src={toHTTP({ cid: thumb.cid })}` on the image thumbnail with `{@attach placeheld(toHTTP({ cid: thumb.cid }))}`. Leave the `Folder` thumbnail and the video as they are. Make T006 pass.
- [X] T015 [P] [US1] In `src/lib/components/WalletPicker.svelte`, replace the phone app icon's `src={app.icon}` with `{@attach placeheld(app.icon)}`. Leave the EIP-6963 choice icons and spinners as they are. Make T008 pass.
- [X] T016 [US1] In `src/lib/components/FileBrowser.svelte`:
  - Have `faceOf` return `remote: inline`, and `tileFor` override it with `false` where it substitutes `People`.
  - Have `entryTile` set `remote: contents ? face.remote : true`, where the picture endpoint is network-served.
  - Add `remote` to both `{#each}` destructurings.
  - On both `<img>`s (row at about line 560, tile at about line 610), replace `{src}` with `{@attach placeheld(src, { remote, ...(fallback ? { fallback } : {}) })}`. For now keep `onerror={fallBack(fallback)}`; T021 removes it.

  Make T009 pass.

**Checkpoint**: every network image shows the placeholder, then its picture. Failures still show the placeholder until US2.

---

## Phase 4: User Story 2 — Know when an image could not be shown (Priority: P1)

**Goal**: A failed load shows the broken-image picture, unless the image has a fallback (folder icon, root icon), which is tried first. A fallback that also fails shows the broken-image picture. There is never a retry loop.

**Independent Test**: A `garbage()` source ends `data-image="broken"` with `image.broken.svg`. A users-list entry whose picture endpoint fails ends `fallback` with the folder icon (quickstart ▸ By hand, step 5).

### Tests for User Story 2 ⚠️ (write first, see them fail)

- [X] T017 [US2] In `src/lib/placeheld.svelte.test.ts`, write `describe('failing')`:
  - (a) `garbage()` with no fallback ends `broken`, with `src` the broken-image URL and `data-src` still the source (FR-003).
  - (b) With `{ fallback: picture() }` it ends `fallback` with `src` the fallback (FR-003).
  - (c) In the fallback state, dispatching `error` on the `<img>` makes it `broken`. Dispatching `error` again changes nothing (FR-004, R5).
  - (d) In the `broken` state, dispatching `error` changes nothing: no loop if the broken-image asset itself fails (spec edge case).
  - (e) In the `loading` state, dispatching `error` on the `<img>` (a placeholder that failed) changes nothing, and the probe's outcome still applies.
  - (f) A failure after teardown changes nothing.
  - (g) An unreachable URL (`http://127.0.0.9/x.png`) ends `broken` too.
- [X] T018 [US2] In `src/lib/components/FileBrowser.svelte.test.ts`:
  - **Broken file (about line 179)**: rewrite "keeps a file's broken image broken, with no fallback" so that `vi.waitFor` shows `data-image="broken"` and `src` is the broken-image URL, with no folder icon.
  - **Users-list fallback (about line 1791)**: rewrite "falls back to the folder icon once…" so that it waits for `data-image="fallback"` with `src` `Folder`. A dispatched `error` then makes it `broken`, and a second one changes nothing. Retitle the case to match (019 R4 as amended by 022 FR-004).
  - **Picture endpoint (about line 1778)**: in "pictures an entry by the picture endpoint, lazily…", drop the `held` listener and assert `decodeURI(new URL(img.dataset.src, location.href).pathname)`.
- [X] T019 [US2] In `src/lib/components/FileView.svelte.test.ts` (about lines 230–245), replace the `held`/dispatched-`error` choreography:
  - The own root's `dataset.src` contains `bafyFace` and has class `picture`.
  - The foreign root's `dataset.src` pathname is the users picture endpoint.
  - `vi.waitFor` the foreign root reaching `data-image="fallback"` with `src` containing `root`.
  - `getComputedStyle(theirs).borderRadius` is `0px`, so the root icon isn't drawn round (R6).
  - The own picture, while `loading`, is still round.

### Implementation for User Story 2

- [X] T020 [US2] In `src/lib/placeheld.ts`, replace the failure stub. On rejection (if `live`):
  - **With `fallback`**: set the fallback's `src`, `data-image="fallback"`, and an `addEventListener('error', …, { once: true })` that sets the broken-image `src` and `broken` (if `live`).
  - **Without**: set the broken-image `src` and `broken`.

  Teardown removes that listener. Make T017 pass.
- [X] T021 [US2] In `src/lib/components/FileBrowser.svelte`, delete `fallBack` and the comment above it, and remove both `onerror={fallBack(fallback)}`. Make T018 pass.
- [X] T022 [US2] In `src/lib/components/Breadcrumbs.svelte`:
  - On both root `<img>`s (own at about line 94, foreign at about line 131), replace `src={… ?? root}` and `onerror={rootInstead}` with `{@attach placeheld(picture ?? root, { remote: picture != null, fallback: root })}`, using `ownPicture` for the own root.
  - Delete `rootInstead`.
  - Change the style rule `img.picture` to `img.picture:not([data-image="fallback"])`.

  Make T019 pass.

**Checkpoint**: US1 and US2 together are the shippable MVP. Every network image ends as its picture, its fallback, or the broken-image picture.

---

## Phase 5: User Story 3 — Keep working while images load (Priority: P2)

**Goal**: Click, drag, context menu and alt text behave the same on a placeholder or broken-image picture as on the loaded picture.

**Independent Test**: While a tile is `loading`, dragging it onto a breadcrumb moves it, and clicking it navigates (quickstart ▸ By hand, step 4).

These are regression guards. The same `<img>` stays in place and only its `src` changes, so they may pass at once. If one passes before the implementation, confirm it by first breaking it, for example by temporarily removing `data-id` from the tile `<img>`, and watching it fail. Then restore it.

### Tests for User Story 3

- [X] T023 [P] [US3] In `src/lib/components/FileBrowser.svelte.test.ts`, add `describe('while its picture loads')` with an image Content's tile, asserting `data-image` is `loading` or `broken` at each step:
  - (a) Clicking the tile's link navigates as an already-loaded tile would, using the same `navigateOnClick` expectation the existing navigation cases use.
  - (b) A `dragstart` from its `<img>` carries the same `kind`, `id` and `from` as the existing drag cases expect.
  - (c) A `contextmenu` on its row opens the same menu.
  - (d) `img.alt` is the entry's name in both layouts (FR-006).
- [X] T024 [P] [US3] In `src/lib/components/FileView.svelte.test.ts`, add a case: the `#media img` keeps `alt` equal to the file's name and `draggable="true"` with its `data-kind="content"`/`data-id`, while `loading` and after it ends `broken` (FR-006).

### Implementation for User Story 3

- [X] T025 [US3] If T023 or T024 fail, fix the call site so its attributes and actions stay on the placeheld `<img>`: `src/lib/components/FileBrowser.svelte` or `src/lib/components/ContentView.svelte`. Don't change `src/lib/placeheld.ts` for this.

**Checkpoint**: all three stories are done.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T026 [P] Run `grep -rn "fallBack\|rootInstead\|held = (evt" src` and expect nothing. Check that no placeheld `<img>` in `src/lib/components` still has a `src=` or `{src}` attribute.
- [X] T027 [P] Check the comments in `src/lib/placeheld.ts` against Conventions: only the three expected why-comments, and no doc block restating the signature (Constitution IV).
- [X] T028 Run `pnpm run lint`, `pnpm run check` and `pnpm test`, and fix what they report.
  - `check`: 0 errors. The 2 unused-selector warnings were already there.
  - `lint`: 1 error, which was already there and is outside this feature: `src/lib/gossip.ts:73` has an unused `_`.
  - `client` project: every placeheld test passes. These failures are outside this feature:
    - `FileBrowser` "opens an entry whose query names no author…" fails on the committed code too.
    - Three `SIWE` "errors outside a sign-in" cases fail without this feature's changes too, around the uncommitted `SIWE.svelte` edit.
    - `WalletPicker` "says it's looking for wallets…" passes alone and fails only under full-suite load.
  - The `server` (JanusGraph) and e2e projects weren't run: this feature changes no server code.
- [ ] T029 Walk through quickstart.md ▸ By hand, steps 1–6, in `pnpm dev`. Record any deviation, such as a disk-cache flash beyond one frame after a reload, in research.md ▸ R3.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001)** comes first.
- **Foundational (T002)** depends on Setup, and blocks every attachment test (T003–T005, T017).
- **US1 (T003–T016)** depends on Foundational.
- **US2 (T017–T022)** depends on T011 (the attachment exists) and T016 (FileBrowser is placeheld). It ships with US1.
- **US3 (T023–T025)** depends on T016 and T012, since it guards placeheld tiles and views.
- **Polish (T026–T029)** comes after all stories.

### Within Each Story

- Tests come before implementation, and are seen to fail.
- In US1, T011 comes before T012–T016, since every call site imports `placeheld`.
- In US2, T020 comes before T021 and T022, since the attachment must handle failure before the components' own handlers go.

### Parallel Opportunities

- T006, T007 and T008 touch different test files and can run together, alongside T003–T005, which are all in `placeheld.svelte.test.ts`. T009 and T010 are separate files too.
- After T011: T012, T013, T014 and T015 touch different components and can run together. T016 can run alongside them too (also a separate file).
- T023 and T024 can run together.
- T026 and T027 can run together.

## Parallel Example: User Story 1

```text
# Once T011 is in, wire the call sites together:
T012 ContentView.svelte
T013 ChoicesTable.svelte
T014 SearchResults.svelte
T015 WalletPicker.svelte
T016 FileBrowser.svelte
```

## Implementation Strategy

### MVP (US1 + US2)

1. T001–T002: setup and fixtures.
2. T003–T016: placeholder, then picture, at every site.
3. T017–T022: the broken-image picture and the fallbacks. US1 alone leaves failures showing the placeholder, so the two stories ship together.
4. **Stop and validate**: quickstart.md steps 1–3 and 5.

### Then

5. T023–T025: interaction guards (US3).
6. T026–T029: polish and the full manual pass.
