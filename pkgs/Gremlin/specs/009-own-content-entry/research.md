# Research: Own Content Entry

## R1 — Addressing B for a Spot that has children

**Decision**: Add a view `{ screen: 'best' }`, written `?best`. `screenOf()` maps it to B with `contents[0]`, or to A when the Spot holds no Contents. Clicking `⨷` sets this view.

**Rationale**:
- `screenOf()` maps the default view (`spots`) to A whenever a Spot has children, so B needs its own view at such a Spot (spec FR-005).
- A distinct view keeps B’s meaning, the best Content, as the ranking changes, and gives reload and Back a stable address.
- From B, clicking the Content goes to C as it does today (Q1).

**Alternatives considered**:
- `{ screen: 'content', content: best.uuid }` (screen D). It looks the same on the day, but it pins one Content rather than the best: the address would show an old favourite after the ranking changed, and a version link would come back to it.
- Making `spots` mean B whenever there are Contents. That breaks spec 007’s rule that a Spot with children opens on A.

## R2 — Where the `⨷` entry is built

**Decision**: Build it on the client only, in `FileBrowser.svelte`, as a tile from the listing’s own `contents`. It goes first, ahead of `here.children.map(tileFor)`, when the listing has children and Contents. It is a tile with `own: true`, the name `⨷`, the best Content’s `src`/`alt`/`type`/`size`, `choices: contents.length`, and no `id`, `from`, or `childCount`.

**Rationale**:
- The listing already carries the Spot’s merged Contents across layers (spec US1-5), so there is no server change.
- Spec 008’s `childCount` is computed from children on the server and never sees `⨷`, which satisfies FR-010 by construction.

**Alternatives considered**: A server-side pseudo-child in `listingAt()`. It would pollute `children`, which spec 008’s count, `fsEntries.ts`, and renames all rely on.

## R3 — The drop rule for entries

**Decision**: Replace the `version` placement with an `entry` placement, which names the entry’s own name. `dropGenerator()` gains `named?: string | null`, the entry’s own name. For each top-level file dropped on an entry whose Spot is at `P`:
- **Matching names**: if the file’s `title === ext` (`ext.ext`) or `title === named`, call `addFiles({ path: P, files, onto: true, alternative: true })`. This adds a new Content of P, ranked last.
- **Other names**: call `addFiles({ path: P, files })`. Its own naming convention places `name.ext` in `P/name`, created if absent, as a drop on P’s listing would.
- **Folders**: the existing directory walk nests them under P, as before.

The tiles’ `version`/`nest` choice in `tileFor()` goes away. A child’s entry passes `named: name`. `⨷` passes `named: path.at(-1) ?? null`, so the root’s `⨷` matches only `ext.ext` (US3-7).

**Rationale**:
- `addFiles` already implements “`name.ext` goes to `P/name`, `ext.ext` goes onto P”, so the only new logic is the matching test and choosing `alternative` for a match.
- Names compare by `splitName()`, as `addFiles` splits them, so `my.photo.jpg` has the title `my.photo`.
- The `version` placement and its comment disappear (Principle II), and the background placements (`nest`, `alternative`) are untouched.

**Alternatives considered**:
- Keeping `version` beside `entry`: nothing would use it any more.
- Deciding per file on the server: `addFiles` doesn’t know which entry the files were dropped on.

## R4 — The entry isn’t a Spot

**Decision**:
- `⨷` gets no `use:dropSource`, no `draggable`, and no `data-kind`, `data-id`, or `data-from`. It can’t be dragged (FR-008).
- Its drop target sets `moves: false`, a new `dropGenerator()` option (default `true`), so a dragged Spot dropped on it does nothing.
- Its menu is `menuFor({ target: path, contents: true, content: best })`, with no `tile`, so rename, resolve-move, and delete don’t appear (FR-006). “Contents” and “Versions” come from `contents` and `content`.

**Rationale**: It reuses the menu and drop machinery unchanged, except for one option.

## R5 — Telling `⨷` apart from a child named `⨷`

**Decision**:
- `⨷` is keyed `''` in the `{#each}`. Children are keyed by their names, which are never empty, so a child named `⨷` doesn’t collide with it.
- Its link has `title` and `aria-label` “Its own Contents”, and its `name` cell, or the tile’s caption, reads `⨷` (FR-009).
- It carries `class="own"` for tests and styling.

**Rationale**:
- Svelte throws on duplicate keys, so the key has to differ.
- The accessible name tells the two apart for screen readers; position does the same for sight.

## R6 — Display

**Decision**:
- **Icons:** the tile renders as a file tile does, with the preview or icon and the choices badge when there are more than 1.
- **Table:** the row shows the icon, `⨷`, the best type, the Contents count, an empty Children cell, and the best Content’s size.
- **Link:** its `href` is `addressOf({ screen: 'best' })`. A plain click sets `view = { screen: 'best' }` without changing the path.

**Rationale**: FR-003 and FR-005. It is the same markup branch as other tiles, so they don’t drift apart.
