---

description: "Task list for Users Directory Program"
---

# Tasks: Users Directory Program

**Input**: Design documents from `specs/017-users-program/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/programs.md](contracts/programs.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story's tests are written first and seen to fail.

**Organization**: All three stories are P1. They're ordered by dependency rather than by the spec's numbering:

- **US3** (Programs) is the mechanism the other two run on;
- **US1** (Browse) is the users list and the `Mïmis` root entry;
- **US2** (Walk) goes into a user's published tree by address.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1, US2, US3)
- Server tests (real JanusGraph, rolled back): `npx vitest run --project server <file>`
- Client tests (Chromium browser mode): `npx vitest run --project client <file>`
- Style: two-space indentation; `if(`, `for(` and `catch(` with no space; never indent a `.method()` continuation line; wrap a single-expression arrow body in parentheses on its own line; put a trailing comma on each array or object entry that has its own line; use real glyphs (“ ” ’ …), never ASCII stand-ins.

## Shared constants (`src/lib/server/programs.ts`, created in T005)

```ts
export const SYSTEM = 'Mïmis'                                     // NFC
export const SYSTEM_SPOT = '00000000-0000-7000-8000-6d696d697300' // fixed uuids
export const USERS_LINK = '00000000-0000-7000-8000-757365727300'
export const USERS_PROGRAM = '00000000-0000-7000-8000-70726f677200'
```

---

## Phase 1: Setup (Shared Infrastructure)

- [X] T001 Run `npx vitest run --project server src/lib/server/published.test.ts src/lib/remotes/ src/lib/server/renames.test.ts src/lib/server/moves.test.ts src/lib/names.test.ts src/lib/links.test.ts src/lib/views.test.ts`, `npx vitest run --project client src/lib/components/FileBrowser.svelte.test.ts 'src/routes/[...path]/page.svelte.test.ts'`, and `pnpm run check`. Record the baseline, including the 3 known `invariant_violation` errors from `page.svelte.test.ts`, in this task's line in specs/017-users-program/tasks.md. Baseline: server 231/231; client 152/152 with the 3 known errors; check 0 errors, 2 warnings.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The system singletons, and a client reference for author-less `/Mïmis/` paths.

### Tests (write first, see them fail)

- [X] T002 [P] In src/lib/links.test.ts, add `describe('publishedOf with a path (017)')`. Cases:
  - `publishedOf(params(''), ['Mïmis', 'users'])` is `{}`.
  - `?device=<uuid>` with `['Mïmis']` is `{ device }`, lowercased.
  - `?device=bad` with `['Mïmis']` is `'malformed'`.
  - `?device=<uuid>` with `['docs']` is still `'malformed'`.
  - `?author=<addr>` with `['Mïmis']` is `{ author }`, as today.
  - No params with `['docs']` is `null`.
  - The NFD path `['Mïmis']` is `{}`, so it is NFC-compared.

  In src/lib/views.test.ts, add: `queryOf(SPOTS, { device: 'd' })` is `'?device=d'`, and `queryOf(SPOTS, {})` is `''`.
- [X] T003 [P] Create src/lib/server/programs.test.ts. Use `transaction()` with `rollback` in `beforeEach` and `afterEach`, and `seedUser` from `#lib/server/testing.js`. Add `describe('systemSpot')`:
  - Two calls to `systemSpot(source)` give the same id, and `source.V().has('Spot', 'uuid', SYSTEM_SPOT).count()` is 1.
  - The Spot has no `WRITES` in, and `ownersOf({ source, spot: id })` is `[]`.
  - `assertOwned({ source, ids: { Spot: id }, address })` rejects with a 403 for a seeded user.
  - `out('CONTAINS').has('path', 'users')` reaches one `Program` vertex with `script: 'users'` and `uuid: USERS_PROGRAM`, and the edge's `uuid` is `USERS_LINK`.
  - FR-013: after `systemSpot(source)`, `treeOf({ source, address })` for a seeded user has no Spot with `uuid: SYSTEM_SPOT`, and `prepare()` from src/lib/server/publish.ts, with that user's root staged, reaches no block for it.

### Implementation

- [X] T004 [P] In src/lib/links.ts, change `publishedOf(params, path: Array<string> = [])`. When there's no `author` and `path[0]?.normalize('NFC') === 'Mïmis'`, return `{}`, or `{ device }` with the device validated by `UUID` and lowercased. Otherwise behave as before. Type the result as `Published | { device?: string }`, and export `type Reference` for it. In src/lib/views.ts, make `queryOf(view, published?: { author?: string, device?: string })` write `author` only when it's present. This makes T002 pass.
- [X] T005 Create src/lib/server/programs.ts with the shared constants above and `export async function systemSpot(source)`:
  - a single traversal: `mergeV` the `Spot{uuid: SYSTEM_SPOT}` and the `Program{uuid: USERS_PROGRAM, script: 'users'}`, each with `createdAt` on create, then `mergeE` a `CONTAINS{uuid: USERS_LINK}` with `path: 'users'` between them;
  - it returns the Spot's id;
  - add a why-comment: no `User` `WRITES` it, so it has no owner, commands on it are refused, and it is never published (R1).

  Don't memoize across sources, because tests use rolled-back transactions; one query per resolution is cheap. This makes T003 pass.
- [X] T006 In src/routes/[...path]/+page.svelte:
  - Pass the path to both `publishedOf(...)` calls: the initial one with the `path` state, and the one in `afterNavigate` with the decoded `to.url.pathname` segments, computed before `reference` is set.
  - Change `published`'s type to `Reference`.
  - Update the `Published` prop types in src/lib/components/FileView.svelte, FileBrowser.svelte, Breadcrumbs.svelte, ChoicesTable.svelte and VersionsTable.svelte to `Reference`.
  - Then run `pnpm run check`, and fix every `published.author` that now type-checks as possibly undefined. FileBrowser's conglomeration builds `{ author: published!.author }`; make it `{ ...published, device: undefined }`.

**Checkpoint**: A `/Mïmis/…` URL gives the page a non-null reference, so the page treats it as a published view, read-only and with the sign-in banner. Nothing resolves yet.

---

## Phase 3: User Story 3 - Directories that are programs (Priority: P1)

**Goal**: A path into `/Mïmis/` follows the system folder's links. At a `Program`, it runs the named installed script on the rest of the path, and a walk can start at a uuid in a published tree.

**Independent Test**: Run `locate()` with an injected script map against a test `Program`, checking that it walks, lists, refuses an uninstalled script, and refuses a malformed answer. Check that `publishedAt` with `from` starts at that Spot.

### Tests for User Story 3 (write first, see them fail)

- [X] T007 [P] [US3] In src/lib/server/programs.test.ts, add `describe('locate')`. Add a test Program in the transaction: `source.V(await systemSpot(source)).addE('CONTAINS').to(__.addV('Program').property('script', 'echo').property('uuid', uuidV7())).property('path', 'test').property('uuid', uuidV7())`. Pass `scripts: { echo: async () => ({ process: (path) => answer(path) }) }`, where each case sets `answer`. Cases:
  - `locate({ source, path: ['Mïmis'] })` gives `{ entries: [{ name: 'test' }, { name: 'users' }] }`, sorted by name.
  - `['Mïmis', 'nope']` gives `{ missing: 'path', nearest: ['Mïmis'] }`.
  - `['Mïmis']` (NFD) resolves like `['Mïmis']`.
  - `['Mïmis', 'test', 'a', 'b']`: the script receives `['a', 'b']`. When it answers `{ walk: { owner: '0xABC…40', path: ['b'] } }`, the result is `{ walk: { owner: '0xabc…', path: ['b'] } }`, with the owner lowercased. When it answers `{ list: [{ name: 'x' }] }`, the result is `{ entries: [{ name: 'x' }] }`.
  - A walk with `uuid` keeps it.
  - These answers each give a 500 whose message names `/Mïmis/test/`: both keys, neither key, an extra key, a walk owner that isn't `0x` followed by 40 hex digits, a list entry with no name, and `process` throwing `new Error('boom')`.
  - `process` throwing `error(404, 'nobody')` rethrows that same `HttpError` (status 404, message `nobody`).
  - A Program whose `script` isn't in `scripts` gives a 500, “No program script “echo” is installed.”
  - A path not starting with `Mïmis` throws, because the caller should have checked.
- [X] T008 [P] [US3] In src/lib/server/published.test.ts, add `describe('publishedAt from a uuid (017 R6)')`, using the file's existing `user()`, `publishAs()` and seeding helpers to publish `/docs/guide/intro`. Cases:
  - `publishedAt({ …, author, path: ['intro'], from: <uuid of /docs/guide> })` lists what `publishedAt({ …, author, path: ['docs', 'guide', 'intro'] })` lists.
  - `from` with `path: []` lists `/docs/guide/`.
  - An unknown `from` gives `{ missing: 'spot' }`.
  - With a device given, it is the same through that device's tree.
  - `publishedVersionsAt` with `from` gives the versions it gives by full path.

### Implementation for User Story 3

- [X] T009 [US3] In src/lib/server/rebuild.ts, let `at(path, from?: string)` start from Spot `from` when it's given: by `latest()` if it's indexed, or else by a breadth-first search of the tree, since an Update indexes only republished Spots. Return `{ missing: 'spot' as const }` when it isn't found. Widen the return type to match.
- [X] T010 [US3] In src/lib/server/published.ts:
  - add `from?: string` to `publishedAt`, `readAt`, `conglomerate` and `publishedVersionsAt`, and pass it to `reader.at(path, from)`;
  - add `{ missing: 'spot' }` to `Missing`;
  - in `conglomerate`, a device whose read gives `missing: 'spot'` is skipped, and if every device does, the result is `{ missing: 'spot' }`.

  This makes T008 pass.
- [X] T011 [US3] In src/lib/server/programs.ts, add:
  - `const installed = Object.fromEntries(Object.entries(import.meta.glob(['../programs/*.ts', '!../programs/*.test.ts'])).map(([file, load]) => [file.replace(/^.*\/|\.ts$/g, ''), load]))`, typed `Record<string, () => Promise<{ process: Process }>>`, with a why-comment that Vite only bundles dynamic imports it can see (R4).
  - `type Process = (path: Array<string>, context: { source: GraphTraversalSource }) => Promise<unknown>`.
  - `AnswerSchema`: a Valibot union of `v.strictObject({ walk: v.strictObject({ owner: v.pipe(v.string(), v.regex(/^0x[0-9a-f]{40}$/i), v.toLowerCase()), uuid: v.optional(v.string()), path: v.array(v.string()) }) })` and `v.strictObject({ list: v.array(v.strictObject({ name: v.string() })) })`.
  - `export async function locate({ source, path, scripts = installed })`, which:
    1. checks that `path[0].normalize('NFC') === SYSTEM`;
    2. starts at `systemSpot(source)`;
    3. for each later segment, reads `outE('CONTAINS').has('path', segment).inV()`, projecting `id`, `label()` and `script`;
    4. returns `{ missing: 'path', nearest }` when there's no such edge;
    5. at a `Program`, loads `scripts[script]`, or throws `error(500, …)`, calls `process(path.slice(n + 1), { source })`, rethrows an `HttpError`, wraps any other error, or a `v.safeParse` failure, as `error(500, \`The program at /${path.slice(0, n + 1).join('/')}/ failed: ${message}\`)`, and returns the answer (with `list` renamed to `entries`);
    6. at a Spot once the path is used up, returns `{ entries }` from its `CONTAINS` names, sorted.

  This makes T007 pass.

**Checkpoint**: The resolver works on the server with any installed script.

---

## Phase 4: User Story 1 - Browse the users Mïmis knows (Priority: P1)

**Goal**: `/` lists a read-only `Mïmis/`, `/Mïmis/` lists `users/`, and `/Mïmis/users/` lists every known user by checksummed address. Nobody can make their own `Mïmis` at the root.

**Independent Test**: With three users seeded, the author-less `published({ path: ['Mïmis', 'users'] })` gives their three checksummed addresses in order. The page at `/` shows `Mïmis/` last with no menu, and naming something `Mïmis` at the root is refused.

### Tests for User Story 1 (write first, see them fail)

- [X] T012 [P] [US1] Create src/lib/programs/users.test.ts, using `transaction()` and `seedUser`. Seed three users with `testAccount()` addresses (lowercase). Cases for `process([], { source })`:
  - It gives `{ list }`, whose names are `getAddress(each)` from viem, sorted by lowercase address.
  - A user added only through `mergeDevice({ source, address, device: uuidV7(), now })`, with no root, is listed too (US1-4).
  - Duplicates never appear.
- [X] T013 [P] [US1] In src/lib/names.test.ts, add `describe('reservedAt (017 FR-001)')`. Cases:
  - `reservedAt([], 'Mïmis')`, `reservedAt([], ' Mïmis ')` and `reservedAt([], 'Mïmis')` each throw a 409, ““Mïmis” at the root is the system’s folder.”
  - `reservedAt(['docs'], 'Mïmis')`, `reservedAt([], 'mïmis')` and `reservedAt([], 'Mimis')` don't throw.
- [X] T014 [P] [US1] Write the refusals at each place a root link is made:
  - in src/lib/server/renames.test.ts, `renameSpot` at `path: []` from an existing name to `Mïmis` gives a 409, and inside `docs` it renames;
  - in src/lib/server/moves.test.ts, `relinkSpot` moving a Spot named `Mïmis` from `docs` to the root throws a 409, and moving it between two non-root folders works;
  - create src/lib/remotes/upsertSpot.test.ts with the session, `$app/server` `command` and `g` mocks copied from src/lib/remotes/published.test.ts and src/lib/remotes/renameSpot.test.ts. Cases:
    - `upsertSpot({ subdirectory: ['Mïmis'] })`, which starts at the root found by `writeLayer()`, is refused with a 409;
    - `upsertSpot({ containerId: <root id>, subdirectory: ['Mïmis'] })` is refused with a 409;
    - `upsertSpot({ subdirectory: ['docs', 'Mïmis'] })` and `upsertSpot({ containerId: <docs id>, subdirectory: ['Mïmis'] })` make it.
- [X] T015 [P] [US1] In src/lib/server/programs.test.ts, add:
  - `describe('systemChild')`: `systemChild(source)` is `{ name: 'Mïmis', ids: [systemId], parents: [], contents: [], container: true, childCount: 1, system: true }`.
  - In src/lib/remotes/published.test.ts, `describe('published without an author (017)')`:
    - `published({ path: ['docs'] })` gives a 400;
    - `published({ path: ['Mïmis'] })` gives `{ entries: [{ name: 'users' }] }`;
    - with two users seeded, `published({ path: ['Mïmis', 'users'] })` gives their checksummed addresses;
    - `published({ path: ['Mïmis', 'nope'] })` gives `{ missing: 'path', nearest: ['Mïmis'] }`;
    - `publishedVersions({ path: ['Mïmis'], device: <uuid>, content: 'x' })` gives a 404.
- [X] T016 [P] [US1] In src/lib/components/FileBrowser.svelte.test.ts, using its existing `listing` and `published` mocks:
  - With `published: {}` and `path: ['Mïmis', 'users']`, the `published` mock answers `{ entries: [{ name: '0xAbC…' }] }`. One link shows, to `/Mïmis/users/0xAbC…/`, and there's no ⋮ menu, no draggable row, and no drop target.
  - The own listing at `[]` with children `[docs, { …, name: 'Mïmis', system: true }]` renders the `Mïmis` row last, without a menu button and without `draggable`. Dropping a file on it doesn't call `addFiles`.

### Implementation for User Story 1

- [X] T017 [P] [US1] Create src/lib/programs/users.ts with `export async function process(path, { source })`. For `path.length === 0`, return `{ list }` from `source.V().hasLabel('Users').out('INCLUDES').values('address').dedup().toList()`, sorted lowercase and mapped through `getAddress`. Add a why-comment: `INCLUDES` reaches every `User` without a label scan (R5). For a non-empty path, throw `error(404, 'Not yet.')`; T025 replaces this. This makes T012 pass.
- [X] T018 [P] [US1] Add `export function reservedAt(parent: Array<string>, name: string)` to src/lib/names.ts. Call it:
  - in src/lib/server/renames.ts `renameSpot`, as `reservedAt(path, name)` after `validName`;
  - in src/lib/server/moves.ts `relinkSpot`, when `to` has an incoming `WRITES`, with the moved link's `path`, read inside the same traversal or by a preceding query;
  - in src/lib/server/janusgraph.ts `mergePath`, with `path[0]`, when it starts at the root: no `containerId`, so the traversal is `writeLayer()`'s root, or a `containerId` with an incoming `WRITES`. Files added or imported at the root go through here too, so a file titled `Mïmis` is refused as well.

  This makes T013 and T014 pass.
- [X] T019 [US1] Root row:
  - add `system?: true` to `Child` in src/lib/server/listing.ts;
  - add `export async function systemChild(source)` to src/lib/server/programs.ts;
  - in src/lib/remotes/listing.remote.ts, when `path.length === 0`, return the result with `children: [...result.children, await systemChild(g())]`.
- [X] T020 [US1] In src/lib/remotes/published.remote.ts:
  - make `author` `v.optional(...)` in both schemas;
  - when it's absent, throw `error(400, …)` unless `path[0]?.normalize('NFC') === SYSTEM`;
  - call `locate({ source: g(), path })`;
  - for `entries` or `missing`, return as is (a 404 from `publishedVersions`);
  - for a walk, throw for now; T026 adds it.

  Update the comment above the queries: these too need no session, since users' addresses are public (R3). This makes T015 pass.
- [X] T021 [US1] In src/lib/components/FileBrowser.svelte:
  - render a `{ entries }` result with a new `{#snippet entries(result)}`, a `<ul class="folders">` of `<a href={addressOf(SPOTS, [...path, name])}>{name}/</a>`, like the conglomeration's folders;
  - in the own listing's row building (the `menu:`, `drag:` and `dropGenerator` sites near lines 264, 397 and 447), treat `child.system` like `published`: no menu, no drag, inert drop;
  - in src/lib/components/Breadcrumbs.svelte `hereAt`, return `null` for `entries` or `refused`.

  This makes T016 pass.

**Checkpoint**: Everyone can browse `/Mïmis/users/`.

---

## Phase 5: User Story 2 - Walk into another user's tree by address (Priority: P1)

**Goal**: `/Mïmis/users/<address>/…` shows that user's latest published tree across devices, read-only, keeping the prefix. Lowercase, uppercase and checksummed addresses work, and wrong ones get plain messages.

**Independent Test**: B publishes `/docs/guide/intro`. The author-less `published({ path: ['Mïmis', 'users', <B lower>, 'docs', 'guide'] })` equals `published({ author: B, path: ['docs', 'guide'] })`, and so does the checksummed form. A bad checksum gives a refusal.

### Tests for User Story 2 (write first, see them fail)

- [X] T022 [P] [US2] In src/lib/programs/users.test.ts, add the walk cases, with seeded user `b`:
  - `process([b, 'docs'])`, `process([getAddress(b), 'docs'])` and `process([b.slice(0, 2) + b.slice(2).toUpperCase(), 'docs'])` each give `{ walk: { owner: b, path: ['docs'] } }`.
  - `process([b])` gives `path: []`.
  - The checksummed form with one letter's case flipped gives a 400, “… isn’t a valid address.” with the segment quoted as typed.
  - `'0x1234'`, `b.slice(2)` and `b + '0'` each give that 400.
  - A well-formed address with no `User` gives a 404, “No user <checksummed> is known.”
  - A `User` vertex added without an `INCLUDES` from `Users` gives that 404 too, so the walk and the list cover the same users.
- [X] T023 [P] [US2] In src/lib/remotes/published.test.ts, use the file's existing Update-building helpers (`build`, `encodeUpdate`, `typedDataFor`, `memoryBlocks`) to publish a tree for B, as its other cases do. Cases:
  - The author-less `published({ path: ['Mïmis', 'users', b, 'docs'] })` equals `published({ author: b, path: ['docs'] })`, and the same holds with `getAddress(b)`.
  - A missing `['Mïmis', 'users', b, 'nope', 'x']` gives `{ missing: 'path', nearest: ['Mïmis', 'users', b] }`, the full prefix.
  - A seeded user who never published gives `{ refused: '<checksummed> hasn’t published anything yet.' }`.
  - A bad checksum gives `{ refused: '… isn’t a valid address.' }`, and an unknown user gives `{ refused: 'No user … is known.' }`.
  - `device` passes through to that device's view.
  - The author-less `publishedVersions({ path: [...walk to a file], device, content })` equals the authored call.
  - C1: the author-less `publishedVersions` through a bad checksum, an unknown user, and a never-published user each reject with a 404 carrying the refusal's message.
  - US2-6: after B publishes, B adds `/docs/draft` to the working tree without publishing. The walk to `['Mïmis', 'users', b, 'docs']` doesn't list `draft`.
  - US2-7: the walk to B's own address while signed in as B gives B's published `/docs/`, not the working tree.
  - US2-9: a user known only through `recordUpdate` of an Update built by these helpers, with no root Spot here, can be walked into, and their published `/docs/` lists.
- [X] T024 [P] [US2] UI tests:
  - In src/lib/components/FileBrowser.svelte.test.ts, with `published: {}`:
    - a `{ refused: 'No user 0xAb… is known.' }` result shows that text in a `role="status"` element;
    - `{ missing: 'spot' }` shows “That place isn’t in this author’s published files.”;
    - a conglomeration result's folder links are `/Mïmis/users/<b>/docs/x/` with no `author` in the query, and its file links carry `?device=<d>` and no `author`.
  - In src/routes/[...path]/page.svelte.test.ts, navigate to `/Mïmis/users/<b>/docs/` with the `published` mock answering a `PublishedListing`. Assert that:
    - the mock was called with `{ path: ['Mïmis', 'users', b, 'docs'] }` and no `author`;
    - the breadcrumb hrefs are `/`, `/Mïmis/`, `/Mïmis/users/`, `/Mïmis/users/<b>/` and `/Mïmis/users/<b>/docs/`, with no query;
    - no crumb offers rename;
    - without a session (the `whoami` mock answering `null`), the compact sign-in banner shows above the listing;
    - the toolbar's add-Spot, add-files and import actions aren't offered (FR-012);
    - G2: when the `published` mock rejects with `httpError(500, 'Published: "The program at /Mïmis/users/ failed: boom"')`, the message shows as plain text, and navigating to `/` afterwards lists the own tree.

### Implementation for User Story 2

- [X] T025 [US2] In src/lib/programs/users.ts, implement the walk for a non-empty path:
  - an `/^0x[0-9a-f]{40}$/i` test, then acceptance when `hex === hex.toLowerCase() || hex === hex.toUpperCase() || getAddress(segment) === segment`, else `error(400, \`“${segment}” isn’t a valid address.\`)`;
  - a lowercase lookup through the same set the list uses, `source.V().hasLabel('Users').out('INCLUDES').has('address', lower).hasNext()`, else `error(404, \`No user ${getAddress(lower)} is known.\`)`;
  - returning `{ walk: { owner: lower, path: path.slice(1) } }`.

  This makes T022 pass.
- [X] T026 [US2] In src/lib/remotes/published.remote.ts, replace T020's walk throw: run `publishedAt({ source, blocks, author: owner, device, path: walk.path, from: walk.uuid })`.
  - Prefix a `missing: 'path'`'s `nearest` with the path asked for, less `walk.path` from its end, since the script consumes the address too.
  - Map `missing: 'author' | 'updates'` to `{ refused: \`${getAddress(owner)} hasn’t published anything yet.\` }`.
  - Catch an `HttpError` from `locate` with a 4xx status and return `{ refused: err.body.message }`.
  - Do the same for `publishedVersions`, with refusals as a 404.

  This makes T023 pass.
- [X] T027 [US2] In src/lib/components/FileBrowser.svelte, render `{ refused }` and `missing: 'spot'` in the `missing` snippet's `role="status"` paragraph. Check that the conglomeration's links use the `{ ...published, device: undefined }` reference from T006, so author-less links carry no `author`. This makes T024 pass. Then run the whole page test file.

**Checkpoint**: Every acceptance scenario has a passing test.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T028 Create src/lib/server/programs.perf.test.ts, modeled on src/lib/server/staging.perf.test.ts.
  - Seed 10,000 `User` vertices `INCLUDED` by the `Users` singleton, in batches of 500 through one `inject(rows).unfold()…addV('User').property('address', …)` traversal like `seedWide`. Expect `published({ path: ['Mïmis', 'users'] })`'s server path, `locate` plus `process`, to finish within 2,000 ms (SC-002).
  - Publish one small tree for B. Expect the author-less walk to take no more than 500 ms longer than `publishedAt` with `author: b` on the same path (SC-003).
- [X] T029 Run `pnpm run lint`, `pnpm run check`, `npx vitest run --project client`, and the server files from [quickstart.md](quickstart.md). Compare against T001's baseline, fix new failures, and record the results in this task's line. Results: lint clean; check 0 errors, the same 2 warnings; client 537 passed, 8 skipped, with only the 3 known `invariant_violation` errors; quickstart server files (with links and views) 362/362, including the perf test (10,000 users listed in 0.47 s; a walk 0.18 s over its own link). The whole server project is 917/918: `listing.perf.test.ts`'s 100 ms margin, which this feature doesn't touch, fails by about 3 ms under load and passes alone.
- [ ] T030 Walk the manual steps in specs/017-users-program/quickstart.md, and record each step's result in this task's line. Results so far, in headless Chromium against the dev server and its graph, signed out: 3 ✓ (`/Mïmis/` lists `users/`; `/Mïmis/users/` lists the one known user, checksummed); 5 ✓ for the walk itself (the checksummed and lowercase forms both list that user's published `art/` and `icon/`, with crumbs along the walk); 7 ✓ (a flipped letter says “… isn’t a valid address.”, an unknown address “No user … is known.”); 8 ✓ (the compact sign-in shows above each). No page errors. Steps 1, 2, 4 and 6, and 5's unpublished `draft`, need wallet sign-ins as A and B, and are still to be walked.

---

## Dependencies & Execution Order

- **Setup (T001)** → **Foundational (T002–T006)** → **US3 (T007–T011)** → **US1 (T012–T021)** → **US2 (T022–T027)** → **Polish (T028–T030)**.
- Foundational: T002 and T003 in parallel. T004 needs T002, and T005 needs T003. T006 needs T004.
- US3: T007 and T008 in parallel. T009, then T010 (needs T008). T011 needs T007 and T005.
- US1: the tests T012–T016 in parallel, since they touch different files (T015 touches two that no other US1 test touches). T017 and T018 in parallel. T019 needs T011. T020 needs T011 and T017. T021 needs T016.
- US2: T022, T023 and T024 in parallel. T025 needs T022. T026 needs T023 and T025. T027 needs T024 and T026.

## Parallel Opportunities

```text
# US1 tests, all in different files:
T012 src/lib/programs/users.test.ts
T013 src/lib/names.test.ts
T014 src/lib/server/renames.test.ts, src/lib/server/moves.test.ts, src/lib/remotes/upsertSpot.test.ts
T015 src/lib/server/programs.test.ts, src/lib/remotes/published.test.ts
T016 src/lib/components/FileBrowser.svelte.test.ts

# US1 implementation:
T017 src/lib/programs/users.ts   ∥   T018 src/lib/names.ts (+ call sites)
```

## Implementation Strategy

1. **MVP = Phases 1–4**: the `Mïmis` folder, the Program mechanism, and the browsable users list.
2. **Then US2**: walking into a user's published tree by any form of their address. That completes the feature.
3. **Then polish**: perf tests for SC-002 and SC-003, then the full suites and the manual walk-through.
