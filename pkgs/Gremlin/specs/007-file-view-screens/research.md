# Research: File View Screens

Each item resolves a question the spec leaves to planning. The format is Decision, Rationale, Alternatives considered.

## R1 — One `View` value replaces `showContents`

**Decision**: The pane's state is the path plus a `View`, a discriminated union in `src/lib/views.ts`:

- `{ screen: 'spots' }` — A, or B when the Spot is a leaf (R2)
- `{ screen: 'contents' }` — C
- `{ screen: 'content', content, version? }` — D
- `{ screen: 'versions', content }` — E

`View` replaces the `showContents` boolean everywhere it's bound today: `+page.svelte`, `FileView`, `FileBrowser`, and `Breadcrumbs`. `queryOf(view)` and `viewOf(params)` convert it to and from the address's query (R3).

**Rationale**: Five screens can't be carried by one boolean, and a union makes impossible combinations, such as a version without a Content, unrepresentable. Each existing binding changes type, not shape, so the diff stays small.

**Alternatives considered**:

- Separate booleans and ids per screen. Rejected: these allow contradictory states that would have to be checked at run time.
- A route per screen, such as `/contents/…/path`. Rejected: Spot names are arbitrary, so a reserved segment could collide with a real Spot. It would also split the catch-all route the app relies on.

## R2 — A and B share `{ screen: 'spots' }`, and the listing decides

**Decision**: A pure `screenOf(listing, view)` in `views.ts` resolves what to show:

| `view.screen` | Condition | Screen |
| --- | --- | --- |
| `spots` | the Spot CONTAINS any Spot, or holds no Content | A |
| `spots` | it CONTAINS none and holds a Content | B, showing `contents[0]` |
| `contents` | — | C |
| `content` | the Content's uuid is among `contents` | D, with `version` when given |
| `versions` | the Content's uuid is among `contents` | E |
| `content` or `versions` | the uuid isn't among `contents` | C, with a `gone` notice (FR-016) |

This generalises today's `showsContents()`, which it replaces. A leaf now lands on B in either layout. Today a leaf in the table layout lands on the Contents table.

**Rationale**: Opening a Spot carries no knowledge of what it holds, so B's address is the plain path, which makes FR-003 true for links from anywhere: tiles, search results, breadcrumbs, and typed URLs. A pure function is testable without the DOM.

**Alternatives considered**: A distinct `?best` address for B. Rejected: every navigation into a Spot would first need its listing to choose the address.

## R3 — Address grammar

**Decision**: The path stays the URL's path. The view rides in the query:

| Screen | Query |
| --- | --- |
| A / B | *(none)* |
| C | `?contents` (unchanged from today) |
| D | `?content=<Content uuid>` and optionally `&version=<Blob cid>` |
| E | `?versions=<Content uuid>` |

**Rationale**:

- `?contents` keeps existing links working.
- A Content's `uuid` is stable across publishing and rebuilds; graph ids aren't.
- A Blob has no uuid of its own. Its `cid` names its data exactly, so two versions with the same cid show the same thing.
- `resolve()` takes no query, so the page already appends the query after it. The same pattern carries over.

**Alternatives considered**:

- Graph ids. Rejected: they change on rebuild, so shared links would break.
- The `IS` edge uuid for a version. Rejected: it's unique but opaque, and it buys nothing over the cid for display.
- A version index such as `~2`. Rejected: it shifts whenever a version is added.

## R4 — Versions are read by a new query

**Decision**: There are two new functions in `src/lib/server/versions.ts`. `versionsOf({ source, content })` reads one Content's rows. `versionsAt({ source, from, path, content })` finds the Content by uuid at `path`, then calls it. A thin `versions` query remote over `versionsAt()` lives in `src/lib/remotes/versions.remote.ts`, so the lookup and its 404 are tested against JanusGraph rather than through the remote (Principle III).

- **Proxies**: it follows `MOUNT` from the Content to the Content that carries Blobs, as `currentBlob()` does, so a proxy lists its target's versions.
- **Rows**: it reads every `IS` edge with its Blob's `cid`, `size`, and `createdAt`, the edge's `published`, and the id of the Blob it names as `PREVIOUS`.
- **Order**: rows are ordered in JS by walking `PREVIOUS` from the current Blob, the one no other Blob names. A chain that branches, or that leaves Blobs unreached, throws (Principle II), since `putRepresentation()` only ever writes a line.
- **Author**: `ownersOf()` of the Content's holder. Only a Content's owner writes its Blobs, so every row has the same author.
- **Lookup**: `versionsAt()` finds the Content by uuid among `listingAt(path).contents`. That reuses the precedence rules, scopes the lookup to what the user can see, and returns 404 when the Content isn't there (FR-016). It also avoids scanning by an unindexed uuid.

**Rationale**: Gremlin's `repeat()` is breadth-first (see memory), so the order would have to be rebuilt anyway. Ordering a short list in JS is simpler and is tested directly.

**Alternatives considered**: A `repeat(out('PREVIOUS'))` path traversal with a depth key. Rejected: it is more traversal for the same result, and it can't detect a branch.

## R5 — The version count shown on C

**Decision**: `contentsOf()` gains a `versions` projection: the number of `IS` edges of the Content, or of its proxy target. This is the same `emit().repeat(out('MOUNT'))` walk that `currentBlob()` does. `Content` gains `versions: number`, so the listing and `ranking` carry it, and `ChoicesTable` shows it (FR-007).

**Rationale**: It's one cheap count per Content in a traversal that already visits each one, so there's no extra request per row.

**Alternatives considered**: Calling `versions` per row. Rejected: it's N requests to draw one table.

## R6 — Ctrl+Left Click opens the menu on every platform

**Decision**: `navigateOnClick()` gains an optional `menu` callback.

- A primary click with only Ctrl held calls `menu(evt)` and prevents the default.
- Other modifiers still return early, so the browser opens a new tab (FR-019).

The existing `oncontextmenu` + `ctrlKey` handlers stay, because macOS turns Ctrl+click into `contextmenu` and fires no `click`. Long-press is unchanged.

The menu's state grows from a Spot tile to an item, a Spot or a Content. Its entries are added by item kind (FR-010–FR-012):

- **"Contents"** goes to `{ screen: 'contents' }` at the item's Spot.
- **"Versions"** goes to `{ screen: 'versions', content: uuid }` at the item's Spot, using the top-ranked Content for a Spot.

**Rationale**: Today Ctrl+click on Linux and Windows reaches `click` and the browser opens a new tab, so the menu only opens on macOS or with Ctrl+right-click. The spec makes Ctrl+Left Click the trigger everywhere. Folding it into the click helper keeps one place that decides what a click means.

**Alternatives considered**: A separate `onclick` handler on every tile. Rejected: it duplicates the modifier logic in four places.

## R7 — What "clicking the Content" means on B and D

**Decision**: B and D render the Content in a `<figure>`.

- An image is wrapped in the link.
- A video or embedded object (PDF and so on) consumes its own clicks for controls, so its `<figcaption>` (name, type, size, choices) is the link.
- A type that can't be shown inline renders its icon inside the link (FR-017).

The link's `href` is the C address, or the E address when D is showing a version (FR-006, FR-014). The images stay draggable with `dropSource`, as tiles are.

**Rationale**: Browser media controls don't expose a "click outside the controls" event. A caption link is a reliable, keyboard-reachable target, and it satisfies US2 scenario 5.

**Alternatives considered**: A transparent overlay over the video. Rejected: it blocks the controls.

## R8 — Notices and refresh

**Decision**: A `gone` result from `screenOf()` renders a `<p role="status">` above C naming the missing Content or version (FR-016). No subscription is added. Screens re-read the listing on navigation, and the user's own commands already call `listing().refresh()` (clarification 4).

**Rationale**: This matches the clarified behaviour and adds no new channel.

## R9 — Layout and breadcrumbs

**Decision**: `settings.detailsView` keeps persisting A's layout (FR-004), and it now affects only A. The breadcrumb facet now toggles between `{ screen: 'spots' }` and `{ screen: 'contents' }` on `view`. It still shows the Content icon and count, landing on A or C.

**Rationale**: Both already exist. Only the bound value changes type.

## R10 — The second pane

**Decision**: `FileView` holds its own `view` with a default of `{ screen: 'spots' }`. Only the first pane is bound to the address. The second pane is unbound, as its path is today, and the same screens and rules apply to it.

**Rationale**: This mirrors how the second pane already handles `path`.
