# Feature Specification: In-Place Stage Toggle

**Feature Branch**: `master`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "there are a signifant number of items in the checklist for what to publish, the time it takes to transition an item between the top and bottom when it is clicked is significant. The behavior that I would like is that when an item is clicked it stays in place and is replaced by a small swirling icon until whatever process is going on during the toggle is complete. Then it should go to the next state. Also, when a user control-clicks on an item it should turn all the descendants of that item to the same toggle state the parent took. Finally, there should be: "Cancel", "Select All", "Unselect All", & "Publish" buttons at both the top and bottom of the list."

## Clarifications

### Session 2026-12-20

- Q: Once a toggle finishes, does the row stay where it is with its box ticked or unticked, in one merged list, or move between the Staged & Unstaged sections as today? → A: One merged list: the Staged & Unstaged sections are replaced by a single tree of every pending Spot, and a toggled row stays where it is, its box ticked or unticked.
- Q: Does "Cancel" undo the staging changes made since the dialog opened, or only close the dialog? → A: It undoes them, putting every Spot the user changed back as it was when the dialog opened, then closes the dialog.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - One list, where a clicked row stays put & shows it is working (Priority: P1)

A signed-in user opens Publish with several hundred pending Spots. Today the dialog splits them between a Staged section at the top and an Unstaged section at the bottom; clicking a row's checkbox leaves the dialog looking unchanged for a noticeable while, then the row jumps to the other section, so the user loses their place and can't tell whether the click registered. Instead, the dialog shows every pending Spot in one nested list, each row's checkbox ticked if it is staged. Clicking a checkbox leaves the row exactly where it is: a small spinning icon takes the checkbox's place while the change is saved, and then the checkbox comes back, ticked or unticked.

**Why this priority**: It is the main complaint. With a long list, the delay without feedback and the jump between sections make choosing what to publish slow and disorienting.

**Independent Test**: With 500 pending Spots, some staged, open Publish and check that they show as one nested list with staged rows ticked; click the checkbox of an unticked row in the middle and check that no row moves, that a spinner replaces its checkbox until the change is saved, and that the row then shows ticked in the same place; then untick it and check the same in reverse.

**Acceptance Scenarios**:

1. **Given** pending Spots `/docs/` (staged), `/docs/guide/` (unstaged), and `/art/` (unstaged), **When** the user opens Publish, **Then** one list shows `art/` and `docs/` with `guide/` nested inside `docs/`, with `docs/` ticked and the others unticked, and no Staged or Unstaged headings.
2. **Given** an unticked row in a long list, **When** the user clicks its checkbox, **Then** the row keeps its position on screen and a spinner replaces its checkbox at once.
3. **Given** a row showing its spinner, **When** the change is saved, **Then** the spinner is replaced by the checkbox showing the new state, and the row is still in the same place.
4. **Given** a row showing its spinner, **When** the user clicks the spinner or the row's name, **Then** nothing more happens to that row until its change is saved.
5. **Given** a row showing its spinner, **When** the user clicks another row's checkbox, **Then** that row shows its own spinner too, and each row settles when its own change is saved.
6. **Given** a row showing its spinner, **When** the change can't be saved, for example because the session expired, **Then** the checkbox comes back in the state it had before the click, and the dialog says why.
7. **Given** a row whose label is long or written in any script, **When** its spinner shows, **Then** its name and summary stay visible beside the spinner so the user can see which row is working.

---

### User Story 2 - Ctrl-click sets a whole subtree, shown in place (Priority: P1)

The user holds Ctrl (or ⌘) and clicks the checkbox by `docs/`. `docs/` and every pending Spot below it take the state `docs/` is changing to, as spec 016 already provides, and every row being changed shows a spinner in place until the change is saved.

**Why this priority**: It is the second request. Ctrl-click cascading exists today (016); it must keep working in the single list of Story 1, with every affected row showing it is working.

**Independent Test**: With `/docs/`, `/docs/guide/`, `/docs/guide/intro/` & `/docs/api/` unticked and an unticked `/art/`, Ctrl-click `docs/`'s checkbox and check that the four `docs` rows show spinners in place, then all show ticked, while `/art/` never shows a spinner and stays unticked.

**Acceptance Scenarios**:

1. **Given** `/docs/` & three pending Spots below it are unstaged, **When** the user Ctrl-clicks `docs/`'s checkbox, **Then** all four rows show spinners in place, then all four show ticked.
2. **Given** the tree above and an unstaged `/art/`, **When** the user Ctrl-clicks `docs/`'s checkbox, **Then** `/art/` shows no spinner and stays unticked.
3. **Given** `/docs/` is unstaged and `/docs/guide/` is already staged, **When** the user Ctrl-clicks `docs/`'s checkbox, **Then** `/docs/guide/` stays ticked, and only the rows that change show spinners.
4. **Given** `/docs/` & its descendants are staged, **When** the user Ctrl-clicks `docs/`'s checkbox, **Then** all of them become unticked.
5. **Given** `docs/` is folded, **When** the user Ctrl-clicks its checkbox, **Then** its hidden descendants change too, and `docs/` stays folded.
6. **Given** a plain click with no modifier, **When** the user clicks `docs/`'s checkbox, **Then** only `docs/` changes, as today.
7. **Given** a Ctrl-click whose change can't be saved, **When** it fails, **Then** none of the subtree's rows change state, and the dialog says why.

---

### User Story 3 - The same actions at both ends of the list (Priority: P2)

The user scrolls to the bottom of a long list, decides everything should go, and finds "Select All" right there, then scrolls back to the top and finds "Publish" there too. Both the top and the bottom of the list carry the same four buttons: "Cancel", "Select All", "Unselect All", and "Publish". "Cancel" puts back whatever the user changed since opening the dialog and closes it.

**Why this priority**: With a list longer than the screen, the actions the user needs most shouldn't be a scroll away. It builds on Story 1, since Select All, Unselect All, and Cancel change many rows in place.

**Independent Test**: With 500 pending Spots, check that both ends of the list show the four buttons in the same order, that each pair does the same thing, and that each can be used without scrolling from the end of the list it sits at; tick and untick some rows, press "Cancel", reopen the dialog, and check that every row shows the state it had before.

**Acceptance Scenarios**:

1. **Given** the dialog is open with pending Spots, **When** the user looks at the top and the bottom of the list, **Then** each shows "Cancel", "Select All", "Unselect All", and "Publish", in that order.
2. **Given** some rows unticked, **When** the user presses either "Select All", **Then** every pending Spot becomes staged, including those folded out of view, each changing row showing a spinner in place until saved.
3. **Given** some rows ticked, **When** the user presses either "Unselect All", **Then** every pending Spot becomes unstaged, in the same way.
4. **Given** every pending Spot is staged, **When** the user looks at the buttons, **Then** both "Select All" buttons are disabled; and with none staged, both "Unselect All" & both "Publish" buttons are disabled.
5. **Given** staged Spots and a comment typed, **When** the user presses the top "Publish", **Then** it publishes with the comment exactly as the bottom one would.
6. **Given** any row is still showing a spinner, **When** the user looks at the buttons, **Then** "Select All", "Unselect All", and "Publish" are disabled at both ends until every change is saved.
7. **Given** the dialog opened with `/docs/` staged and `/art/` unstaged, and the user then unticked `docs/` and ticked `art/`, **When** they press either "Cancel", **Then** `/docs/` is staged and `/art/` unstaged again, and the dialog closes.
8. **Given** the user changed nothing since opening the dialog, **When** they press "Cancel", **Then** the dialog closes and nothing is saved.
9. **Given** the undo can't be saved, **When** the user presses "Cancel", **Then** the dialog stays open, every row shows its current state, and the dialog says why.
10. **Given** the user published, then changed more rows, **When** they press "Cancel", **Then** only the changes since the publish are put back, and what was published stays published.

---

### Edge Cases

- The user clicks the same row twice quickly: the second click lands on the spinner and does nothing, so the row ends in the state the first click asked for.
- The user clicks many rows in quick succession: each shows its own spinner and settles on its own; none waits for another's change before showing its spinner.
- A Ctrl-click covers a row that is already showing a spinner from an earlier click: that row isn't changed twice, and ends in the state the Ctrl-click asked for.
- The user presses "Cancel" while rows still show spinners: the undo waits for those changes to be saved, then puts every changed Spot back as it was when the dialog opened.
- A Spot the user ticked, then unticked, is back where it started: "Cancel" leaves it alone.
- Another tab staged or unstaged a Spot while this dialog was open: "Cancel" puts back only the Spots this dialog changed.
- The dialog is closed with ✘ or Escape: it closes without undoing anything, as "Close" does today, so staging can still be kept for a later publish.
- The list is refreshed while rows show spinners: rows keep their positions and their spinners until their own changes are saved.
- A context row, a path with no changes of its own, has no checkbox and never shows a spinner.
- A row holds more than 50 pending Spots below it when the dialog opens, staged or not: it starts folded, as in 006, now counting both together.
- With nothing pending, both button bars still show, with "Select All", "Unselect All", and "Publish" disabled.
- A keyboard user toggles a focused checkbox with Space: it shows a spinner in place like a click, and focus stays on that row, returning to its checkbox once the spinner goes.
- A screen-reader user is told a row is being saved and, once it is, its new state.

## Requirements *(mandatory)*

### Functional Requirements

#### One list

- **FR-001**: The dialog MUST show every pending Spot, staged or not, in a single list nested by path, as 006 nests each section today, in place of the separate Staged and Unstaged sections.
- **FR-002**: Each pending Spot's checkbox MUST be ticked when it is staged and unticked when it isn't.
- **FR-003**: A path with no pending Spot of its own MUST show as a context row only where it has pending Spots below it, without a checkbox or summary, as in 006.
- **FR-004**: Folding MUST work as in 006, with one fold state per path in place of one per section, and a row hiding more than 50 pending Spots MUST start folded.

#### Toggling in place

- **FR-005**: When the user activates a pending Spot's checkbox, no row MUST move, before or after the change is saved.
- **FR-006**: While a row's change is being saved, a small spinning indicator MUST take the place of its checkbox, at once, with the row's name and summary still shown.
- **FR-007**: A row showing the indicator MUST ignore further activation until its change is saved or has failed.
- **FR-008**: Other rows MUST stay usable while any row shows the indicator; each row's indicator MUST clear when that row's own change is saved or fails.
- **FR-009**: Once a row's change is saved, its checkbox MUST show the new state, in the same place.
- **FR-010**: If a change can't be saved, every row it covered MUST return to the state it had before, and the dialog MUST say why.
- **FR-011**: The indicator MUST be announced to assistive technology as the row being saved, and its replacement as the row's new state; keyboard focus MUST stay on the row throughout.

#### Cascading (from 016, kept)

- **FR-012**: Activating a checkbox while holding Ctrl or ⌘, by click or with Space, MUST set that row's Spot and every pending Spot below it to the state the row is changing to, as spec 016 defines.
- **FR-013**: Every row a cascade changes MUST show the indicator in place until the change is saved; rows already in the target state, and rows outside the subtree, MUST NOT.
- **FR-014**: A cascade MUST be saved as one change: either every affected Spot takes the new state, or none does.

#### Buttons at both ends

- **FR-015**: The list MUST be headed and followed by identical button bars, each with "Cancel", "Select All", "Unselect All", and "Publish", in that order.
- **FR-015a**: On a screen too narrow for all four on one row, each bar MUST split into two rows: "Cancel" and "Publish" on one, the Select buttons on the other. The top bar puts Cancel & Publish on its upper row, the bottom bar on its lower row, so they sit at the list’s outer ends.
- **FR-016**: "Select All" MUST stage every pending Spot, folded or not, and "Unselect All" MUST unstage every pending Spot, each as one change, with each changing row showing the indicator in place.
- **FR-017**: "Select All" MUST be disabled when every pending Spot is staged; "Unselect All" and "Publish" MUST be disabled when none is.
- **FR-018**: "Select All", "Unselect All", and "Publish" MUST be disabled while any row shows the indicator, and while a publish or an undo is in progress.
- **FR-019**: Both "Publish" buttons MUST publish the staged Spots with the comment, exactly as "Publish" does today.
- **FR-020**: Both "Cancel" buttons MUST put every Spot whose staging this dialog changed back to the state it had when the dialog opened, or since its last publish, saved as one change, and then close the dialog. Spots back in their starting state, and Spots changed elsewhere, MUST be left alone.
- **FR-021**: If the undo can't be saved, the dialog MUST stay open, show every row's current state, and say why.
- **FR-022**: The dialog's ✘ button and Escape MUST close it without undoing anything.
- **FR-023**: The "Stage Everything" / "Unstage Everything" checkbox and the "Close" button MUST be removed, as "Select All", "Unselect All", and "Cancel" replace them.

#### Unchanged

- **FR-024**: The comment, the list of Spots included to stay connected, and every message the dialog shows MUST behave as they do today.

### Key Entities

- **Pending Spot**: a Spot with unpublished changes, shown as a row with a checkbox; staged or unstaged. Unchanged from 003.
- **Row state**: staged, unstaged, or being saved; a row being saved shows the indicator in place of its checkbox and remembers the state it had before, to return to if the change fails.
- **Starting state**: each pending Spot's staging as it was when the dialog opened, or after its last publish; what "Cancel" puts back.
- **Button bar**: the four actions, "Cancel", "Select All", "Unselect All", and "Publish", shown identically above and below the list.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After any click on a row's checkbox, the row shows the indicator within 0.1 seconds, and no row changes position on screen, before or after the change is saved.
- **SC-002**: With 1,000 pending Spots, a single row's change is saved and shown within 1 second of the click.
- **SC-003**: A user can click 10 rows in a row without waiting between clicks, and all 10 end in the states asked for.
- **SC-004**: With a list longer than the screen, every one of the four actions is reachable without scrolling from either end of the list.
- **SC-005**: After any sequence of changes followed by "Cancel", 100% of pending Spots are staged exactly as they were when the dialog opened, or since its last publish.
- **SC-006**: In 100% of failed changes, every affected row returns to its earlier state and the dialog shows a message.
- **SC-007**: A plain click changes exactly one Spot, and a Ctrl-click changes exactly the clicked Spot and its pending descendants, in 100% of cases.

## Assumptions

- "The checklist for what to publish" is the Publish dialog's list of pending Spots, from 003, nested and foldable since 006. Merging its two sections replaces 006's per-section nesting & folding with one tree, which this spec supersedes.
- "Replaced by a small swirling icon" means the row's checkbox is replaced; the row's name and summary stay, so the user can see which row is working.
- "Select" in the button labels means stage; the dialog's wording elsewhere stays as it is.
- Ctrl-click cascading already exists (016); this feature keeps it and adds the in-place indicator to every row it changes. ⌘ stands in for Ctrl on macOS, as in 016.
- The comment field stays at the bottom, above the bottom bar; the top "Publish" uses it as well.
- Staging stays saved as soon as each change is made, as today; "Cancel" is the one way to put this dialog's changes back, while ✘ and Escape keep them, so the user can stage now and publish later.
- The starting state is kept only while the dialog is open; once it closes, by any means, there is nothing left to undo.
