---

description: "Task list for Welcome, Sign-In, & Published Links"
---

# Tasks: Welcome, Sign-In, & Published Links

**Input**: Design documents from `specs/011-welcome-sign-in/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/links.md](contracts/links.md), [contracts/remotes.md](contracts/remotes.md), [contracts/ui.md](contracts/ui.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story includes test tasks, written first & seen to fail.

**Organization**: Tasks are grouped by user story, so each can be implemented & tested independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies on incomplete tasks).
- **[Story]**: the user story the task belongs to (US1–US6, as in spec.md).
- **Server tests**: `pnpm test:unit --run --project server <file>`, against a real JanusGraph in a rolled-back `transaction()`, with `memoryBlocks()` filled by the real `prepare()` / `commit()` (see the `publish()` helper in `src/lib/server/publish.test.ts`).
- **Client tests**: `pnpm test:unit --run --project client <file>`, with remotes mocked through `vi.mock` & `SIWE` replaced by `src/routes/[...path]/SIWE.stub.svelte`, as in `src/routes/[...path]/page.svelte.test.ts`.
- **Code style**:
  - two-space indents & trailing commas;
  - `if(` / `for(` with no space;
  - `#lib/…js` imports;
  - real glyphs (’ … →), never ASCII stand-ins;
  - comments only for non-obvious whys.

---

## Phase 1: Setup

**Purpose**: A known baseline

- [X] T001 Run `pnpm test:unit --run`, `pnpm run check` & `pnpm run lint` before any change, & note failures that predate this feature (e.g. the timing-sensitive `src/lib/server/listing.perf.test.ts`), so they aren’t attributed to it Baseline (2026-12-05): 921 of 922 tests pass, the one failure being `listing.perf.test.ts`’s SC-003 timing; `check` gives 3 warnings (2 in `FileBrowser.svelte`, 1 in `+page.svelte`) & no errors; `lint` is clean.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The link & URL grammar that US2’s server, page & components all read, & Update device ids every link can name ([contracts/links.md](contracts/links.md), research R3)

### Tests ⚠️

- [X] T002 [P] Write failing tests in a new `src/lib/links.test.ts` for every row of [contracts/links.md](contracts/links.md):
  - `parseLink()` accepts `mïmis://`, `mimis://`, `web+mimis://` & `MIMIS://`. It also accepts a decomposed `mïmis://`, an uppercase or mixed-case author (lowercased in the result), a trailing `/` or none, the root (`…@<device>/` & `…@<device>`), a link with no device (`mïmis://0xA11…/docs/`, giving no `device` in the result), Unicode segments (`ünï`), & percent-encoded segments (`a%20b.txt` → `a b.txt`). Empty segments (`//`) are dropped.
  - `parseLink()` returns `null` for:
    - `http://…`
    - `ipfs://…`
    - a missing author, & an `@` with no device after it
    - a 39-hex-digit author
    - a non-UUID device
    - an empty string
    - surrounding text (`see mimis://…`)
  - `formatLink()` always writes `mïmis://`, with a lowercase author, & round-trips through `parseLink()`.
  - `siteURL()`:
    - gives `/test/path/?author=0xa11…&device=001…` for `mïmis://0xA11…@001…/test/path/`, `/?author=…&device=…` for the root, & `/test/path/?author=0xa11…` for a link with no device;
    - percent-encodes `ünï` & spaces;
    - appends a view’s parameters after `author` & `device` (e.g. `&content=<uuid>`).
  - `publishedOf(new URLSearchParams(…))` gives:
    - `null` when neither parameter is present;
    - `{ author, device }`, lowercased, when both are valid;
    - `{ author }` when only `author` is present & valid (a conglomeration);
    - `'malformed'` for `device` without `author`, or for an invalid author or device.
- [X] T003 [P] Add failing tests to `src/lib/views.test.ts`: `queryOf(view, published)` keeps `author` & `device` first & then the view’s own parameters for every screen (`spots` gives just `?author=…&device=…`, & `?author=…` for a reference with no device). `viewOf()` ignores `author` & `device`.
- [X] T004 [P] Add failing tests to `src/lib/updates.test.ts` & `src/lib/server/received.test.ts` (analysis I2, option B: device ids are lowercase UUIDs, so every recorded Update can be linked to):
  - `validateUpdate()` rejects an Update whose `device` is `laptop-1`, & one whose `device` is an uppercase UUID, each with `MalformedUpdate.reason` `device isn’t a lowercase uuid`.
  - `recordUpdate()` refuses such an Update with a 400, `That Update is malformed: device isn’t a lowercase uuid.`, & records nothing.

### Implementation

- [X] T005 Create `src/lib/links.ts` with `type Link = { author: string, device: string, path: Array<string> }`, `parseLink`, `formatLink`, `siteURL` & `publishedOf`, per [data-model.md](data-model.md#mïmis-link).
  - Parse with one anchored regular expression after `text.normalize('NFC')`, not `new URL()`.
  - Add one comment saying the URL parser rejects a non-ASCII scheme (R3).
  - Make T002 pass.
- [X] T006 In `src/lib/views.ts`, give `queryOf(view, published?: { author: string, device?: string })` an optional second argument; with no `device`, only `author` is written. The `author` & `device` parameters come first when it is given. Make T003 pass without changing any existing `views.test.ts` expectation.
- [X] T007 In `src/lib/updates.ts`’s `UpdateSchema`, make `device` `v.pipe(v.string('isn’t a string'), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, 'isn’t a lowercase uuid'))`, the same pattern `links.ts` accepts. `base()` already makes Devices with `uuidV7()`, so the site’s own Updates are unaffected. Make T004 pass.

**Checkpoint**: Links & site URLs convert both ways; views keep a published reference in their queries.

---

## Phase 3: User Story 1 - A first-time visitor learns what Mïmis is & can sign in (Priority: P1) 🎯 MVP

**Goal**: A 401 anywhere becomes a welcome view with an explanation & a sign-in button; signing in shows the page that was asked for (FR-001–FR-004, FR-006, FR-007; research R1, R2)

**Independent Test**: With no session, open `/`. Expect the explanation & “Sign in with a wallet”, & no “Unauthorized” text. Sign in, & expect the root listing without a reload.

### Tests ⚠️

- [X] T008 [P] [US1] Write failing tests in a new `src/lib/components/Welcome.svelte.test.ts`. Mock `#lib/components/SIWE.svelte` with a stub whose bindable `me` the test can set. Check:
  - one heading “Mïmis”;
  - an explanation of at most 150 words that mentions “public” & “wallet”;
  - exactly one button, named “Sign in with a wallet”;
  - the button disabled with the note “Waiting for your wallet…” after it is pressed;
  - `onsignedin` called once, with the address, when the stub sets `me`;
  - with `compact`, one line of explanation & the same button;
  - mounting it with the stub reporting a connected wallet & no session requests no signature until the button is pressed (spec edge case: connected but not signed in).
- [X] T009 [P] [US1] Write failing tests in a new `src/lib/components/SessionBoundary.svelte.test.ts`:
  - It renders a child component that throws `error(401, 'Unauthorized: No valid session cookie or bearer token found.')` from an `await`. Expect `Welcome`, & no text containing “Unauthorized”.
  - A child throwing `error(500, 'Graph unreachable.')` shows “Graph unreachable.” & no `Welcome` (FR-007).
  - A child that resolves renders normally.
  - After the `Welcome` stub signs in, the child renders again (the boundary is reset) & `refreshAll` from `$app/navigation` (mocked) was called once.
- [X] T010 [P] [US1] Add failing tests to `src/routes/[...path]/page.svelte.test.ts`:
  - With the `listing` mock rejecting with a 401 & `session.me = null`, rendering the page inside `SessionBoundary` shows the welcome view.
  - With `session.me = '0xabc'` & a resolving `listing`, `Welcome` never renders (FR-006).

### Implementation

- [X] T011 [US1] Create `src/lib/components/Welcome.svelte` per [contracts/ui.md](contracts/ui.md#welcomesvelte-new):
  - **Explanation**: at most 150 words, drafted from `README.md`’s opening. Mïmis is a public, peer-to-peer file collaboration graph; everything shared is public & signed with an Ethereum account; taking part needs a wallet.
  - **Logo**: `#assets/logo.svg`.
  - **Sign-in**: one “Sign in with a wallet” button that hosts `SIWE` (`bind:me`) & opens its wallet dialog.
  - **Note**: a `role="status"` element.
  - **Props**: `compact` & `onsignedin(address)`.
  - Match the site’s colors & fonts from `src/routes/app.css`.
  - Make T008 pass.
- [X] T012 [US1] In `src/lib/components/SIWE.svelte`, expose `open()`, for `Welcome`’s button to start the AppKit dialog, & start `siweSignIn()` only after `open()` has been called (a `requested` flag), instead of on any wallet event while connected & signed out. Keep restoring `me` from `whoami()` for an existing session without prompting, & keep `bind:me`. Remove the `throw error(500, …)` calls from the event handlers, which T035 replaces with `onerror`. The existing “Connect Wallet” button stays for the actions menu.
- [X] T013 [US1] Create `src/lib/components/SessionBoundary.svelte`:
  - It wraps `children` in `<svelte:boundary>`. Its `failed(error, reset)` snippet renders `<Welcome onsignedin={async () => { await refreshAll(); reset() }}/>` when `isHttpError(error) && error.status === 401`, & otherwise the error’s message as `src/routes/+error.svelte` does.
  - Add one comment on why only a 401 is caught (R1).
  - Make T009 pass.
- [X] T014 [US1] Wrap `{@render children()}` in `<SessionBoundary>` in `src/routes/+layout.svelte`. Make T010 pass. Check by hand that `/graph` without a session shows the welcome view, since its `graphData` query throws the same 401.

**Checkpoint**: US1 works alone. No page shows the raw 401; signing in from the welcome view shows the page.

---

## Phase 4: User Story 2 - A published link shows its file in context, signed in or not (Priority: P1)

**Goal**: `/path/?author=…&device=…` shows the path as rebuilt from that device’s latest signed Update, read-only, with no session. Links can be copied, pasted, & opened through `web+mimis` (FR-009–FR-019; research R4–R12)

**Independent Test**: Publish `docs/notes/todo.txt`, then in a private window open `/docs/notes/todo.txt?author=<address>&device=<device>`. Expect the file open within `docs/notes`, with breadcrumbs & no sign-in needed.

### Tests ⚠️

- [X] T015 [P] [US2] Add failing tests to `src/lib/server/rebuild.test.ts` for `publishedReader({ head, blocks, heads })` (data-model.md “Reader”):
  - `reader.at([])` & `reader.at(['icon', 'hat'])` give the same Spot trees, children included, as the matching subtrees of `rebuild()`, for the existing fixtures.
  - `at()` returns `{ missing: n }` for a path that leaves the tree at segment `n`.
  - A second `at()` of the same path makes no `blocks.get` calls: wrap `memoryBlocks().get` with a counter.
  - Two readers for heads that share a chain list each shared Update’s `spots` index only once.
  - `at(path)` folds only the Spots on the path & their immediate children. A deeper Spot’s version CID is never read: assert it isn’t among the recorded reads.
  - `rebuild()`’s existing tests all still pass.
- [X] T016 [P] [US2] Write failing tests in a new `src/lib/server/published.test.ts`, against the real graph with the `publish()` helper copied from `publish.test.ts`:
  - **`headOf({ source, author, device })`**:
    - gives the latest of three of the user’s own publishes;
    - gives a received Update’s CID once one with a higher `sequence` is recorded through `recordUpdate()`;
    - keeps two Devices of one user apart;
    - gives `undefined` for a Device with no Updates.
  - **`publishedAt({ source, blocks, author, device, path })`** follows every row of [contracts/remotes.md](contracts/remotes.md#publishedauthor-device-path):
    - `{ missing: 'author' }` & `{ missing: 'updates' }` (an unknown device is a conglomeration, tested in US6);
    - `{ missing: 'path', nearest: ['docs'] }` for `docs/nope`, & `nearest: []` for `nope`;
    - a file’s folder listing with `contents`, `children` (with `childCount` & `container`), `head`, `mounts: []` & `unresolved: []`;
    - an uppercase `author` reads the same as a lowercase one;
    - a file with two representations lists both in `contents`, in rank order, with the first-ranked first (spec edge case).
  - **Published, not working state (FR-011)**: after publishing, `putRepresentation` a new version without publishing. The listing still has the published `cid`; after publishing again, the new one.
  - **Mounts (FR-018)**:
    - A folder that layer-mounts another user’s published root lists `{ target, creator }` in `mounts`, & none of that tree’s children appear in `children`.
    - A link mount lists `{ name, target, creator }`.
  - **Proxies**:
    - A proxy of another user’s published file, with that user’s Update recorded, has the target’s `cid` in `contents`.
    - Without it recorded, the proxy is in `unresolved` with `target` & `creator`, & not in `contents`.
  - **`publishedVersionsAt()`**:
    - gives three versions, newest first, after three published versions of one file;
    - gives `[]` for an unheld `content` & for every `missing` case.
  - **`deviceOf({ source, address })`** gives `{ device, published: false }` before the first publish & `published: true` after.
- [X] T017 [P] [US2] Write a failing `src/lib/server/published.perf.test.ts` for SC-006: seed with `seedWide()` a 1,000-child folder at depth 3, then publish it with 50 Updates. `publishedAt` of that folder takes under 3 s cold & under 0.5 s warm (same head). Give the test a generous `timeout`, as `publish.perf.test.ts` does. `memoryBlocks()` stands in for a local Kubo node; cold reads through Kubo are timed by hand in quickstart step 5.
- [X] T018 [P] [US2] Add failing client tests:
  - **`src/lib/components/FileBrowser.svelte.test.ts`**, with a mocked `#lib/remotes/published.remote.js`:
    - Given `published`, it calls `published({ author, device, path })` & never `listing`.
    - It renders the listing with no `draggable` elements, no context menu on right-click, & no rename or delete controls.
    - It lists `mounts` & `unresolved` entries, each with its creator, as text rather than links.
    - It renders the message in [contracts/ui.md](contracts/ui.md)’s “Missing” table for each `missing` case, word for word, with a link to `nearest` for `path`.
    - Its links keep `?author=…&device=…`.
  - **`src/lib/components/ChoicesTable.svelte.test.ts`**: given `published`, there are no ranking controls & `ranking` isn’t called.
  - **`src/lib/components/VersionsTable.svelte.test.ts`**: given `published`, it calls `publishedVersions`.
  - **`src/lib/components/FileView.svelte.test.ts`**: `published` reaches `Breadcrumbs`, whose crumb links keep `author` & `device`.
  - **`src/routes/[...path]/page.svelte.test.ts`**:
    - At `?author=<valid>&device=<valid>`, `FileView` is in published mode, & the actions that change a tree (Add Directory, Import Files, Import Directory, Publish…, Record Update) are absent.
    - With `session.me = null`, a compact `Welcome` banner shows & the listing still renders (FR-015).
    - On a published URL with no session, exactly one `SIWE` stub is mounted. Signing in through the banner sets the page’s `whoAmI`, after which the banner goes & the menu’s `SIWE` returns.
    - Only `device`, or a malformed value, shows “This link is incomplete or malformed.” without calling `published`.
    - At `?link=<encoded mïmis link>`, `goto` (mocked) is called with its site URL & `replaceState: true`; `?link=nonsense` shows “That isn’t a Mïmis link.”
    - Submitting `mimis://<a>@<d>/docs/` in the search field calls `goto` with `/docs/?author=<a>&device=<d>` instead of searching.
    - “Copy Mïmis Link” & “Copy Link” are disabled while the mocked `myDevice` gives `published: false`, & on a folder the mocked `published` reports `{ missing: 'path' }` for the signed-in author. Otherwise they write `mïmis://<me>@<device>/<path>/` & the site URL to `navigator.clipboard` (spied).
  - **New `src/lib/components/ConfigDialog.svelte.test.ts`**:
    - With `navigator.registerProtocolHandler` stubbed, “Open Mïmis links here” calls it with `('web+mimis', `${location.origin}/?link=%s`)`.
    - With it deleted, the button isn’t rendered.

- [X] T019 [P] [US2] Write failing tests in a new `src/lib/remotes/published.test.ts` for every error the published reads throw (Constitution III):
  - `published` & `publishedVersions` reject with 400 for a 39-hex-digit author, a device that isn’t a lowercase UUID, & a 257-segment path, before any graph read (spy on `g`).
  - With a `memoryBlocks()` whose `get` rejects with a timeout, `publishedAt` rejects with a 504 naming the block’s CID.
  - A chain whose newest Update is by another address rejects with a 500 carrying `rebuild()`’s message `Update <cid> is by <a>, not <b>.`.
  - a conglomeration in which one device’s block read times out rejects with 504, & one whose device chain has an Update by another address rejects with 500, as the single-device reads do;
  - `myDevice` with no session rejects with 401, & with a session gives `{ device, published }`.

### Implementation

- [X] T020 [US2] Refactor `src/lib/server/rebuild.ts` into `export function publishedReader({ head, blocks, heads })`, per data-model.md “Reader”, & keep `rebuild()`’s signature & results:
  - `updates()` is the validated chain.
  - `latest(uuid)` is backed by a module-level `Map<string, Map<string, CID>>`, keyed by each Update’s CID, of that Update’s own `spots` index.
  - `spotAt(uuid, version)` is memoized.
  - `at(path)` gives `{ spots: Array<Tree-node> }` or `{ missing: n }`, folding only the path & its children.
  - `resolve(proxy)` is the existing resolution.
  - `rebuild()` = `reader.at([])` plus the full walk & proxy resolution it does today.
  - Make T015 pass.
- [X] T021 [US2] Create `src/lib/server/published.ts` with `headOf`, `creatorHeads`, `readerFor`, `publishedAt`, `publishedVersionsAt` & `deviceOf`, per [data-model.md](data-model.md#published-listing) & research R4, R5, R7, R10:
  - `creatorHeads` maps each address to its most recent recorded `Update` by `createdAt`.
  - `readerFor` is an LRU of 8 readers by head CID. Add one comment saying they never go stale, because blocks are content-addressed.
  - `publishedAt` maps the folded Spot into `PublishedListing`, as in the data-model table.
  - Make T016, T017 & T019’s server-function tests pass.
- [X] T022 [P] [US2] Create the remote functions:
  - `src/lib/remotes/published.remote.ts` exports `published` & `publishedVersions` as `query`s, with the valibot schemas in [contracts/remotes.md](contracts/remotes.md). They call `g()` & `kuboBlocks()` & never `writeLayer()` or `getSessionAddress()`, & send errors through `rethrow()` from `#lib/server/errors.js`.
  - `src/lib/remotes/myDevice.remote.ts` exports `myDevice`, which calls `getSessionAddress({ throw: true })`, then `deviceOf`.
  - Make T019 pass.
- [X] T023 [US2] Add an optional `published?: { author: string, device?: string }` prop to the file view components:
  - `src/lib/components/FileView.svelte` passes it to `Breadcrumbs` & `FileBrowser`.
  - In `FileBrowser.svelte`, `Breadcrumbs.svelte`, `ChoicesTable.svelte` & `VersionsTable.svelte`:
    - pick `published` / `publishedVersions` over `listing` / `versions`;
    - leave out `dropGenerator`, `oncontextmenu`, ranking, rename & delete when it is set;
    - build every href with `queryOf(view, published)` (T006);
    - in `FileBrowser`, list `mounts` & `unresolved` under the children, & render each `missing` case’s message from [contracts/ui.md](contracts/ui.md)’s “Missing” table.
  - Make T018’s component tests pass.
- [X] T024 [US2] In `src/routes/[...path]/+page.svelte`:
  - Read `publishedOf(page.url.searchParams)` on every navigation, & keep it through the `goto` in the path/view `$effect` via `queryOf(view, published)`. Pass it to both `FileView`s.
  - Leave out the tree-changing actions when it is set.
  - Render `<Welcome compact bind:me={whoAmI}/>` above the view when it is set & `whoAmI` is null, & leave out the actions menu’s `<SIWE>` while it shows, so one `SIWE` is mounted (R2).
  - Render “This link is incomplete or malformed.” for `'malformed'`.
  - Handle `?link=` with `parseLink` → `goto(siteURL(link), { replaceState: true })`, or the error dialog with “That isn’t a Mïmis link.”.
  - Make the search form’s submit navigate when `parseLink(query)` succeeds.
  - Add “Copy Mïmis Link” & “Copy Link” actions using `myDevice()`, `formatLink` & `siteURL`. They are enabled only when `myDevice().published` & the current path is in the author’s published tree, i.e. `published({ author: whoAmI, device, path })` has no `missing` (FR-017).
  - Make T018’s page tests pass.
- [X] T025 [US2] In `src/lib/components/ConfigDialog.svelte`, add the “Open Mïmis links here” button. It calls `navigator.registerProtocolHandler('web+mimis', `${location.origin}/?link=%s`)` & is rendered only when that function exists. Make T018’s ConfigDialog tests pass.

**Checkpoint**: US2 works alone. Published links open with or without a session & show only published, read-only state; copying, pasting & `web+mimis` all reach them.

---

## Phase 5: User Story 3 - A visitor following a link to their own tree lands where the link points (Priority: P2)

**Goal**: The requested path survives sign-in (FR-004, SC-003)

**Independent Test**: With no session, open `/media/book/by/`; sign in; expect that path’s listing.

- [X] T026 [US3] Add a failing test to `src/routes/[...path]/page.svelte.test.ts`, rendering the page at `media/book/by` (set through the existing `page` mock) inside `SessionBoundary`. `listing` rejects with a 401 until the `Welcome` stub signs in, then resolves. Expect:
  - the welcome view first;
  - no `goto` call, so the URL is unchanged;
  - then a listing call with `{ path: ['media', 'book', 'by'] }`.
- [X] T027 [US3] Fix whatever T026 exposes in `src/lib/components/SessionBoundary.svelte` or `src/routes/[...path]/+page.svelte` (e.g. a reset that renders before `refreshAll()` settles), until it passes. If it passes at once, record that in the task & move on.

**Checkpoint**: Deep links reach their path after sign-in.

---

## Phase 6: User Story 6 - A link without a recognized device shows everything its author published there (Priority: P2)

**Goal**: A link with no device, or with one the author doesn’t have, opens a conglomeration of the path across all the author’s devices (FR-020–FR-022, SC-008; research R13)

**Independent Test**: Publish `docs/a.txt` from one of an author’s devices & `docs/b.txt` from another. Open `/docs/?author=<address>` with no session. Expect both files, each labelled with its device; clicking `a.txt` opens its device’s published view.

### Tests ⚠️

- [X] T028 [P] [US6] Add failing tests to `src/lib/server/published.test.ts` for `publishedAt` with no `device`, & with one the author doesn’t have. Make a second device by adding a `Device` vertex under the user with an earlier `createdAt` than the first, so `prepare()` signs with it next (it takes the first by `createdAt`). Publish `docs/a.txt` from the first device, then `docs/b.txt` & `docs/notes/c.txt` from the second. Check, per [data-model.md](data-model.md#conglomeration):
  - with no `device`, a `Conglomeration` whose `devices` lists both, newest Update first, each with its `head` & `at` (the Update’s `createdAt`);
  - `contents` has `a.txt` tagged with the first device & `b.txt` with the second;
  - `children` lists `notes` once, with `devices` naming only the second;
  - with an unknown device UUID, the same result plus `unknown` set to it;
  - a same-named file published from both devices is listed twice, once per device;
  - a device of the author’s with no Updates gives `{ missing: 'updates' }`, not a conglomeration;
  - an author with no published device gives `{ missing: 'updates' }`;
  - a path in neither tree gives `{ missing: 'path', nearest }`, with `nearest` the longest prefix any device has (`['docs', 'notes']` for `docs/notes/nope`);
  - a folder both devices publish (`docs/shared`) is listed once in `children`, with `devices` naming both (US6-3);
  - a mount at the path is listed with its device.
- [X] T029 [P] [US6] Add an SC-008 case to `src/lib/server/published.perf.test.ts`: an author with 10 devices, each with a 100-file `docs` folder & a 10-Update chain. `publishedAt` of `docs` with no device takes under 3 s cold.
- [X] T030 [P] [US6] Add failing client tests:
  - **`src/lib/components/FileBrowser.svelte.test.ts`**, with `published` mocked to return a `Conglomeration`:
    - the note “This address has no device <id>; showing everything it has published here.” shows only when `unknown` is set;
    - folders appear once each & link to `?author=…` alone;
    - each file row shows its name, type, its device’s first 8 characters (full id in `title`) & time, & links to `?author=…&device=<its device>&content=<uuid>`;
    - there is nothing draggable & no context menu.
  - **`src/routes/[...path]/page.svelte.test.ts`**: at `?author=<valid>` alone, `FileView` gets `published` with no `device`, the tree-changing actions are absent, & `published` is called without `device`, & with `session.me = null` the compact `Welcome` banner shows (FR-015).

### Implementation

- [X] T031 [US6] In `src/lib/server/published.ts`, make `publishedAt`’s `device` optional. With no device, or with one the author doesn’t have, build the `Conglomeration` from each recorded device’s `readerFor(head).at(path)` per [data-model.md](data-model.md#conglomeration) & research R13. Raise `readerFor`’s LRU to 32. In `src/lib/remotes/published.remote.ts`, make `device` optional in `published`’s schema only; `publishedVersions` keeps requiring it, since a conglomeration’s file rows open their own device’s view. Make T028 & T029 pass.
- [X] T032 [US6] In `src/lib/components/FileBrowser.svelte`, render a `Conglomeration` per [contracts/ui.md](contracts/ui.md#conglomeration). In `src/routes/[...path]/+page.svelte`, treat `publishedOf()`’s `{ author }` as a published reference with no device. Make T030 pass.

**Checkpoint**: Links with no device, or a stale one, list everything the author published at the path, & lead into each device’s view.

---

## Phase 7: User Story 4 - Sign-in that doesn’t finish leaves the visitor able to try again (Priority: P3)

**Goal**: A cancelled or failed sign-in keeps the welcome view, with a plain note & a working button (FR-005, SC-005; research R2)

**Independent Test**: Reject the signature; expect “Sign-in was cancelled.”; press the button again & approve; expect the listing.

- [X] T033 [P] [US4] Write failing tests in a new `src/lib/signin.test.ts` for `noteFor(error)`:
  - It gives “Sign-in was cancelled.” for a viem `UserRejectedRequestError`, for an object with `code: 4001`, & for either nested as `cause`.
  - It gives “Sign-in failed. Please try again.” for anything else, including an `HttpError` from `/api/auth/verify`.
- [X] T034 [P] [US4] Add failing tests to `src/lib/components/Welcome.svelte.test.ts`:
  - When the stub calls `onerror` with a rejection, the note reads “Sign-in was cancelled.” & the button is enabled again.
  - With any other error, it reads “Sign-in failed. Please try again.”.
  - Closing the wallet dialog (the stub calls `onclose`) restores the button with an empty note & no error dialog.
  - A second press after a failure clears the note & can succeed.
- [X] T035 [US4] Create `src/lib/signin.ts` with `noteFor(error)`, & make T033 pass. In `src/lib/components/SIWE.svelte`:
  - add `onerror(message)` & `onclose()` props;
  - in `siweSignIn()`, call `onerror(noteFor(err))` instead of throwing;
  - call `onclose()` when AppKit reports the modal closed with no connection.
  - Wire both into `Welcome.svelte`’s note & button state, & make T034 pass.

**Checkpoint**: No failed attempt is a dead end.

---

## Phase 8: User Story 5 - A session that ends returns the visitor to the welcome view (Priority: P3)

**Goal**: Signing out, disconnecting or expiring leads to the welcome view in the visitor’s own tree, & leaves a published view alone (FR-008, US5)

**Independent Test**: While signed in, sign out & navigate; expect the welcome view, not an error.

- [X] T036 [US5] Add failing tests to `src/routes/[...path]/page.svelte.test.ts`:
  - In the own tree, when `whoAmI` goes from `'0xabc'` to `null`, `refreshAll` (mocked) is called, & with `listing` now rejecting 401, the welcome view shows.
  - At a valid published URL, the same change doesn’t call `refreshAll`, & the listing stays (US5-3).
  - With a session expired server-side (`listing` starts rejecting 401 while `whoAmI` is still set), navigating to another path shows the welcome view for that path.
- [X] T037 [US5] In `src/routes/[...path]/+page.svelte`, add a `$effect` that calls `refreshAll()` when `whoAmI` changes from an address to `null` & `published` is null. Make T036 pass.

**Checkpoint**: Every route to a missing session ends at the welcome view.

---

## Phase 9: Polish & Cross-Cutting Concerns

- [X] T038 [P] Add a “Mïmis links” section to `README.md`. It covers:
  - the `mïmis://<address>@<device>/path/` form & its `mimis://` & `web+mimis://` spellings;
  - the site URL with `author` & `device`;
  - that a link shows the device’s latest published Update, read-only & without signing in;
  - that a link with no device, or one the author doesn’t have, lists everything the author published at the path, from every device;
  - how to register the handler from Settings.
  Don’t hard-wrap the prose.
- [X] T039 [P] Add a short “Published links” paragraph to `docs/Claude’s graph structure.md` saying a link reads `User` → `Device` → `Updates` → `Update` for the head & then only published blocks, & that an Update’s `device` must be a lowercase UUID.
- [X] T040 Run `pnpm test:unit --run`, `pnpm run check` & `pnpm run lint`, & compare with T001’s baseline. Every new test passes, & no new failures or warnings appear.
- [ ] T041 Walk through [quickstart.md](quickstart.md)’s manual steps 1–10 against `pnpm dev`, with a browser wallet & Kubo. This needs the user: leave it unchecked & report what’s left.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (T001)** → **Foundational (T002–T007)** → the user stories.
- **US1 (T008–T014)** needs only Setup; links aren’t used. It can start beside Foundational.
- **US2 (T015–T025)** depends on Foundational (`links.ts`, `queryOf`), & on US1’s `Welcome` (T011) for the compact banner in T024.
- **US3 (T026–T027)** depends on US1.
- **US6 (T028–T032)** depends on US2: it extends `published.ts`, the remote, `FileBrowser` & the page (T020–T024).
- **US4 (T033–T035)** depends on US1’s `Welcome` & `SIWE` changes (T011, T012).
- **US5 (T036–T037)** depends on US1, & on US2’s `publishedOf` in the page (T024), for the published case.
- **Polish (T038–T041)** depends on every story. T038’s README section also covers device-less links & the conglomeration view.

### Within Each Story

- Tests first, seen to fail, then implementation.
- T020 → T021 → T022: the server layer bottom-up; T023 needs T022’s remote types.
- T023 → T024: the page passes `published` into the components.
- T035 needs T012’s `SIWE` refactor.

### Parallel Opportunities

- T002 ∥ T003 ∥ T004, then T005 ∥ T006 ∥ T007.
- T008 ∥ T009 ∥ T010, & all three ∥ Foundational.
- T015 ∥ T016 ∥ T017 ∥ T018 ∥ T019: different files.
- T022 ∥ T020 once its types are agreed (the remote only calls `published.ts`).
- T028 ∥ T029 ∥ T030.
- T033 ∥ T034.
- T038 ∥ T039.

## Parallel Example: User Story 2

```text
Task: "T015 reader tests in src/lib/server/rebuild.test.ts"
Task: "T016 published tests in src/lib/server/published.test.ts"
Task: "T017 SC-006 perf test in src/lib/server/published.perf.test.ts"
Task: "T018 client tests in FileBrowser/ChoicesTable/VersionsTable/FileView/ConfigDialog/page tests"
Task: "T019 error-path tests in src/lib/remotes/published.test.ts"
```

## Implementation Strategy

### MVP (User Story 1)

1. T001: baseline.
2. T008–T014: the welcome view & the 401 boundary.
3. **Stop & validate**: quickstart steps 1 & 4. The dead end the spec opens with is gone.

### Incremental Delivery

1. Add US3 (T026–T027): deep links survive sign-in.
2. Add US4 (T033–T035): failed sign-ins recover.
3. Add US5 (T036–T037): ended sessions return to the welcome view.
4. Add Foundational & US2 (T002–T007, T015–T025), the largest slice: published links, copying, pasting & `web+mimis`.
5. Add US6 (T028–T032): links without a recognized device list everything the author published at the path.
6. Polish (T038–T041).

US2 is P1 alongside US1, but it is independent of the dead-end fix, & more than half the work. Shipping US1, US3, US4 & US5 first gets every visitor past the error sooner.

## Notes

- `SessionBoundary.svelte` & `signin.ts` are split out of `+layout.svelte` & `SIWE.svelte` so the boundary & the error wording can be tested without AppKit.
- Commit only when the user asks.
