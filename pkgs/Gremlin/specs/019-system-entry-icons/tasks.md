---

description: "Task list for System Entry Icons"
---

# Tasks: System Entry Icons

**Input**: Design documents from `specs/019-system-entry-icons/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/pictures.md](contracts/pictures.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Each story's tests are written first and seen to fail. Two kinds of test may pass at once, and must keep passing; note any that do:

- tests for behavior an earlier phase already builds, such as US3's;
- regression guards.

**Organization**:

- **Phase 2**:
  - adds the `USERS` name constant;
  - moves `toHTTP` into its own module;
  - renders Program `{ entries }` listings as tiles (R4, R5).
- **US1 (P1)**: the system pictures from settings.
- **US2 (P1)**: users' pictures, from their published root, through `/api/picture/…`.
- **US3 (P2)**: any Program entry that walks into a tree shows the owner's picture.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US3)
- Server tests (real JanusGraph, rolled back): `npx vitest run --project server <file>`
- Client tests (browser): `npx vitest run --project client <file>`

## Code style reminders

- Two-space indentation, with a trailing comma on any array or object entry on its own line.
- `if(` and `catch(`, with no space before the parenthesis.
- Never indent `.method()` continuation lines.
- Wrap a single-expression arrow body in parentheses, with the body on its own indented line.
- `#lib/…` imports, with `.js` extensions for `.ts` modules.
- Real glyphs (… ’ “ ”) in strings and prose.

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run every test file listed in specs/019-system-entry-icons/quickstart.md that already exists, then `pnpm run check`, both from the repo root. Record any failures that predate this feature in this task's line in specs/019-system-entry-icons/tasks.md, as the baseline. **Baseline (2026-12-10)**: every existing file passes, including the perf test; `check` gives 0 errors and 2 pre-existing unused-CSS warnings.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The shared constant, a lightweight `toHTTP`, and Program `{ entries }` listings drawn as tiles in both layouts.

**⚠️ CRITICAL**: No story work can begin until this phase is complete.

### Tests for the foundation ⚠️

- [X] T002 In the `describe('the system’s folder (017 US1)')` block of src/lib/components/FileBrowser.svelte.test.ts, rewrite `it('lists a program’s entries as links into it, & nothing else')` as `it.each(['icons', 'table'])`. Set `settings.detailsView`, and find rows with `nav.details ul[data-screen="A"] > li, nav.details tbody tr`. At `['Mïmis', 'users']`, given `{ entries: [{ name: ADDRESS }] }`, assert:
  - the link text, or `.resource` text, is `0xAbC1…1111` with no `/`;
  - the link `title` is `ADDRESS`, and the href path is `/Mïmis/users/<ADDRESS>/`;
  - the `<img>` has `loading="lazy"`;
  - nothing is `draggable="true"`, a `contextmenu` isn't prevented, and no `menu.context` opens;
  - `drops` has no entry for the path;
  - `.views button` shows ▦ and ☰.

  Replace `it('shows an entry that isn’t an address whole, with no title')` with the same check for `{ entries: [{ name: 'plain' }] }` at `['Mïmis', 'users']`: the text is `plain`, and the `title` is `plain`. Run the file and see these fail.
- [X] T003 In the same block of src/lib/components/FileBrowser.svelte.test.ts:
  - add a test that dispatching `new Event('error')` on an entry tile's `<img>` makes its `src` the folder icon. Import it with `import Folder from '#assets/folder.svg?url'`;
  - check that a second `error` leaves `src` at the folder icon, with no loop;
  - in the `tiles (FR-015)` block, add a test that an ordinary file tile whose image errors keeps its `src` (R4).

  Run the file and see them fail. Depends on T002, which edits the same file. **Note**: the ordinary-file test passed at once, as a regression guard.
- [X] T004 [P] In src/lib/index.test.ts, add a test that `toHTTP` from `#lib/gateway.js` is the same function as `toHTTP` from `#lib/index.js`. Run it and see it fail, since there's no module.

### Implementation for the foundation

- [X] T005 [P] In src/lib/names.ts, export `USERS = 'users'`. In src/lib/server/programs.ts, use it in place of the `'users'` literal in `systemSpot`'s `CONTAINS` path, and leave `script: 'users'` as is. src/lib/server/programs.test.ts must pass unchanged.
- [X] T006 [P] Create src/lib/gateway.ts, and move `toHTTP` there from src/lib/index.ts with its `CID` and `settings` imports. In src/lib/index.ts, write `export { toHTTP } from '#lib/gateway.js'`, and drop imports nothing else in index.ts uses. Make T004 pass. Run `pnpm run check`.
- [X] T007 In src/lib/components/FileBrowser.svelte, move the icons `<ul data-screen="A">` and the table `<div class="table" data-screen="A">`, with the `{#if settings.detailsView === 'table'}` choice between them, into a `{#snippet layout(tiles: Array<Tile>)}`. Declare `type Tile = ReturnType<typeof tileFor>`. **Done as**: the snippet is `arranged(tiles: Array<Shown>)`, since `layout` already names the view-switching function and `Tile` the menu's type; the `.views` buttons became a `viewButtons` snippet, shared by both branches. The folder branch renders `{@render layout(tiles)}` for screen A. Keep the `.views` buttons above. Every FileBrowser test that passed in T001 must still pass.
- [X] T008 In src/lib/components/FileBrowser.svelte:
  - Add `fallback: null as string | null` to `tileFor` and `ownTile`, and import `Folder from '#assets/folder.svg?url'`.
  - Add `entryTile({ name }: { name: string })`, returning the same shape:
    - `key: name`, `own: false`, `name: shortened(name)`, `label: name`;
    - `at: [...path, name]`, with `href` and `go: enter` exactly as `tileFor` makes them;
    - `menu: undefined`, `drag: null`, `choices: 0`, `childCount: null`, `size: null`;
    - `src: Folder`, `alt: name`, `type: undefined`, `moved: undefined`;
    - `named: name`, `moves: false`, `fixed: true`, `fallback: Folder`.
  - Replace only the body of `{#snippet entries}` with the `.views` buttons and `{@render layout(entries.map(entryTile))}`. Keep the `.folders` CSS and the conglomeration's `<ul class="folders">`, which the conglomeration still uses.
  - In both `<img>`s in `layout`, add `loading="lazy"`, plus an `onerror` that sets `img.src = fallback` when the tile has a `fallback` and `img.src` isn't already it.
  - Add one why-comment: `fallback` is only for computed entries, so a broken image of a file still looks broken (R4).

  Make T002 and T003 pass. Depends on T007.

**Checkpoint**: Program listings are inert tiles in both layouts, and `USERS` and `#lib/gateway.js` exist.

---

## Phase 3: User Story 1 - `Mïmis` and `users` look like what they are (Priority: P1) 🎯 MVP

**Goal**: `Mïmis` on `/` shows the well, and `users` on `/Mïmis/` shows the people picture. Both come from settings that can be edited in the settings dialog (FR-001 to FR-005).

**Independent Test**:

1. Render `/` and `/Mïmis/` in both layouts with the default settings, and check each `src`.
2. Change `usersIcon`, and check that `users` follows it.
3. Set a URL that fails, and check the folder icon shows.

### Tests for User Story 1 ⚠️

- [X] T009 [P] [US1] Create src/lib/icons.test.ts, which runs in the server project. Test `systemIcon`:
  - `['Mïmis']` gives `settings.mimisIcon`, and `['Mïmis', 'users']` gives `settings.usersIcon`;
  - the NFD `'Mïmis'` matches too;
  - `[]`, `['docs']`, `['Mïmis', 'users', '0xabc']`, `['docs', 'Mïmis']` and `['Mïmis', 'other']` give `null`;
  - a setting of `ipfs://<cid>/a.svg` gives `toHTTP({ url })` from `#lib/gateway.js`. Use a real CIDv1, such as one from `cidFor` in `#lib/updates.js`;
  - an empty or whitespace setting gives `Folder`.

  Save and restore both settings around each test. Run it and see it fail.
- [X] T010 [P] [US1] In src/lib/components/ConfigDialog.svelte.test.ts, add `describe('the icon settings (019 FR-003)')`:
  - inputs labelled “Mïmis Icon” and “Users Icon” show `settings.mimisIcon` and `settings.usersIcon`;
  - typing and saving sets the setting, and writes `localStorage['mimis-setting-users-icon']`. Use the `prevent` pattern from `closing without saving (B7)`;
  - typing then pressing Cancel, or ✘, leaves the setting unchanged.

  Restore the settings and `localStorage` after each test. Run it and see it fail.
- [X] T011 [P] [US1] In the `describe('the system’s folder (017 US1)')` block of src/lib/components/FileBrowser.svelte.test.ts:
  - Extend ``it.each(['icons', 'table'])('shows the root’s `Mïmis` last & inert…')``. Assert that the `Mïmis` row's `<img>` `src` pathname equals `new URL(settings.mimisIcon, location.href).pathname`, and that its Children cell is empty in the table layout.
  - Add an `it.each(['icons', 'table'])`: at `['Mïmis']`, given `{ entries: [{ name: 'users' }] }`, the `users` tile's `src` pathname equals that of `settings.usersIcon`, and the tile is inert.
  - Add a test that `settings.usersIcon = '/elsewhere.svg'` before rendering shows that `src`.
  - Add a test that an `error` on the `Mïmis` image swaps it for the folder icon.

  Restore the settings afterwards. Run it and see these fail.

### Implementation for User Story 1

- [X] T012 [P] [US1] In src/env.ts, declare `PUBLIC_MIMIS_ICON` and `PUBLIC_USERS_ICON` as `{ schema: v.optional(v.string()), description: …, public: true }`, as `PUBLIC_EDITOR_URL` is. Their descriptions are “Picture for the `Mïmis` folder” and “Picture for the users directory”.
- [X] T013 [US1] In src/lib/settings.svelte.ts:
  - import `PUBLIC_MIMIS_ICON` and `PUBLIC_USERS_ICON` from `$app/env/public`. The pictures are `static/well.svg` and `static/users.svg`, so their paths are `/well.svg` and `/users.svg`;
  - add `mimisIcon: 'mimis-setting-mimis-icon'` and `usersIcon: 'mimis-setting-users-icon'` to `Settings.keys`;
  - add `PUBLIC_MIMIS_ICON || '/well.svg'` and `PUBLIC_USERS_ICON || '/users.svg'` to `Settings.defaults`;
  - add `mimisIcon = $state(this.valueOf('mimisIcon'))` and `usersIcon = $state(this.valueOf('usersIcon'))`.

  Depends on T012.
- [X] T014 [US1] In src/lib/icons.ts, export `systemIcon(at: Array<string>): string | null`:
  - Compare `at.map((name) => name.normalize('NFC')).join('/')` with `SYSTEM` and `` `${SYSTEM}/${USERS}` ``, from `#lib/names.js`.
  - Pick `settings.mimisIcon` or `settings.usersIcon` accordingly; any other path gives `null`.
  - An empty or whitespace value gives `Folder`. One starting `ipfs://` gives `toHTTP({ url })` from `#lib/gateway.js`. Any other value is returned as is.

  Make T009 pass. Depends on T005, T006 and T013.
- [X] T015 [P] [US1] In src/lib/components/ConfigDialog.svelte, add `<fieldset><legend>Icons</legend>` after “General Settings”. It holds two labelled plain text inputs, `<span>Mïmis Icon</span>` bound to `values.mimisIcon` and `<span>Users Icon</span>` bound to `values.usersIcon`, each with `placeholder="A URL or ipfs:// address…"`. Don't use `type="url"`, since a site path is valid. Make T010 pass. Depends on T013.
- [X] T016 [US1] In src/lib/components/FileBrowser.svelte, import `systemIcon`:
  - In `tileFor`, when `system` is `true`, set `src: systemIcon([...path, name]) ?? face.src`, `fallback: Folder` and `childCount: null`.
  - In `entryTile`, set `src: systemIcon(at) ?? Folder` for now. US2 replaces the second operand.

  Make T011 pass. Depends on T008 and T014.

**Checkpoint**: The well and people pictures show, follow the settings, and fall back to the folder icon. The MVP is complete.

---

## Phase 4: User Story 2 - Each user shows their picture (Priority: P1)

**Goal**: Each user in `/Mïmis/users/` shows their published root's best Content, if it's an image, loaded lazily. Everyone else shows the folder icon (FR-007, FR-009 to FR-011).

**Independent Test**: With A having published an image on their root and B nothing:

- `GET /api/picture/Mïmis/users/<A>` redirects to A's image;
- `/…/<B>` gives a `404`;
- the listing's tiles point at the endpoint.

### Tests for User Story 2 ⚠️

- [X] T017 [US2] In src/lib/server/testing.ts, give `publishTree` an optional `contents: Array<{ cid: string, type: string }>`, best first. `encodeTree` puts them on the root Spot as its own Contents, each with a Blob of that `type`, as it does for a string leaf with `text/plain`. Run src/lib/remotes/published.test.ts and src/lib/server/programs.test.ts, which must pass unchanged. **Done**: the root's Contents are chained by `after`, as real encodings rank them.
- [X] T018 [P] [US2] In src/lib/server/programs.test.ts, add `describe('pictureOf (019 R3)')`, with results from `publishedAt({ …, path: [] })` over trees made by `publishTree` and `memoryBlocks`:
  - `contents: [{ cid, type: 'image/png' }]` gives `{ cid, type: 'image/png' }`;
  - `image/svg+xml` works too;
  - `text/plain`, `video/mp4` and `application/pdf` give `null`;
  - a root with no Contents gives `null`;
  - `[text/plain, image/png]` gives `null`, since only the best counts;
  - `{ missing: … }` gives `null`.
  - **two devices**, each a separate `publishTree` call, the second newer:
    - only the older has root Contents, an image: that image;
    - the newer has a `text/plain` root Content and the older an image: `null`, as spec.md's edge case requires.

  Run it and see it fail. Depends on T017.
- [X] T019 [P] [US2] Create src/routes/api/picture/[...path]/server.test.ts. Mock `#lib/server/janusgraph.js` `g` and `#lib/server/blocks.js` `kuboBlocks` onto a rolled-back transaction and `memoryBlocks()`, as src/lib/remotes/published.test.ts does. Call the exported `GET` with `{ params: { path: 'Mïmis/users/<addr>' } }`, cast to its event type. Cover each row of specs/019-system-entry-icons/contracts/pictures.md:
  - **an image root Content**: `302`, with `location` equal to `toHTTP({ cid })` from `#lib/gateway.js` and `cache-control: no-cache`;
  - **address forms**: lowercase and checksummed addresses give the same result;
  - **no picture**: a `text/plain` root Content, a root with no Contents, and an unpublished user each give `404`;
  - **published only**: a user who added a different image to their root in the graph without publishing still gets the published CID (FR-010);
  - **republished**: a newer published picture gives the newer CID (SC-003);
  - **not entries**: `Mïmis/users` and `Mïmis/nope` give `404`;
  - **refusals**: an invalid address and an unknown user give `404`;
  - **outside the system folder**: `docs/x` gives `400`;
  - **NFD**: `Mïmis/users/<addr>` works;
  - **a missing block**: `504`;
  - **a script that isn't installed**: add `Program{script: 'none'}` under the system Spot at `Mïmis/none` with `addE('CONTAINS')`, as `programs.test.ts`'s `locate` tests do. `Mïmis/none/x` gives `500`.

  Check thrown statuses with `isHttpError` and the returned `Response` for the `302`. Run it and see it fail. Depends on T017.
- [X] T020 [P] [US2] In the `describe('the system’s folder (017 US1)')` block of src/lib/components/FileBrowser.svelte.test.ts, add an `it.each(['icons', 'table'])`. Given `{ entries: [{ name: ADDRESS }] }` at `['Mïmis', 'users']`, the tile's `<img>` `src`, decoded, has the pathname `/api/picture/Mïmis/users/<ADDRESS>`, and `loading="lazy"`. Run it and see it fail.
- [ ] T021 [P] [US2] In src/lib/server/programs.perf.test.ts, add a case beside the existing users-listing timing. Publish 20 `testAccount()`s with `publishTree`, each with `contents: [{ cid, type: 'image/png' }]`, so the timing covers the `302` path, not the quick `404`. Resolving `/api/picture/Mïmis/users/<address>` for all 20, through `GET` called in sequence, takes under 2 s in total (SC-002). Time only the `GET` calls, not the seeding. Keep the existing listing-time case unchanged as the regression guard. Run it and see it fail, since there's no route. Depends on T017. **Open (2026-12-10)**: every `GET` returns `302`, but 20 in sequence take ≈3.5 s, not under 2 s. Per request: the users script's lookup of the `User` by address ≈80 ms, and `publishedAt` ≈90 ms, which finds the author's devices by address again. The graph defines no indexes, so both scan, and the test's 10,000 users are uncommitted. Meeting 2 s needs a decision: composite indexes on `address` (and `uuid`), or a target measured as the browser loads pictures, several at once.

### Implementation for User Story 2

- [X] T022 [US2] In src/lib/server/programs.ts, export `pictureOf(result: PublishedResult): { cid: string, type: string } | null`. It returns `null` unless `'contents' in result` and `result.contents[0]?.type` matches `/^image\//`. Otherwise it returns `contents[0]`'s `{ cid, type }`. Make T018 pass.
- [X] T023 [US2] Create src/routes/api/picture/[...path]/+server.ts with `GET: RequestHandler`:
  - Split `params.path` on `/`.
  - If the first segment, in NFC, isn't `SYSTEM`, throw `error(400, …)`.
  - Run `locate({ source: g(), path })`, mapping a thrown `HttpError` with `status < 500` to `error(404, 'No picture.')`, and rethrowing anything else.
  - Without `walk`, throw a `404`.
  - Otherwise run `publishedAt({ source, blocks: kuboBlocks(), author: walk.owner, path: [] })`, then `pictureOf`, which gives a `404` on `null`.
  - Return `new Response(null, { status: 302, headers: { location: toHTTP({ cid }), 'cache-control': 'no-cache' } })`.
  - Add one why-comment: it redirects rather than streams, so a user's SVG never runs on the site's origin (R3).

  Make T019 and T021 pass. Depends on T022. **Done**: T019 passes. For T021, `systemSpot` is now memoized per traversal source, as 017 R1 intended, which took ≈85 ms off every `locate`; see T021 for what remains.
- [X] T024 [US2] In src/lib/components/FileBrowser.svelte, add `` const pictureURL = (at: Array<string>) => resolve(`/api/picture/${at.map(encodeURIComponent).join('/')}`) ``. In `entryTile`, set `src: systemIcon(at) ?? pictureURL(at)`. If `resolve`'s typing rejects the template, follow the existing `[...path]` href pattern. Make T020 pass. Depends on T016 and T023. **Done as**: `resolve('/api/picture/[...path]', { path })`, since the typed `resolve` rejects the template; it inserts params unencoded, so each segment is encoded first.

**Checkpoint**: Users with an image on their published root show it, and everyone else shows the folder icon. Names list as fast as before.

---

## Phase 5: User Story 3 - Program entries show their owner's picture (Priority: P2)

**Goal**: Any Program entry that walks into a user's tree shows that user's picture, whatever the walk's uuid or remaining path (FR-008, SC-005).

**Independent Test**: A test Program's entries:

- `pic` walks into A's tree, and A has a picture;
- `deep` walks to a uuid in A's tree, with a remaining path, to a Spot that has a `text/plain` Content of its own;
- `bare` walks into B's tree, and B has no picture;
- `more` lists.

The endpoint gives A's root picture for `pic` and `deep`, and `404` for the other two.

### Tests for User Story 3 ⚠️

- [X] T025 [P] [US3] In src/routes/api/picture/[...path]/server.test.ts, add `describe('another program’s entries (019 US3)')`:
  - **The Program**: install `Program{script: 'test'}` under the system Spot at `Mïmis/test` with `addE('CONTAINS')`, as `programs.test.ts`'s `locate` tests install `echo`.
  - **The script**: define `test` in `vi.hoisted`, in the shape of `programs.test.ts`'s `echo`, answering by the first name it is given:
    - `pic` gives `{ walk: { owner: A, path: [] } }`;
    - `deep` gives `{ walk: { owner: A, uuid: docs, path: ['guide'] } }`;
    - `bare` gives `{ walk: { owner: B, path: [] } }`;
    - `more` gives `{ list: [] }`.
  - **The mock**: in `vi.mock('#lib/server/programs.js', …)`, keep the real module, and wrap its `locate`. When `path[1]`, in NFC, is `test`, it calls the real `locate` with `scripts: { test }`. Otherwise it calls it unchanged, so T019's `users` and `none` cases keep the installed scripts.
  - **The trees**: publish A with `publishTree({ …, tree: { docs: { guide: cid } }, contents: [{ cid: image, type: 'image/png' }] })`, and B with nothing. Then `docs` is the published uuid read from `publishedAt({ source, blocks, author: A, path: [] })`: the `ids[0]` of its child named `docs`, since a published listing's `ids` are Spot uuids.
  - **The checks**:
    - `Mïmis/test/pic` and `Mïmis/test/deep` give a `302` to `toHTTP({ cid: image })`;
    - `Mïmis/test/bare` and `Mïmis/test/more` give a `404`.

  These may pass at once; note it here if so. **Note**: they passed at once.

### Implementation for User Story 3

- [X] T026 [US3] If T025 exposes a gap, such as the walk's `uuid` being used, fix it in src/routes/api/picture/[...path]/+server.ts. Otherwise mark this task done with “no change needed”. **No change needed.**

**Checkpoint**: All three stories work independently.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T027 [P] In src/lib/components/ConfigDialog.svelte, bind Details Zoom to `values.detailsZoom` instead of `settings.detailsZoom`, so Cancel discards it. Add a test beside T010's in src/lib/components/ConfigDialog.svelte.test.ts, and see it fail first. Depends on T015.
- [ ] T028 Run `pnpm run lint`, `pnpm run check`, and every test file named in specs/019-system-entry-icons/quickstart.md. Fix any new failures relative to the T001 baseline. **Open (2026-12-10)**: lint passes; `check` gives 0 errors and the 2 old warnings; the full suite passes 1,530 tests. Two fail: T021's timing, which waits on its decision, and src/lib/server/listing.perf.test.ts, at 104.7 ms against 100 ms, which reads only `listing.ts` and seeding helpers this feature didn't change.
- [ ] T029 Walk through the manual steps in specs/019-system-entry-icons/quickstart.md on the dev server. Record anything that differs from the expected results in this task's line. **Open**: it needs a wallet sign-in and a publish in a browser, so it's left for a person.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: depends on Setup, and blocks every story.
- **US1 (Phase 3)**: depends on Phase 2.
- **US2 (Phase 4)**:
  - its server work, T017–T019 and T021–T023, depends only on Phase 2;
  - T024 depends on T016, US1's FileBrowser change.
- **US3 (Phase 5)**: depends on T023.
- **Polish (Phase 6)**: depends on all stories.

### Within Each Story

- Tests are written and seen to fail before implementation.
- **Phase 2**: T002 → T003; T007 → T008.
- **US1**: T012 → T013 → T014 and T015 → T016.
- **US2**: T017 → T018, T019 and T021 → T022 → T023 → T024.

### Parallel Opportunities

- **Phase 2**: T004, T005 and T006 are different files, and can run beside T002 and T003.
- **US1**: T009, T010 and T011 are different files.
- **US2**: T018, T019 and T021 are different files once T017 is done. T020 shares FileBrowser.svelte.test.ts with US1's tests.
- **Across stories**: US2's server tasks can run beside US1 after Phase 2.

---

## Parallel Example: User Story 2

```text
First: T017 (testing.ts)
Together: T018 (programs.test.ts), T019 (api/picture server.test.ts), T020 (FileBrowser.svelte.test.ts), T021 (programs.perf.test.ts)
Then: T022 → T023 → T024
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1, then Phase 2.
2. Phase 3: the system pictures from settings.
3. Stop and validate with quickstart manual steps 1, 2, 6 and 7.

### Incremental Delivery

1. Setup and Foundational: Program listings are tiles.
2. US1: system pictures. This is the MVP.
3. US2: pictures in `/Mïmis/users/`.
4. US3: pictures for any Program's entries.
5. Polish: the Details Zoom fix, lint, check and the manual pass.

---

## Phase 7: System pictures as files (2026-12-20)

- [X] T030 [US1] Replace the `mimisIcon` and `usersIcon` settings, their environment variables, their fieldset and `systemIcon` with `/Mïmis/icons/`, seeded in src/lib/server/programs.ts from src/lib/server/systemIcons.ts (research R1 and R2). This undoes T009, T010, T013 to T015 and T011's settings cases.
- [X] T031 [US2] Send `/api/picture` the browser's gateway setting in a cookie (research R3).
