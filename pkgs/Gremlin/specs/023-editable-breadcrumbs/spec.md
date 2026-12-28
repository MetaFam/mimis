# Feature Specification: Editable Breadcrumbs

**Feature Branch**: `023-editable-breadcrumbs`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "when someone clicks in the breadcrumbs bar in a section not covered with crumbs, the bar's entire contents should change to a typing input containing initially the path described by the breadcrumbs it replaced. As the user types, an autocomplete list should appear below the cursor which allows selection with the arrow keys and tab completion. This functionality is modeled after the same thing in the Dolphin file browser. When the autocomplete boxes would flow off the edge of the screen, they should cause all the text to be moved right & ellipsed to hide the missing text."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Type where to go (Priority: P1)

A user knows the path they want, or has one to paste. Today they can only click through folders one at a time, or edit the browser's address, where names are percent-encoded. With this feature, they click an empty part of the breadcrumbs bar and the crumbs give way to a text input that fills the bar and holds the current path. They edit it, press Enter, and the pane goes there. Escape brings the crumbs back with nothing changed.

**Why this priority**: This is the feature's core, and is useful with no suggestions at all: a path can be typed, pasted, or copied out.

**Independent Test**: At `/docs/notes/`, click the empty part of the bar, check that the input holds `/docs/notes/`, change it to `/docs/`, press Enter, and check that the pane shows `/docs/` with its crumbs back.

**Acceptance Scenarios**:

1. **Given** the crumbs for the folder `/docs/notes/`, **When** the user clicks a part of the bar that no crumb covers, **Then** the bar's whole contents are replaced by an input holding `/docs/notes/`, focused, with the cursor at its end.
2. **Given** the input, **When** the user edits the path and presses Enter, **Then** the pane goes to that path and the crumbs return, showing it.
3. **Given** an edited path and no suggestions showing, **When** the user presses Escape, **Then** the crumbs return as they were and the pane hasn't moved.
4. **Given** the crumbs, **When** the user clicks a crumb or any control in one, **Then** it does what it does today and no input appears.
5. **Given** the input holding a path to nothing, **When** the user presses Enter, **Then** the pane goes there and shows what it shows today for an address that leads nowhere.

---

### User Story 2 - Complete names from the keyboard (Priority: P1)

A user doesn't remember a name exactly, or doesn't want to type all of it. As they type, a list below the cursor shows the entries of the folder typed so far whose names begin with what follows the last `/`. The arrow keys move through the list, and Tab puts a name into the path. Completing a folder adds its `/`, so its own entries are listed next and the user can keep going down the tree without leaving the keyboard.

**Why this priority**: Suggestions are what make typing a path faster than clicking, and the description asks for them explicitly. They depend on Story 1's input.

**Independent Test**: With `/docs/notes/` and `/docs/novels/` present, type `/docs/no`, check that both are listed below the cursor, press Down until `novels` is highlighted, press Tab, and check that the input holds `/docs/novels/` and lists that folder's entries.

**Acceptance Scenarios**:

1. **Given** `/docs/` holds `notes`, `novels` and `readme`, **When** the user types `/docs/no`, **Then** a list with `notes` and `novels`, and not `readme`, appears just below the cursor.
2. **Given** a list of suggestions, **When** the user presses Down or Up, **Then** the highlight moves to the next or previous one, wrapping at either end, and the typed text and cursor stay as they are.
3. **Given** a highlighted suggestion, **When** the user presses Tab, **Then** its name replaces what follows the last `/` before the cursor, and focus stays in the input.
4. **Given** suggestions with none highlighted, **When** the user presses Tab, **Then** the first is completed.
5. **Given** a completed name that can be browsed into, **When** it is put in the path, **Then** a `/` follows it and its own entries are suggested; a completed file gets no `/`.
6. **Given** a highlighted suggestion, **When** the user presses Enter, **Then** the pane goes to the path with that suggestion completed.
7. **Given** suggestions showing, **When** the user presses Escape, **Then** only the list closes, and a second Escape brings back the crumbs.
8. **Given** suggestions showing, **When** the user clicks one, **Then** it is completed as Tab would complete it, and the input keeps focus.

---

### User Story 3 - See the suggestions of a long path (Priority: P2)

A user types a path long enough that the cursor nears the right edge of the screen, where a list placed below it would be cut off. Instead, the path's text slides along the bar just far enough for the list to fit under the cursor. The start of the path, now out of view, is marked by an ellipsis.

**Why this priority**: Deep paths and narrow screens are common, but the first two stories work without this whenever the path is short.

**Independent Test**: In a narrow window, type a path that nearly fills the bar, and check that the suggestions are wholly on screen, directly below the cursor, and that the visible text begins with an ellipsis.

**Acceptance Scenarios**:

1. **Given** a cursor so near the right edge that the list would pass it, **When** suggestions appear, **Then** the text shifts just enough for the whole list to be on screen below the cursor, and an ellipsis stands where the start of the path is hidden.
2. **Given** shifted text, **When** the list closes, narrows, or the text shortens so that less of a shift is needed, **Then** the hidden text comes back as far as it fits, and the ellipsis goes once nothing is hidden.
3. **Given** shifted text, **When** the user presses Enter or copies the whole path, **Then** the full path is used, with no ellipsis in it.
4. **Given** shifted text, **When** the user moves the cursor into the hidden part, **Then** that part comes back into view.

### Edge Cases

- **At the root**: the input holds `/`, and typing after it suggests the root's entries.
- **An empty input, or one of only `/`s**: Enter goes to the root. A missing leading `/` and repeated `/`s make no difference: every path is read from the root of the tree being shown.
- **Names with spaces, accents, emoji, `?`, `#`, `%` or `&`**: they are shown, typed and completed as they are, never percent-encoded.
- **Names the crumbs shorten** (addresses, and a users list's entries): the input holds the whole name. A suggestion shows the shortened form the file browser shows, and completes the whole one.
- **The last crumb is a file, or shows a Spot's own Contents**: the input's path has no trailing `/`, as its crumb has none.
- **Someone else's published tree**: the input holds the path within that tree, suggestions come from what's published there, and Enter stays in the same tree.
- **The cursor is moved into the middle of the path**: suggestions are for the name the cursor is in, and completing one replaces all of that name and leaves what follows it.
- **Nothing matches, or the folder typed so far doesn't exist or can't be read**: no list is shown, no error is raised, and typing goes on.
- **Suggestions arrive late**: those for text that has since changed are never shown.
- **More matches than fit on screen**: the list scrolls, and the highlighted suggestion is always in view.
- **Names too long for a narrow bar**: the list never takes so much of the bar's width that the name being typed has no room beside it. Suggestions longer than that are ellipsed.
- **Tab with no suggestions showing**: focus moves on, as it does from any input.
- **Focus leaves the input for something else on the page**: the crumbs return, and the pane doesn't move. Switching to another window or tab and back leaves the input as it was.
- **The pane goes elsewhere while the input is open** (Back, or a folder being renamed): the crumbs return, showing the new place.
- **Two panes**: each bar is edited on its own, and moves only its own pane.
- **A right-click, or a drag dropped on the empty part of the bar**: no input appears.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Clicking a part of the breadcrumbs bar not covered by a crumb or its controls MUST replace all of the bar's contents with one text input spanning the bar, focused, with the cursor at the end of its text.
- **FR-002**: The input MUST start with the path the replaced crumbs described: a leading `/`, each whole name as it is, joined by `/`, and a trailing `/` exactly where the last crumb shows one.
- **FR-003**: Crumbs and their controls MUST keep their present click, drag and drop behavior.
- **FR-004**: Enter MUST take the pane to the typed path, within the tree being shown, and bring back the crumbs. If the text is as it was when the input opened, the pane MUST stay as it is, including whether it shows a Spot's Contents.
- **FR-005**: Escape MUST close the suggestions if they are showing, and otherwise MUST bring back the crumbs without moving the pane. Focus moving elsewhere on the page MUST also bring back the crumbs without moving the pane.
- **FR-006**: As the user types, the system MUST suggest the entries of the folder named before the cursor's last `/` whose names begin with the text between that `/` and the cursor, ignoring case, in the order the file browser lists them. Text ending in `/` MUST suggest all of that folder's entries, including when the input opens with it.
- **FR-007**: The suggestions MUST appear directly below the text cursor, and MUST follow it as it moves.
- **FR-008**: Down and Up MUST move a visible highlight through the suggestions, wrapping at the ends and keeping it in view, without changing the text. With none showing, Down MUST show those for the text as it stands.
- **FR-009**: While suggestions show, Tab MUST complete the highlighted one, or the first if none is, and keep focus in the input. Clicking a suggestion MUST do the same for it.
- **FR-010**: Completing MUST replace the whole name the cursor is in with the suggestion's whole name, in its own letter case, followed by one `/` if it can be browsed into, and place the cursor after what was completed.
- **FR-011**: Enter with a suggestion highlighted MUST complete it and go to the resulting path.
- **FR-012**: When the suggestions, placed below the cursor, would pass the right edge of the screen, the system MUST shift the visible text toward the start of the bar by just enough for them to fit, so that the text just before the cursor stays visible and the path's start is hidden. Any text after the cursor MAY be hidden while the suggestions show.
- **FR-013**: Whenever the start of the path is hidden, an ellipsis MUST stand at the start of the visible text. It MUST NOT become part of the path when it is submitted, edited or copied.
- **FR-014**: The system MUST show only suggestions for the text as it now stands, and failing to find any MUST show no list and no error.
- **FR-015**: Suggestions MUST come from the tree the crumbs show, whether the user's own or a published one, and showing them MUST NOT change anything in it.
- **FR-016**: The input, its suggestions, and the highlighted one MUST be announced to assistive technology as a text field with a list of completions.

### Key Entities

- **Typed path**: the text in the input, read as names from the root of the tree being shown. It affects nothing until it is submitted.
- **Suggestion**: an entry of the folder typed so far: its whole name, the form it is shown in, and whether it can be browsed into.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can go from any folder to another whose path they know with one click, typing, and Enter, without opening any folder in between.
- **SC-002**: A user can reach a folder five levels down using only the keyboard once the input is open, typing no more than the start of each name.
- **SC-003**: For a folder of up to 1,000 entries, suggestions appear within half a second of the user pausing on it, and narrow with each further letter with no visible delay.
- **SC-004**: At every window width from 320 pixels up, and for paths of any length, the suggestions are wholly on screen and start below the cursor.
- **SC-005**: For every path the crumbs can show, opening the input and pressing Enter without typing leaves the pane exactly where it was.
- **SC-006**: Everything that can be done today by clicking, dragging or dropping on a crumb still works the same way.

## Assumptions

- **"Moved right" means the view of the text moves right.** The list can only be brought back on screen by moving the cursor left, so the letters slide left and the start of the path is what's hidden behind the ellipsis. Moving the letters themselves to the right would push the list further off.
- **Suggestions appear on opening only at a folder.** If the input starts with text ending in `/`, that folder's entries are suggested right away, with none highlighted. Otherwise it shows the path alone, and the list appears with the first change to the text or press of Down.
- **Names match from their beginning, ignoring case.** Finding a name by its middle is what the existing search is for.
- **Files are suggested as well as folders**, since the site can show a file at its own path.
- **Dolphin is a model for the behavior, not the look.** Its confirm button, history drop-down, and stored choice to always show the input aren't included.
- **Opening the input by keyboard shortcut is out of scope.** The description asks for a click, and Dolphin's Ctrl+L belongs to the browser.
- **The input takes paths, not links.** Mïmis links and site addresses are still pasted into the search box.
- **Going to a path never creates it.** What a path to nothing shows is unchanged.
- **The bar keeps some part no crumb covers** wherever crumbs leave room for it. Changing how crumbs that overflow the bar are laid out isn't included.
