# Feature Specification: Child Count Column

**Feature Branch**: `007-file-view-screens`

**Created**: 2026-12-01

**Status**: Draft

**Input**: User description: "Add a column where appropriate the shows how many children are directly contained by a spot."

## Where the column belongs

Of the file view's tables (see spec 007's screens), only one lists Spots:

| Screen | Table lists | Gets the column? |
| ------ | ----------- | ---------------- |
| A.b, Spots as a table | The Spots this Spot contains | Yes: each row is a Spot that may contain others |
| C, Contents table | A Spot's Contents | No: a Content contains no Spots |
| E, Versions table | One Content's versions | No: a version contains no Spots |

The icons layout (A.a) has no columns, and search results are a list, not a table; neither is in scope.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See how full each folder is before opening it (Priority: P1)

A user browsing a Spot in the table layout sees, beside each listed Spot, how many Spots it directly contains, so they can tell a full folder from an empty one, and a folder from a file, without opening each.

**Why this priority**: It is the whole feature: the count is what the user asked for, and it is useful on its own.

**Independent Test**: List a Spot whose children contain 0, 1, and several Spots each, in the table layout, and check each row's count.

**Acceptance Scenarios**:

1. **Given** the table layout of a Spot listing `docs` (which contains `a`, `b`, & `c`) and `hat` (which contains nothing), **When** the listing shows, **Then** a "Children" column reads 3 for `docs` and 0 for `hat`.
2. **Given** a listed Spot whose children each contain further Spots, **When** the listing shows, **Then** its count includes only the Spots it contains directly, not their descendants.
3. **Given** a listed Spot that holds Contents but contains no Spots, **When** the listing shows, **Then** its count reads 0, while its "Choices" column still counts its Contents.
4. **Given** the icons layout, **When** the listing shows, **Then** nothing about it changes.

---

### User Story 2 - The count agrees with what opening the Spot shows (Priority: P1)

The number a row shows is exactly how many entries the user will see on opening that Spot's own listing, including Spots that reach it through other people's mounted layers and the user's own mounts, so the count never promises more or less than is there.

**Why this priority**: A count that disagrees with the listing it summarizes is worse than none.

**Independent Test**: For each row, open the Spot and compare its number of listed entries with the row's count.

**Acceptance Scenarios**:

1. **Given** a listed Spot `docs` that the user's tree and a mounted layer both contain, each with different children, **When** the listing shows, **Then** `docs` counts every distinct child name across both, as its own listing would show them.
2. **Given** a child name present in both layers, **When** the listing shows, **Then** that name counts once, as it lists once.
3. **Given** a listed Spot that contains a mount of another Spot, **When** the listing shows, **Then** the mount counts as one child, as it lists as one entry.
4. **Given** a Spot whose children change in another layer, **When** the user next loads the listing, **Then** the count reflects the change, as the rest of the listing does (spec 007, Q4).

---

### Edge Cases

- A Spot with Unicode or emoji names among its children counts each by name, as it lists them.
- A Spot that contains thousands of Spots shows the full count, not a capped or abbreviated one.
- A Spot whose mounts form a cycle counts its direct children once each; the cycle does not inflate or loop the count.
- A child whose link has moved (marked ⚠ in the listing) counts as a child, as it is listed.
- An empty listing (a Spot containing nothing) shows the table's empty state, with no column to fill.
- Sorting or reordering the table is out of scope; the column only displays.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The table layout of screen A MUST show, for each listed Spot, how many Spots it directly contains, in a column headed "Children".
- **FR-002**: The count MUST equal the number of child Spots that Spot's own screen A listing shows, not counting its own-Contents entry `⨷` (spec 009 FR-010): distinct child names across the user's tree and every mounted layer, each name once, including mounts and moved links.
- **FR-003**: The count MUST include only direct children, not descendants further down.
- **FR-004**: A Spot containing no Spots MUST show 0, whatever Contents it holds.
- **FR-005**: The count MUST be shown in full, right-aligned with the table's other counts.
- **FR-006**: Screens C and E, and the icons layout of A, MUST NOT change.
- **FR-007**: Each row's count MUST appear together with the rest of its row, not after it, and MUST NOT slow the listing beyond SC-003's bound.

### Key Entities

- **Spot**: A named place in a tree. It contains other Spots and holds Contents. Its child count is the number of distinct names it lists, across the user's tree and the layers mounted into it.
- **Listing row**: One Spot as a row in screen A's table, with its icon, name, type, choices (Contents), and size, and now its children.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For every row of a listing, the count equals the number of entries the user sees on opening that Spot, in 100% of checked cases, including mounted layers and shared names.
- **SC-002**: A user can tell which of 20 listed Spots are empty, and which contains the most, without opening any of them.
- **SC-003**: A listing of 100 Spots, each containing up to 1,000, shows within the same time as it does without the column, to within a tenth of a second.

## Assumptions

- "Where appropriate" means wherever a table lists Spots; today that is only screen A's table layout. Tables of Contents and versions list things that contain no Spots.
- The header is "Children", beside "Choices", which counts a Spot's Contents; together they distinguish what a Spot contains from what it holds.
- The count follows the listing's union-mount rules, so it matches what the user sees, rather than counting only the user's own links.
- A count is shown as a plain number; no "folder"/"file" wording replaces 0, since the "Type" column already says "folder" for Spots without Contents.
- Counts update on the listing's next load, like the rest of the row (spec 007, Q4).
