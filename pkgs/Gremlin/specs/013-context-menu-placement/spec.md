# Feature Specification: Keep the Context Menu on Screen

**Feature Branch**: `013-context-menu-placement`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "When the context menu is accessed by an element on the right side of the screen, a portion of it is hidden by being drawn off the screen. ¿Can you use CSS's `position-try` to fix it?"

## Background

The item menu opens on a Ctrl+click or a long press. Today it always opens below and to the right of the point where the user clicked or pressed. When that point is near the right edge of the window, the right part of the menu falls outside the window. Its longest entries, such as “Edit /… in VS Code” and “Rename “…”…”, are cut off. Near the bottom edge the same thing happens to its last entries, which is where “Delete” sits.

This feature makes the menu open on whichever side of that point leaves it fully visible.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - The menu opens leftward near the right edge (Priority: P1)

A user Ctrl+clicks, or long-presses, an entry near the right side of the window, such as the last tile in a row or a cell at the right of the table. The menu opens to the left of the point instead of to its right, so every entry is fully visible and can be clicked.

**Why this priority**: This is the reported problem. Entries cut off at the edge can’t be read or reached.

**Independent Test**: Narrow the window so a tile sits within 100 pixels of the right edge, Ctrl+click it, and check that the whole menu is inside the window with its right edge at the click point.

**Acceptance Scenarios**:

1. **Given** an entry whose click point is closer to the right edge than the menu is wide, **When** the user Ctrl+clicks it, **Then** the menu opens with its right edge at the click point, entirely inside the window.
2. **Given** the same entry, **When** the user long-presses it on a touch screen, **Then** the menu opens the same way.
3. **Given** an entry with room to its right, **When** the user Ctrl+clicks it, **Then** the menu opens below and to the right of the click point, as today.

---

### User Story 2 - The menu opens upward near the bottom edge (Priority: P2)

Near the bottom of the window, the menu opens above the point instead of below it, so its last entries stay visible. Near the bottom-right corner it opens above and to the left.

**Why this priority**: It is the same fault on the other axis. It is less often hit, as the menu is taller than it is wide only when several entries show.

**Independent Test**: Shorten the window so an entry sits within 50 pixels of the bottom, Ctrl+click it, and check that the menu’s bottom edge is at the click point and the whole menu is visible.

**Acceptance Scenarios**:

1. **Given** a click point closer to the bottom edge than the menu is tall, **When** the menu opens, **Then** its bottom edge is at the click point and it is entirely inside the window.
2. **Given** a click point near the bottom-right corner, **When** the menu opens, **Then** it opens above and to the left of the point, entirely inside the window.

---

### Edge Cases

- **Menu wider or taller than the room on both sides** (a very narrow or short window): the menu is kept inside the window. In a narrow window its entries wrap to the room beside the point. In a short one it sits against the top edge, even if that means it no longer touches the click point.
- **Varying menu size**: how many entries the menu shows depends on what was clicked (Contents, Versions, Rename, Resolve move, Delete), and the entries’ text depends on names and paths. Placement uses the menu’s actual size each time it opens.
- **Reopening**: opening the menu at a new point places it afresh, without remembering the side chosen last time.
- **Scrolling**: the menu is placed relative to the visible window, not the page, so a scrolled listing places it the same way.
- **The listing’s own menu** (Ctrl+click on the listing’s background) and the menu in the Contents table follow the same rule as an entry’s.
- **Browsers without the needed layout support**: the menu opens as it does today, below and to the right, rather than failing to open.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The item menu MUST open below and to the right of the click or press point whenever it fits there entirely.
- **FR-002**: When the menu doesn’t fit to the right of the point, it MUST open to its left, with its right edge at the point.
- **FR-003**: When the menu doesn’t fit below the point, it MUST open above it, with its bottom edge at the point.
- **FR-004**: FR-002 and FR-003 MUST combine: near a corner, the menu opens on the side that fits on each axis.
- **FR-005**: When the menu fits on neither side of the point on an axis, it MUST be kept within the window on that axis: horizontally by wrapping its entries to the room beside the point, vertically by sitting against the window’s top edge.
- **FR-006**: Placement MUST be decided each time the menu opens, from its size at that moment and the window’s current size.
- **FR-007**: Every way of opening the menu (Ctrl+click and long press, on a tile, a table row, the listing’s background, or a Content in the Contents table) MUST follow FR-001 to FR-005.
- **FR-008**: Where the browser lacks the layout support this relies on, the menu MUST still open, placed as it is today.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In a window at least as wide and tall as the menu, 100% of the menu’s entries are fully visible wherever the user opens it.
- **SC-002**: Where there is room, the menu’s nearest corner touches the click or press point, within 2 pixels, in 100% of openings.
- **SC-003**: The menu shows in its final place at once: it is never seen in one place and then moved.
- **SC-004**: Openings with room below and to the right look exactly as they do today.

## Assumptions

- **“The context menu”** is the item menu opened by Ctrl+click or long press in the file browser (spec 004’s menu, extended in 007 and 009). Other popups (rename and notices dialogs, the configuration dialog) are centered dialogs and are out of scope.
- **The menu stays anchored to the click or press point** rather than to the element clicked, as it is today. Flipping happens around that point.
- **The user’s preference for the platform’s built-in fallback positioning** (CSS `position-try`) is recorded here as a constraint for planning: placement should come from declarative layout rules rather than from measuring and moving the menu in script, which could also make it visibly jump (SC-003).
- **Supported browsers** are the evergreen ones this project already targets. Where one lacks the support, today’s placement is an acceptable fallback (FR-008).
- **Right-to-left layouts** aren’t in use; “right” and “left” mean the physical sides of the window.
