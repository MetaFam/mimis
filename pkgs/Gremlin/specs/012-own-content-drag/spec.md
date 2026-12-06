# Feature Specification: Drag a Spot’s Own Content to Another Spot

**Feature Branch**: `012-own-content-drag`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "In the list view I can't move a spot's ⨷ content image to a different spot. It says: \"The dragged item doesn’t say what it is or where it’s from.\". If the spot already has content in this situation, I want the incoming content to take the first place."

## Background

Spec 009 added the `⨷` entry: the first entry in a listing (screen A) that holds Spot children and Contents of its own. It stands for the listed Spot’s own Contents and shows the best one. Spec 009 kept `⨷` from being dragged as a Spot, but it gave it no other way to be dragged. In the table layout the entry can still be picked up as an ordinary link. When it is dropped, the drop can’t tell what was dragged or where it came from, so it fails with “The dragged item doesn’t say what it is or where it’s from.” In the icons layout the entry can’t be picked up at all.

Today a Content moved to another Spot goes to the end of that Spot’s ranking. If the destination already holds Contents, the moved one is not what the destination shows.

This feature makes the `⨷` entry a drag source for the Content it shows, so it can be moved to another Spot. When the destination already holds Contents, the moved Content becomes its first, best Content.

## Clarifications

### Session 2026-12-05

- Q: Does first place apply only to Contents dragged from `⨷`, or to every Content move? → A: Every Content move, from `⨷` or from screen B, puts the moved Content first.
- Q: When `⨷` is dragged to another Spot, which Contents go? → A: Only the best Content, the one `⨷` shows; the Spot’s other Contents stay.
- Q: What does dragging `⨷` do when its best Content comes from a mounted layer? → A: Nothing: `⨷` can’t be dragged then; it still opens and offers its menu.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Move the shown Content out of `⨷` onto another Spot (Priority: P1)

A user is looking at the listing of a Spot that has children and Contents of its own. They drag the `⨷` entry (its picture or its row) onto one of the children, or onto a breadcrumb for another Spot. The Content shown by `⨷`, the listed Spot’s best Content, moves there. The listing refreshes: the next Content (if any) now shows on `⨷`, and the destination now holds the moved Content.

**Why this priority**: This is the reported bug. The move fails every time.

**Independent Test**: Open a Spot `art` with children `sketches` and `prints` and one image Content. Drag `⨷` onto `prints` in the table layout. Check that no error appears, that `prints` now holds the image, and that `art`’s listing no longer shows a `⨷` entry.

**Acceptance Scenarios**:

1. **Given** `art`, with children `sketches` and `prints` and Contents `a.png` (best) and `b.png`, in the table layout, **When** the user drags the `⨷` row onto the `prints` row, **Then** `a.png` moves to `prints`, no error is shown, and `art`’s `⨷` now shows `b.png` with one choice.
2. **Given** the same Spot in the icons layout, **When** the user drags the `⨷` tile’s picture onto the `sketches` tile, **Then** `a.png` moves to `sketches`.
3. **Given** `art` holds a single Content, **When** it is dragged from `⨷` onto `prints`, **Then** `art`’s listing shows no `⨷` entry afterward, as it has no Contents left.
4. **Given** the listing of `art/prints`, **When** the user drags its `⨷` onto the breadcrumb for `art`, **Then** the Content moves to `art`, as dragged Spots already can.
5. **Given** a `⨷` entry, **When** it is dragged and dropped back onto itself or onto the listing’s background (the same Spot), **Then** nothing moves and no error is shown.

---

### User Story 2 - The incoming Content takes first place (Priority: P1)

When a moved Content (dragged from `⨷` or from screen B) lands on a Spot that already holds Contents, it goes to the top of that Spot’s ranking, ahead of what was there, so it becomes the Content the Spot shows. The Contents already there keep their order behind it.

**Why this priority**: The user asked for this explicitly. A move that hides the moved Content behind the existing ones looks like it did nothing.

**Independent Test**: Drag `art`’s `⨷` (showing `a.png`) onto `prints`, which already holds `p1.jpg` then `p2.jpg`. Open `prints` and check its Contents are ranked `a.png`, `p1.jpg`, `p2.jpg`, and that its entry in `art`’s listing now shows `a.png` with 3 choices.

**Acceptance Scenarios**:

1. **Given** `prints` holds `p1.jpg` (first) and `p2.jpg`, **When** `a.png` is dragged from `art`’s `⨷` onto `prints`, **Then** `prints`’s Contents are ranked `a.png`, `p1.jpg`, `p2.jpg`.
2. **Given** the same move, **When** `art`’s listing refreshes, **Then** the `prints` entry shows `a.png` as its preview and 3 choices.
3. **Given** `prints` holds no Contents, **When** `a.png` is dropped on it, **Then** `a.png` is its only Content.
4. **Given** the move, **When** the page is reloaded, **Then** the new ranking is still in place.

---

### User Story 3 - Clear messages for drags that can’t move (Priority: P3)

If a drag can’t be turned into a move, the user is told why in plain words. Examples: a link dragged from elsewhere on the page, or a Content the user may not move. The message doesn’t mention dragged items that don’t “say what they are”.

**Why this priority**: It only matters once the main path works. It keeps whatever cases remain from being confusing.

**Independent Test**: Drag an unrelated link (such as a breadcrumb’s text from another page) onto a child entry, and check that the message says the dropped item can’t be moved here.

**Acceptance Scenarios**:

1. **Given** something the browser can drag but the listing doesn’t know how to move, **When** it is dropped on an entry, **Then** nothing moves and the message says this kind of item can’t be dropped here.

---

### Edge Cases

- The best Content shown by `⨷` comes from a layer mounted into the Spot, not from the user’s own Spot. The entry can’t be dragged, since the user can’t take it from someone else’s Spot. It still opens and offers its menu as before.
- A published (read-only) tree gives no drags, so `⨷` can’t be dragged there, as with every other entry.
- The Content is moved as it is, with all its versions. It is not copied. The Ctrl modifier changes nothing here, as for other Content moves today.
- Dropping onto a child that is itself a mount or proxy follows the same ownership rules as moving any Content there today. If the user doesn’t own the destination, the move is refused with a message and nothing changes.
- A Content dragged from screen B by its picture also takes first place at its destination, as a `⨷` drag does.
- Dragging `⨷` is never taken for dragging a Spot: the listed Spot and its children stay where they are.
- A child literally named `⨷` is still an ordinary Spot entry and drags as a Spot.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The `⨷` entry MUST be a drag source, in both the icons and the table layout, for the Content it shows: the listed Spot’s best Content. Only that one Content moves; the listed Spot’s other Contents stay, in their order.
- **FR-002**: A dragged `⨷` MUST carry enough to identify the Content and the Spot it is taken from, so a drop can move it without error.
- **FR-003**: Dropping a dragged `⨷` on a child entry (tile or row) MUST move the Content from the listed Spot to that child. Dropping it on a breadcrumb MUST move it to that breadcrumb’s Spot.
- **FR-004**: A Content moved to another Spot, whether dragged from `⨷` or from screen B, MUST be ranked first among the destination Spot’s Contents, with the destination’s existing Contents kept in their order after it.
- **FR-005**: When the destination holds no Contents, the moved Content MUST become its only Content.
- **FR-006**: Dropping a dragged item, a `⨷` or any other Content or Spot, on the Spot it was taken from (its own entry, the listing’s background, or that Spot’s breadcrumb) MUST move nothing and show no error.
- **FR-007**: After a move, both the source listing and the destination MUST show the new state without a manual reload. The source’s `⨷` MUST show its next Content or disappear. The destination’s entry MUST show the moved Content as its best when the destination’s own Contents rank first (see Assumptions).
- **FR-008**: The `⨷` entry MUST NOT be draggable when its best Content comes from a mounted layer rather than the user’s own Spot, or when the tree is shown read-only.
- **FR-009**: A drop that can’t be read as a move MUST leave everything unchanged and tell the user, on the page, in plain words why. Unknown drag sources get “This can’t be dropped here.” Moves the server refuses (e.g. a Content or Spot the user may not move, or a name already taken) get the server’s reason. File drops that fail are reported the same way.
- **FR-010**: This replaces today’s placement of moved Contents, which ranked them last at their destination.
- **FR-011**: This revises spec 009’s FR-008: the `⨷` entry is still never dragged as a Spot, but it is dragged as the Content it shows.

### Key Entities

- **Own-Contents entry (`⨷`)**: As in spec 009. It is now also a drag source for its best Content, taken from the listed Spot.
- **Content ranking**: A Spot’s ordered Contents, best first. A Content moved in from another Spot goes to the front.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of `⨷` drags onto another Spot the user owns, in either layout, end with the Content moved and no error shown.
- **SC-002**: After such a move onto a Spot whose own Contents rank first, the destination shows the moved Content as its preview in 100% of cases.
- **SC-003**: The user can see the result of a move in both the source and the destination within 1 second, with no manual reload.
- **SC-004**: The message “The dragged item doesn’t say what it is or where it’s from.” is never shown for a drag that starts on a listing entry.

## Assumptions

- “The list view” is screen A. The fix covers both of its layouts (table rows and icon tiles), as spec 009’s drop rules do.
- “A spot’s ⨷ content image” is the Content `⨷` shows, the listed Spot’s best Content. Only that one Content moves; the Spot’s other Contents stay.
- “Take the first place” applies to every Content move, so the same drop ranks the same way wherever the drag started.
- “First place” means first in the destination Spot’s own ranking. Where that ranking is merged with mounted layers, the merge is unchanged: layers ranked above the destination’s own Contents still come first, and if the destination’s own first Content is a proxy, the moved Content shows just before the proxy’s place in the merged list rather than at the top.
- Moving keeps the Content’s identity and its versions, as Content moves do today.
- Ownership checks for moves are unchanged: the user must own both the source and destination Spots.
