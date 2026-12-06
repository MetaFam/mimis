# Feature Specification: Own Content Entry

**Feature Branch**: `master`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "When a Spot has both content and children. When displaying the list of children include a entry for the spot being listed's content named: '⨷'."

## Background

Today, a Spot that contains other Spots opens on its listing (screen A of spec 007), even when it also holds Contents of its own. Those Contents are reachable only through the breadcrumb facet or the item menu, so nothing in the listing shows they exist. A Spot that holds Contents and no children opens straight onto its best Content (screen B).

This feature puts the listed Spot's own Contents into its listing as one more entry, named `⨷`, so they sit beside the children and open like any file.

## Clarifications

### Session 2026-12-05

- Q: Where does clicking the `⨷` entry go? → A: To the Spot's best Content shown alone (screen B); clicking it there opens the Contents table (C).
- Q: Where does the `⨷` entry sit among the children? → A: Always first, before every child.
- Q: What does dropping files on `⨷` do? → A: A rule for drops on any entry in the listing: a file named `ext.ext` goes to the end of that entry's Spot's Contents; a file `name.ext` whose `name` is the entry's own path (its `CONTAINS` edge's) does the same; any other `name` is taken as the path of a `CONTAINS` from that Spot; folders are names that never match.
- Q: Does the drop rule apply in both of the listing's layouts? → A: Yes: icons and table rows alike.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See a folder's own Contents among its children (Priority: P1)

A user opens a Spot that contains other Spots and also holds Contents of its own. Its listing shows an entry named `⨷`, first, standing for those Contents, presented as a file would be: its best Content's preview or icon, and how many Contents there are to choose from.

**Why this priority**: Without it, a folder's own Contents are invisible in its listing; this is the feature.

**Independent Test**: Open a Spot with two children and two Contents, in both layouts, and check that a `⨷` entry comes first, showing the best Content and a choice count of 2.

**Acceptance Scenarios**:

1. **Given** a Spot `art` with children `sketches` and `prints` and two Contents, best an image, **When** the user opens `art` in the icons layout, **Then** the first tile is named `⨷`, shows the image's preview, and is badged with 2 choices, followed by `sketches` and `prints`.
2. **Given** the same Spot in the table layout, **When** it shows, **Then** the first row is named `⨷`, with the best Content's type, 2 choices, and the best Content's size, and an empty Children cell.
3. **Given** a Spot with children and no Contents, **When** it shows, **Then** no `⨷` entry appears.
4. **Given** a Spot with Contents and no children, **When** the user opens it, **Then** it opens onto its best Content as before (screen B), with no listing and so no `⨷`.
5. **Given** a Spot whose only Contents come from a layer mounted into it, **When** it shows with children, **Then** the `⨷` entry appears for those Contents, as they are the Spot's Contents in its listing.

---

### User Story 2 - Open the Contents from the entry (Priority: P1)

Clicking `⨷` opens the listed Spot's best Content on its own (screen B), exactly as clicking a Spot that holds only Contents does. From there the usual navigation applies: clicking it shows all the Contents (C), and so on.

**Why this priority**: An entry the user can see but not open is a dead end.

**Independent Test**: Click `⨷` and check that screen B shows the Spot's best Content at the same path, and that clicking it there shows C.

**Acceptance Scenarios**:

1. **Given** the `⨷` entry of `art`, **When** the user clicks it, **Then** screen B shows `art`'s best Content, the path stays `/art`, and the address asks for its best Content, so reload and Back show it again.
2. **Given** screen B reached from `⨷`, **When** the user clicks the Content, **Then** screen C lists all of `art`'s Contents.
3. **Given** screen B reached from `⨷`, **When** the user goes Back, **Then** `art`'s listing shows again, with `⨷` first.
4. **Given** the `⨷` entry, **When** the user Ctrl+clicks it (or long-presses it), **Then** the item menu offers "Contents" and "Versions" for the best Content, and no rename, move, or delete, as the entry is not a Spot.

---

### User Story 3 - Drop files on any entry, by name (Priority: P2)

Dropping on any entry of the listing, in either layout (a child's icon or table row, or `⨷`), places each dropped file by its name, against the entry's Spot and the entry's own name. For a child, that is the child Spot and the name it's listed under. For `⨷`, it is the listed Spot and that Spot's own name (the last segment of the path).

- **`ext.ext`** (a name that is only an extension, such as `png.png`): a new Content of the entry's Spot, ranked last.
- **`name.ext` where `name` is the entry's own name**: the same, a new Content of the entry's Spot, ranked last.
- **Any other `name.ext`**: goes into the entry's Spot under `name`, as if dropped on that Spot's own listing. That is, into its child `name`, made if absent.
- **Folders**: never match. A folder `docs` dropped on an entry nests under the entry's Spot as `docs`, its files placed within it as on any listing.

Dropping on the listing's background is unchanged.

**Why this priority**: It completes the entries' behaviour, but browsing matters first.

**Independent Test**: Drop `prints.jpg`, `jpg.jpg`, and `cover.jpg` on the child `prints`, and check that the first two become its last two Contents and the third lands in `prints/cover`.

**Acceptance Scenarios**:

1. **Given** the child `prints` and a dropped `prints.jpg`, **When** dropped on its icon, **Then** `prints` gains a new Content, ranked last, even if it already holds a JPEG, and gains no child.
2. **Given** a dropped `jpg.jpg`, **When** dropped on `prints`, **Then** the same happens.
3. **Given** a dropped `cover.jpg`, **When** dropped on `prints`, **Then** `prints/cover` holds it, made if it didn't exist.
4. **Given** `art`'s `⨷` at `/art` and a dropped `art.png`, **When** dropped, **Then** `art` gains a new Content, ranked last.
5. **Given** a dropped `sketch.png` on `art`'s `⨷`, **When** dropped, **Then** `art/sketch` holds it.
6. **Given** a dropped folder `prints/` on the child `prints`, **When** dropped, **Then** it nests as `prints/prints/…`, since folders never match.
7. **Given** the root's `⨷` (the root has no name), **When** `x.png` is dropped, **Then** it goes into `/x`; only `png.png` goes onto the root itself.

---

### Edge Cases

- A child Spot literally named `⨷` and the own-Contents entry are both listed; the own-Contents entry comes first and is marked as the Spot's own Contents (by its tooltip and accessible name) so the two can be told apart.
- The `⨷` entry is not a Spot: it is never dragged as a Spot, renamed, deleted, or moved, and dropping a dragged Spot on it does nothing.
- The root Spot, when it holds Contents and children, lists `⨷` too.
- When the last Content is removed (or the last child), the entry follows on the listing's next load: no Contents, no `⨷`; no children, the Spot opens on B.
- The child-count column of spec 008 counts child Spots: a child's count does not include its own `⨷` entry.
- Names match exactly, case and Unicode included: `Prints.jpg` dropped on `prints` goes into `prints/Prints`.
- A dotted name such as `my.photo.jpg` has the name `my.photo`, as names are split today.
- A file with no extension is named by its whole name, which is compared like any other.
- A best Content that cannot be shown inline shows its type's icon, as a file's tile does.
- Search results and breadcrumbs are unchanged.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: When a Spot contains at least one child and holds at least one Content, its listing (screen A, both layouts) MUST include an entry named `⨷` standing for its own Contents.
- **FR-002**: The `⨷` entry MUST come before every child.
- **FR-003**: The `⨷` entry MUST be presented as a file's entry is: the best Content's preview or icon, the number of Contents as its choices, and, in the table layout, the best Content's type and size. Its Children cell MUST be empty.
- **FR-004**: A Spot with no Contents, or with no children, MUST NOT list a `⨷` entry.
- **FR-005**: Clicking `⨷` MUST show the listed Spot's best Content alone (screen B) at the same path, with an address that reload and Back restore.
- **FR-006**: Ctrl+clicking or long-pressing `⨷` MUST open the item menu with "Contents" and "Versions", and MUST NOT offer rename, move, or delete.
- **FR-007**: Files dropped on any listing entry, in either layout, MUST be placed by name against the entry's Spot S and own name N (for `⨷`: the listed Spot and its last path segment): `ext.ext`, or `name.ext` with `name` = N, MUST become a new Content of S, ranked last; any other `name.ext` MUST go to S's child `name` (made if absent), placed as a drop on S's own listing would place it; folders MUST nest under S by their own names. Drops on the listing's background are unchanged.
- **FR-008**: The `⨷` entry MUST NOT be draggable as a Spot, and dropping a dragged Spot on it MUST NOT move anything. *(Revised by spec 012 FR-011: `⨷` is dragged as the best Content it shows, when that Content is in the user’s own Spot.)*
- **FR-009**: The `⨷` entry MUST be distinguishable from a child literally named `⨷`, by its position first and its accessible name.
- **FR-010**: Spec 008's child counts MUST count child Spots only, excluding any `⨷` entry.
- **FR-011**: FR-007 replaces spec 004's FR-018 rule for entries, under which a file dropped on a file's tile became a new version of its best Content of that type, spec 007's FR-018 for screen A (only drops on its background still nest), and spec 007's tile placements (`version` for a file's tile, `nest` for a folder's).

### Key Entities

- **Own-Contents entry (`⨷`)**: A listing entry standing for the listed Spot's own Contents (merged across its layers, best first). Not a Spot; it carries the best Content, the number of Contents, and acts on the listed Spot itself.
- **Spot**: As before. Its listing now has the `⨷` entry when it holds Contents and contains children.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In 100% of listings of Spots holding both Contents and children, the Spot's own Contents are reachable in one click from the listing.
- **SC-002**: A user can tell, from a folder's listing alone and without opening anything else, whether the folder itself holds Contents.
- **SC-003**: Listings with a `⨷` entry show as quickly as without one, to within a tenth of a second.

## Assumptions

- "The list of children" is screen A in both its layouts; search results and breadcrumbs are separate lists and stay as they are.
- The glyph `⨷` is shown as the entry's name; its tooltip and accessible name spell out that it is the Spot's own Contents.
- Spec 007's landing rule is unchanged: a Spot with children opens on A, now with `⨷` among its entries.
- Spec 008's count stays a count of child Spots, so a child holding Contents doesn't count its `⨷` entry. 008's guarantee ("equals the entries its listing shows") becomes "equals the child Spots its listing shows".
