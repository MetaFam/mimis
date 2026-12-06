# Research: Welcome, Sign-In, & Published Links

All Technical Context unknowns are resolved below. Each entry gives the decision, why, & what else was weighed.

## R1 — Where the welcome view comes from

**Decision**: A `<svelte:boundary>` in `src/routes/+layout.svelte` catches a 401 from any remote call & renders `Welcome.svelte` in place of the page. Any other error renders the existing error display. After sign-in, the boundary resets & the page’s queries are refreshed, so the page re-renders at the URL it was on.

**Rationale**:

- Every page that needs a session fails the same way today: a remote query reaches `writeLayer()` → `getSessionAddress({ throw: true })` → 401, which falls through to `+error.svelte`. Catching that one error covers the first visit (FR-001), a session that expires mid-use (FR-008), & `/graph`, with one mechanism.
- The URL is never changed, so the requested location survives sign-in for free (FR-004, US3).
- Only a 401 is caught, so every other error stays an error (FR-007).
- A visitor with a session never throws a 401, so never sees it (FR-006).

**Alternatives considered**:

- Checking `whoami()` before rendering: an extra round trip on every load, & it misses a session that expires later.
- A server hook redirecting to `/welcome`: loses the requested path, & the app runs with `ssr = false`, so hooks don’t see page navigations anyway.

## R2 — Sign-in from the welcome view, & failures

**Decision**: `Welcome.svelte` hosts the `SIWE` component, & the actions menu doesn’t render its own `SIWE` while the welcome view shows, so one wallet subscription exists at a time. `SIWE` gains an `onerror` callback with a plain message instead of throwing from inside the wallet event handler: a viem `UserRejectedRequestError` (EIP-1193 code 4001) becomes “Sign-in was cancelled.”, anything else “Sign-in failed. Please try again.”. Closing the connection dialog isn’t an error at all.

**Rationale**: Two mounted `SIWE`s would each react to the same wallet event & ask for two signatures. Throwing an `HttpError` inside a subscription callback today goes nowhere visible, which is the FR-005 dead end.

**Alternatives considered**: Moving the wallet logic into a module-level store shared by every button: more code for no behavior the single-instance rule doesn’t already give.

## R3 — Mïmis link grammar & parsing

**Decision**: A pure module, `src/lib/links.ts`, parses & formats links by hand:

- **Schemes**: `mïmis`, `mimis`, & `web+mimis`, compared case-insensitively after NFC normalization, so a decomposed `mïmis` matches.
- **Authority**: `<address>@<device>`.
  - **Address**: `0x` & 40 hex digits, lowercased.
  - **Device**: a lowercase UUID. `updates.ts` requires the same of an Update’s `device`, so every recorded device can be linked to (analysis I2).
- **Path**: `/`-separated, percent-decoded segments; empty segments are dropped, & a trailing `/` is optional.
- **Site URL**: `/<segments, each encodeURIComponent’d>[/]?author=<address>&device=<device>`, with the view’s own parameters (`content`, `versions`, …) appended.

**Rationale**:

- The WHATWG `URL` parser rejects `mïmis:` outright: a scheme must be ASCII (RFC 3986 §3.1), so `new URL()` can’t be used for the canonical form.
- One module serves:
  - pasted links;
  - the `web+mimis` handler, whose `%s` arrives URL-encoded;
  - copying links;
  - the page reading `author` & `device` back out of its URL.

**Alternatives considered**: Rewriting `mïmis:` to `mimis:` & then using `URL`: `URL` treats non-special schemes’ authorities loosely (`@` splits off userinfo), so the address would land in `username`. That is workable, but the manual grammar is shorter than the special-casing.

## R4 — Which Update is a device’s latest

**Decision**: `headOf({ source, author, device })` follows `User{address}` −USES→ `Device{uuid}` −COMMITS→ `Updates` −SPANS→ `Update`, & takes the one with the greatest `sequence`. For a proxy’s creator (`rebuild()`’s `heads`), the creator’s most recently recorded `Update` (by `createdAt`) across their devices is used.

**Rationale**: `commit()` calls `recordUpdate()` for the user’s own Updates, & “Record Update” calls it for everyone else’s, so this one path covers every Update the site knows (spec Assumptions). A proxy names only its creator’s address, not a device, so “most recent” is the only device-free choice.

**Alternatives considered**: Reading `Device.head`: it is set only for the site’s own publishes, not for received Updates.

## R5 — Reading a published tree fast enough

**Decision**: Split `rebuild.ts` into a reader made per head: `publishedReader({ head, blocks, heads })`, with memoized `spotAt(uuid)` folds & a `latest` index. `rebuild()` becomes the reader’s full walk, so its existing tests keep the reader honest.

- **Reading**: a listing at a path folds only the Spots on that path & that Spot’s immediate children, not the whole tree.
- **`latest` index**: each `Update`’s own index entries are memoized by that `Update`’s CID, so a new head lists only its own index & reuses the rest of the chain.
- **Cache**: a module-level map keeps the 32 most recently used readers (room for a conglomeration across 10 devices, R13), keyed by head CID. Every block is content-addressed, so nothing in it can go stale. A newer head is a new key.

**Rationale**:

- SC-006 asks for 3 s per published link. A full `rebuild()` reads every Spot’s & Content’s version chain in the tree, which grows with the tree, not with the view.
- The path & one level of children is all a listing shows (Breadcrumbs, FileBrowser, `childCount`).

**Alternatives considered**:

- Rebuilding whole trees per request: correct, but O(tree) per click.
- Materializing published state into JanusGraph: a second copy of the published state to keep in step, & a schema change, against Principle II.

## R6 — Showing a published tree with the existing file view

**Decision**: A `published` remote query returns the same `Listing` shape the file view already renders, with uuids where graph ids were.

- `FileView`, `FileBrowser`, `Breadcrumbs`, `ChoicesTable`, & `VersionsTable` take an optional `published: { author, device }`. When it is set, they call `published` / `publishedVersions` instead of `listing` / `versions`, & leave out every editing affordance:
  - drag & drop;
  - context menus;
  - ranking controls;
  - rename & delete.
- Mounts & unresolved proxies come back in two extra fields, `mounts` & `unresolved`, which only the published view lists (FR-018).

**Rationale**: “Reuse the existing file view” is in the spec’s Assumptions, & Principle II prefers one view with a data source to two near-copies. The screens from 007 (A–E) & their URL parameters work unchanged.

**Alternatives considered**: A separate `PublishedView` component: duplicates the breadcrumbs, listing, file display & versions table.

## R7 — Versions in a published view

**Decision**: A published Content’s versions are its `blobs`, chained by `previous`. The current one is the Blob no other names as `previous`, ties going to the greatest uuid, which is the rule `listing.ts` uses in the graph. `publishedVersions` returns them newest first, in `versions.remote.ts`’s `Version` shape.

**Rationale**: Same screens, same data; the published blocks already carry the chain.

## R8 — Registering as the `web+mimis` handler

**Decision**: The Settings dialog has a “Open Mïmis links here” button that calls `navigator.registerProtocolHandler('web+mimis', `${origin}/?link=%s`)`. It is hidden where `registerProtocolHandler` is missing (Safari). The root page, given `?link=`, parses it (R3) & replaces the URL with the link’s site URL. The search field does the same for a pasted `mïmis://`, `mimis://` or `web+mimis://` link on submit (FR-019).

**Rationale**:

- Browsers allow only `web+` schemes, or a fixed safelist, as custom handlers (clarified 2026-12-05).
- The handler URL must be on the site’s own origin & contain `%s`; the root path is always routable.

**Alternatives considered**: A dedicated `/open` route: one more route for what the root page can do in a few lines.

## R9 — Copying a published link

**Decision**: A `myDevice` query returns the signed-in user’s publishing device: the first `Device` by `createdAt`, which is the one `prepare()` signs with, & whether it has a head. The actions menu gets “Copy Mïmis Link” & “Copy Link”. They copy `mïmis://<me>@<device>/<path>/` & the site URL for the current path & view. They are enabled only when that device has published & the current path is in its latest published tree, so a copied link never opens as “not found”.

**Rationale**: FR-017 asks for both forms (clarified as offering both). Using the same device `prepare()` uses means the link names the Update chain the author actually publishes to.

## R10 — Missing authors, devices & paths

**Decision**: `published` returns a union instead of throwing for the legitimate misses (FR-016):

- `{ missing: 'author' }`
- `{ missing: 'updates' }`
- `{ missing: 'path', nearest: Array<string> }`, where `nearest` is the longest existing prefix of the requested path.

A device id that isn’t the author’s isn’t a miss: it opens a conglomeration (R13).

Malformed `author` / `device` values are refused by the query’s schema with a 400. The page checks them first & shows “This link is incomplete or malformed.” without calling. A block that can’t be fetched in `settings.ipfsTimeout` is a 504 & shows as an error (FR-007).

**Rationale**: Principle II reserves sentinels for legitimate variance. A link to something unpublished is ordinary; a corrupt block is not.

## R11 — The editor’s existing `mimis:` scheme

**Decision**: No editor change. The VS Code extension already uses `mimis:/<path>`, with no authority, for the user’s own working tree. Published links always have an authority (`mimis://<address>@<device>/…`), so the two don’t collide, & the editor can adopt the authority form later.

## R13 — The conglomeration view

**Decision**: When a reference has no `device`, or names one the author doesn’t have, `published` reads the path in the latest Update of every one of the author’s devices with a recorded Update. Each read uses its own cached reader (R5). The folders are merged by name; the files stay apart, each tagged with its device. Devices are ordered newest Update first, by the Update’s `createdAt`. That is the author’s stated time; the signature doesn’t cover it, so anyone relaying the Update could change it, but not the files, so it only orders & labels. A device the author has with nothing published gets `{ missing: 'updates' }` instead, since the link names a real device.

**Rationale**:
- “All possible files” means alternatives aren’t resolved across devices. Two devices’ `notes.txt` are two rows, & choosing one opens that device’s view, where FR-011’s single-tree rules apply again.
- Folders carry no content of their own, so merging them by name loses nothing & keeps navigation to one entry per name.
- Reusing per-device readers keeps the cost at devices × path depth. SC-008 bounds it for up to 10 devices.

**Alternatives considered**:
- Picking the newest device’s tree: hides files the author published elsewhere, against “all possible files”.
- Merging files by name across devices: needs a precedence rule between devices the spec doesn’t give.
- Spanning every author: out of scope (spec Assumptions).

## R12 — Security posture

**Decision**: The `published` & `publishedVersions` queries need no session.

- They read only signed, content-addressed blocks reachable from a recorded Update, which are public by Principle I, & never the working graph (FR-011).
- Inputs are validated with valibot: address & uuid patterns, & a path of at most 256 segments. A conglomeration reads at most one tree per device the author has recorded.
- The reader cache is bounded (R5), & block reads keep Kubo’s timeout.
- All the existing remotes still require a session, so FR-009 holds.

**Rationale**: Unauthenticated reads are new surface. Keeping them to immutable public data, with bounded memory & bounded fetches, is the whole exposure.
