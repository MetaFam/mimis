# Feature Specification: Cascade Stage Toggle

**Feature Branch**: `master`

**Created**: 2026-12-06

**Status**: Draft

**Input**: User description: "On the publishing page when a user ctrl-clicks on the include button by a spot with descendants, all the descendants will get the same state as the parent spot just got."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Stage a whole subtree with one ctrl-click (Priority: P1)

A signed-in user opens Publish with pending changes at `/docs/`, `/docs/guide/`, `/docs/guide/intro/`, and `/docs/api/`, all unstaged. Today they have to tick each row's include checkbox one at a time. Instead, they hold Ctrl and click the checkbox by `docs/`: `docs/` and every pending Spot below it move to the Staged section together, nested as before.

**Why this priority**: It is the request. Choosing what to publish is usually choosing a part of the tree, and a subtree of dozens of rows is tedious and error-prone to tick by hand.

**Independent Test**: With the four unstaged Spots above and an unrelated unstaged `/art/`, ctrl-click `docs/`'s checkbox and check that the four `docs` Spots are staged, `/art/` is still unstaged, and the dialog shows the result.

**Acceptance Scenarios**:

1. **Given** `/docs/`, `/docs/guide/`, `/docs/guide/intro/`, and `/docs/api/` are pending and unstaged, **When** the user ctrl-clicks `docs/`'s checkbox, **Then** all four are staged and appear in the Staged section nested as before.
2. **Given** the tree above and an unstaged `/art/`, **When** the user ctrl-clicks `docs/`'s checkbox, **Then** `/art/` stays unstaged.
3. **Given** `/docs/` is unstaged and `/docs/guide/` is already staged, **When** the user ctrl-clicks `docs/`'s checkbox, **Then** `/docs/` and every pending Spot below it are staged, and `/docs/guide/` stays staged.
4. **Given** `docs/` is folded, hiding its descendants, **When** the user ctrl-clicks its checkbox, **Then** its hidden descendants are staged too, and the row's fold state does not change.
5. **Given** `/docs/` and `/docs/guide/intro/` are pending but `/docs/guide/` has no changes and shows as context only, **When** the user ctrl-clicks `docs/`'s checkbox, **Then** `/docs/guide/intro/` is staged along with `/docs/`.

---

### User Story 2 - Unstage a whole subtree with one ctrl-click (Priority: P1)

The user staged everything, then decides `/import/` isn't ready. They ctrl-click the checkbox by `import/` in the Staged section, and `import/` and every pending Spot below it move back to Unstaged.

**Why this priority**: It is the same gesture in the other direction; the request says descendants take whatever state the parent just got.

**Independent Test**: With `/import/` and three pending Spots below it all staged, plus a staged `/docs/`, ctrl-click `import/`'s checkbox and check that the four `import` Spots are unstaged and `/docs/` is still staged.

**Acceptance Scenarios**:

1. **Given** `/import/`, `/import/a/`, `/import/a/b/`, and `/import/c/` are staged, **When** the user ctrl-clicks `import/`'s checkbox, **Then** all four are unstaged.
2. **Given** `/import/` is staged and `/import/a/` is unstaged, **When** the user ctrl-clicks `import/`'s checkbox, **Then** `/import/` is unstaged and `/import/a/` stays unstaged.
3. **Given** the root `/` is staged along with every other pending Spot, **When** the user ctrl-clicks the `/` checkbox, **Then** every pending Spot is unstaged.

---

### User Story 3 - Plain clicks are unchanged (Priority: P1)

A user who clicks a checkbox without holding Ctrl gets today's behavior: only that row's Spot changes.

**Why this priority**: The cascade must be opt-in, or staging a parent alone becomes impossible.

**Independent Test**: With `/docs/` and `/docs/guide/` unstaged, click `docs/`'s checkbox without Ctrl and check that only `/docs/` is staged.

**Acceptance Scenarios**:

1. **Given** `/docs/` and `/docs/guide/` are unstaged, **When** the user clicks `docs/`'s checkbox without a modifier, **Then** `/docs/` is staged and `/docs/guide/` stays unstaged.
2. **Given** a row with no pending descendants, **When** the user ctrl-clicks its checkbox, **Then** only that row's Spot changes, as with a plain click.

---

### Edge Cases

- A parent is staged while some of its descendants are unstaged, so the descendants appear in the other section, nested under a context row: the cascade reaches pending descendants in both sections, not only those shown beneath the clicked row.
- A descendant is already in the target state: it stays there and is not toggled.
- Descendants are folded out of view: they are changed all the same.
- A descendant has a context row between it and the clicked row: the context row has no checkbox and no state; the pending descendant below it is changed.
- The change fails part-way, for example the session has expired: no Spot's state changes, the dialog shows the error, and the rows show their states as before.
- A subtree holds thousands of pending Spots, as after a large import: the whole subtree changes in one action, without the user waiting noticeably longer than for a single row.
- The user is on macOS, where Ctrl-click opens a context menu: ⌘-click cascades as well.
- A keyboard user toggles a focused checkbox with Space while holding Ctrl (or ⌘): the change cascades as a ctrl-click does.
- The "Stage Everything" / "Unstage Everything" control is unchanged.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: When the user activates a row's include checkbox while holding Ctrl (or ⌘), the system MUST set that row's Spot and every pending Spot below it in the tree to the state the row's Spot is changing to.
- **FR-002**: The cascade MUST cover every pending descendant, whichever section it is shown in, whether it is folded out of view, and however many context rows lie between it and the clicked row.
- **FR-003**: Pending Spots outside the clicked row's subtree MUST NOT change.
- **FR-004**: Descendants already in the target state MUST stay in it.
- **FR-005**: Activating a checkbox without Ctrl or ⌘ MUST change only that row's Spot, as today.
- **FR-006**: The cascade MUST be applied as a single change: either every affected Spot takes the new state, or, on failure, none does and the dialog shows the error.
- **FR-007**: After the cascade, both sections MUST show the new states, nested as before, with each row's fold state kept.
- **FR-008**: The cascade MUST be available from the keyboard by toggling the focused checkbox while holding Ctrl or ⌘.
- **FR-009**: The dialog MUST tell users the modifier exists, without cluttering each row, for example through the checkbox's hint text.

### Key Entities

- **Pending Spot**: a Spot with unpublished changes, shown as a row with an include checkbox; staged or unstaged.
- **Descendant**: a pending Spot whose path lies strictly below the clicked row's path, at any depth.
- **Context row**: a path with no pending changes, shown only to place pending Spots in the tree; it has no checkbox and is not affected.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can stage or unstage a subtree of any size with one action, where today it takes one action per pending Spot.
- **SC-002**: For a subtree of 1,000 pending Spots, the dialog shows the new states within 2 seconds of the ctrl-click.
- **SC-003**: In every acceptance scenario, no Spot outside the clicked subtree changes state.
- **SC-004**: A plain click changes exactly one Spot in 100% of cases.

## Assumptions

- "Publishing page" is the Publish dialog, and the "include button" is a row's staging checkbox in its Staged or Unstaged tree.
- "Descendants" means pending Spots only; paths with no changes have nothing to stage.
- ⌘ stands in for Ctrl so the feature works on macOS, where Ctrl-click is taken by the system's context menu.
- Shift-click and other modifiers keep today's behavior; range selection is out of scope.
- Context rows gain no checkbox; cascading from a context row is out of scope.
- Staging many Spots in one request is already supported and is reused.
