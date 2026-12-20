# Research: System Entry Icons

## R1 — The system's pictures

**Decision** (2026-12-20, replacing the `mimisIcon` and `usersIcon` settings):

- `mergeSystem` in `programs.ts` merges an `icons` Spot into the system Spot, with fixed uuids as `users` has. `seedIcons` adds a Spot with one `image/svg+xml` Content for each shipped picture whose name `icons` lacks: `home` and `users`.
- The pictures are `src/assets/well.svg` and `src/assets/users.svg`, read by the server with `?raw`. Each is one raw block, so its cid is computed without Kubo.
- `storeIcons` puts and pins the blocks once a process, when `/` or a `/Mïmis/` path is first listed. A failure is logged and retried on the next listing.

**Rationale**:

- **They are content**: they can be browsed and opened, and a later Program gets a picture by adding a file, with no new setting.
- **Seeding only missing names** keeps a picture that was changed in the graph. A new version of a shipped file therefore doesn't replace one already seeded.
- **Kubo being down** costs the pictures, which fall back to the folder icon, and not the listing.

**Cost**: a browser or a deployment can no longer choose its own pictures without changing the graph.

## R2 — Which entry shows which picture

**Decision**: An entry of `/Mïmis/` shows the picture of `/Mïmis/icons/` that shares its name, and `Mïmis` itself shows `home`. `locate` and `systemChild` give its cid as `icon`, and the client makes the URL with `toHTTP`.

- An entry that is a Spot also carries its `contents`, so a file in `icons` shows itself.
- An entry a Program lists has neither, and is the only kind whose picture is asked for at `/api/picture` (R3).
- A path to a Spot holding only Contents gives its whole listing, so it opens as a file. `publishedVersions` needs no device for one.

**Rationale**: The cid rides along with the listing, so the browser's own gateway is used, with no request per entry and no `404` for one without a picture.

## R3 — The picture endpoint

**Decision**: There is a new GET endpoint, `/api/picture/[...path]`, for a Program entry's path:

- It runs `locate({ source, path })`.
  - A `{ walk: { owner } }` answer is read with `publishedAt({ source, blocks, author: owner, path: [] })`, with no device. The walk's `uuid` and remaining path are ignored, since the picture is the owner's (FR-008).
  - `pictureOf(result)` gives `contents[0]` of a published listing or a conglomeration if its type matches `^image/`, and otherwise `null`.
- A picture answers `302` to `toHTTP({ cid, pattern })`, with `Cache-Control: no-cache`. `pattern` is the browser's gateway setting, which `settings.svelte.ts` copies from `localStorage` to a `SameSite=Lax` cookie on load and on save. Without the cookie, it is the server's own.
- Every other outcome is a `404`:
  - `{ entries }`, or `{ missing }` from `locate`;
  - a `4xx` thrown by a script;
  - any `{ missing }` from `publishedAt`;
  - `null` from `pictureOf`.
- A path not under `/Mïmis/` is a `400`. A `5xx` keeps its status, whether `locate` or `publishedAt` throws it.

In the listing, each `{ entries }` tile is an `<img loading="lazy">` whose `src` is this endpoint, with the folder icon as its fallback on `error`.

**Rationale**:

- **Names aren't delayed (FR-011)**: the users list stays names only, as fast as now.
- **Only pictures in view load**: `loading="lazy"` fetches only images near the viewport, with no observer code.
- **One fallback covers every failure**: the `error` event fires for a `404`, a `504` or a body that isn't an image.
- **Isolation**: the redirect keeps users' SVGs off the site's origin.
- **The picture is the owner's**: reading the owner's root, rather than wherever the walk lands, makes any Program's walk show the right picture (FR-008). It also needs no walk code shared with `published`.
- **Several devices**: a conglomeration's `contents` are ordered newest device first, then best first. So `contents[0]` is the best Content of the newest Update whose root has Contents, as the spec's edge case requires.

**Alternatives considered**:

- **Pictures in the users list**: that would read 10,000 trees before returning.
- **A query per tile**: that would fire 10,000 queries unless gated by an observer.
- **The gateway in the query**: that would be an open redirect, since any link could choose the target.
- **Streaming bytes through the server**: that buffers whole files and serves untrusted SVG from the site's origin.
- **An address-keyed `/api/avatar/<address>`**: simpler for users, but other Programs' entries aren't addresses, and the client can't know whose tree they lead into.
- **`/Mïmis/avatar` in the user's tree**: tried on 2026-12-06 and withdrawn. It needed each user to keep a `Mïmis` of their own, merged with the system's, which reversed three of spec 017's rules.

## R4 — Program listings as tiles

**Decision**: `{ entries }` results render through the same icon and table layouts as a folder listing (FR-006):

- **One `arranged(tiles)` snippet**: the icons `<ul>` and the table move into it, rendered by both branches, with the same view buttons.
- **A new `entryTile({ name })`**: shortened name, full label, inert, with `src` from its `icon`, its `contents` or `pictureURL(at)`, in that order, and `fallback: Folder`.
- **A `fallback: string | null` on tiles**: the image's `error` handler swaps to it once. It is set only for system and computed entries, so a broken image of a file's own Content still looks broken.
- **`loading="lazy"` on tile images.**
- **System rows**: the root's `Mïmis` row draws its `icon`, and its Children cell is empty, since a Program's count would mean running its script.
- **The `.folders` markup and CSS stay**: the conglomeration view still uses them. Only the `{#snippet entries}` body changes.

## R5 — `toHTTP` in its own module

**Decision**: Move `toHTTP` from `src/lib/index.ts` to a new `src/lib/gateway.ts`, and re-export it from `index.ts`. The endpoint imports it from `#lib/gateway.js`.

**Rationale**: `index.ts` imports five remote modules and the uploads store. The endpoint shouldn't load those just to format a gateway URL.

## R6 — Freshness

**Decision**: A new picture shows on the next page load (SC-003). The `302` is never cached, but the browser may keep an image under the same `/api/picture/…` URL while the page is open.

**Rationale**: A changing value in the URL would need to know when each user last published, which only the walk finds out. A reload is what the user would do after publishing anyway.

## R7 — `Mïmis` as a mount in each root (not adopted)

**Question**: Could each user's root have a `Mïmis` entry that mounts the system tree, so that `Mïmis` is a regular Spot of theirs?

**Decision**: No. The system Spot stays ownerless and unlinked, and the `listing` remote keeps appending it to `/`, as spec 017 R1 decided.

**Rationale**:

- **It would be published**: publishing walks every mount from the root, so every published tree would carry a mount to the system Spot. That breaks 017 FR-013. The system Spot has no published version, so readers of the tree would see a mount they can't open.
- **Mounts lead to Spots, and `users` is a Program**: listing and walking through mounts resolve Spots and their `CONTAINS`. `users` is answered by `locate` running a script. Both would need to learn about Programs.
- **Every root would need the mount, kept intact**: it would be made with the root on a user's first request, and existing roots would need a backfill. As the user's own edge, it could be renamed or deleted, so those would still need refusing.
- **The special cases would move, not go away**: publishing would have to skip the mount, and walks would still route through `locate`. Today's rules live in one place: the listing appends the row, and no one owns it.
