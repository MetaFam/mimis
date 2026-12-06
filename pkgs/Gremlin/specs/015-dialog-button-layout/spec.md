# Feature Specification: Consistent Dialog Buttons & a ✘ to Close

**Feature Branch**: `015-dialog-button-layout`

**Created**: 2026-12-06

**Status**: Draft

**Input**: User description: "I'd like the buttons to be right aligned at the bottom of the dialog, the cancel button with a red background, & the other button in green. Also, I'd like a `✘` in the upper right corner that closes the dialog."

**Scope decision**: The change applies to every dialog that offers a Cancel (or Close-without-acting) button, not to one dialog alone.

## Background

Mïmis’s dialogs grew one at a time, and their buttons don’t match. Add Spot, Add Files, Import Directory, and Publish show a red Cancel and then a green action button at the bottom right. Settings colors its buttons but pushes Cancel to the far left and Save to the far right. Rename and the connection-error prompt put their buttons at the left, uncolored, with the action before Cancel. Clear Unselected sits at the right but is uncolored. Only Publish can be closed from its corner. Everywhere else the user has to find the Cancel button or know to press Esc.

This feature gives all of these dialogs one layout. The buttons sit together at the bottom right, the action is green, Cancel is red, and a ✘ in the upper-right corner closes the dialog.

### Dialogs in scope

| Dialog | Action button | Dismiss button |
| --- | --- | --- |
| Add Spot (“Path to New Spot”) | Add | Cancel |
| Add Files (“Files to Add”) | Add | Cancel |
| Import Directory, choosing step (“Directory to Spider”) | Spider | Cancel |
| Import Directory, choosing files (“Files to Import”) | Import | Cancel |
| Regex to Unselect (opened from Files to Import) | Unselect | Cancel |
| Clear Unselected (opened from Files to Import) | Clear | Cancel |
| Rename | Rename | Cancel |
| Settings | Save | Cancel |
| Publish | Publish | Close |
| Connection error, “Use ⟨public server⟩?” prompt | Ok | Cancel |

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find the buttons in the same place in every dialog (Priority: P1)

A user opens any dialog in scope. The buttons that finish it sit together at its bottom-right corner. The button that does the work is green and the one that backs out is red, so the user can tell them apart at a glance, wherever they are in the app.

**Why this priority**: This is most of the request. A familiar spot and color for “go” and “back out” makes every dialog quicker to use and harder to misclick.

**Independent Test**: Open each dialog in the table above. Check that its action and dismiss buttons are at the bottom right, the action is green, and the dismiss button is red, in both light and dark color schemes.

**Acceptance Scenarios**:

1. **Given** any dialog in scope is open, **When** the user looks at its buttons, **Then** the action and dismiss buttons sit together at the bottom, right-aligned.
2. **Given** any dialog in scope is open, **When** the user looks at its buttons, **Then** the action button has a green background and the dismiss button a red one.
3. **Given** the Rename dialog, which today shows Rename then Cancel at the left, **When** it opens, **Then** its buttons sit at the right in the same order as every other dialog in scope.
4. **Given** the Settings dialog, whose Cancel sits at the far left today, **When** it opens, **Then** Cancel and Save sit together at the bottom right.
5. **Given** the app is in its dark color scheme, **When** a dialog in scope opens, **Then** the green and red backgrounds are still distinct, and the button labels are legible on them.

---

### User Story 2 - Close a dialog from its corner (Priority: P1)

A user opens a dialog, changes their mind, and clicks the ✘ in its upper-right corner. The dialog closes and nothing is applied, just as if they had pressed Cancel.

**Why this priority**: The user asked for it outright, and it is the closing control people expect. Publish already has one, so the other dialogs feel inconsistent without it.

**Independent Test**: In each dialog in scope, change something, such as typing a name or picking a directory, then click ✘. Check that the dialog closes and that nothing changes, exactly as Cancel would leave it.

**Acceptance Scenarios**:

1. **Given** any dialog in scope is open, **When** the user looks at its upper-right corner, **Then** a ✘ is there.
2. **Given** the Rename dialog with a new name typed, **When** the user clicks ✘, **Then** the dialog closes and the entry keeps its old name.
3. **Given** the Settings dialog with values edited, **When** the user clicks ✘, **Then** the dialog closes, the edits are discarded, and reopening Settings shows the saved values, just as after Cancel.
4. **Given** the Import Directory dialog on its Files to Import step, **When** the user clicks ✘, **Then** nothing is imported and the dialog resets as Cancel resets it.
5. **Given** Regex to Unselect or Clear Unselected is open over Files to Import, **When** the user clicks its ✘, **Then** only that dialog closes, and Files to Import stays open with its selection unchanged.
6. **Given** the connection-error prompt offering the public server, **When** the user clicks ✘ or Cancel, **Then** the connection setting does not change.
7. **Given** a keyboard user is in a dialog in scope, **When** they tab to the ✘ and press Enter or Space, **Then** the dialog closes as with a click, and assistive technology announces the ✘ as a control that closes the dialog.

---

### Edge Cases

- **Focus on open**: Adding a ✘ must not move where focus lands when a dialog opens. Rename still puts focus in its name field, and the other dialogs’ first fields still take focus as they do today.
- **Disabled action**: When the action is unavailable (Add with an empty path, Spider before a directory is chosen, Rename with a problem name, Publish with nothing staged), it keeps its green identity but looks plainly disabled. Cancel and ✘ stay usable.
- **Extra tool buttons**: Files to Import also has Erase and Filter tool buttons beside Import and Cancel. Import and Cancel sit at the bottom right like everywhere else. The tool buttons stay usable at the left, apart from them.
- **Narrow windows**: When the dialog is too narrow for every button on one line, the buttons wrap but stay right-aligned. The ✘ stays in the upper-right corner and never overlaps the dialog’s heading.
- **Cancel that currently applies**: In the connection-error prompt, Cancel now switches the connection URL just as Ok does. Under this feature, Cancel and ✘ must leave the setting unchanged.
- **Cancel blocked by an empty field**: Regex to Unselect requires a pattern, and today its Cancel does nothing while the field is empty. Cancel and ✘ must close it whatever the field holds.
- **Busy dialogs**: Clicking ✘ while a dialog is working, such as Spider reading a directory or Publish waiting on the wallet, does whatever Cancel or Close does in that state.
- **Esc**: Pressing Esc keeps closing these dialogs. Where a dialog undoes edits on Cancel (Settings), Esc and ✘ must not leave it more changed than Cancel would.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Every dialog in scope MUST place its action and dismiss buttons together at the bottom of the dialog, aligned to the right edge.
- **FR-002**: Every dialog in scope MUST show its action and dismiss buttons in one consistent order, the same in every dialog.
- **FR-003**: The dismiss button (Cancel, or Close in Publish) MUST have a red background in every dialog in scope.
- **FR-004**: The action button MUST have a green background in every dialog in scope.
- **FR-005**: The red and green backgrounds MUST stay distinct from each other, and their labels legible, in both light and dark color schemes.
- **FR-006**: A disabled action button MUST look visibly disabled while keeping its green identity.
- **FR-007**: Every dialog in scope MUST show a ✘ control in its upper-right corner.
- **FR-008**: Activating ✘ MUST have exactly the effect of that dialog’s dismiss button: it closes the dialog and applies nothing.
- **FR-009**: The ✘ MUST work by mouse, touch, and keyboard, and MUST have an accessible name saying that it closes the dialog.
- **FR-010**: In a dialog opened over another (Regex to Unselect, Clear Unselected), ✘ MUST close only the dialog it belongs to.
- **FR-011**: Adding ✘ MUST NOT change which element receives focus when a dialog opens.
- **FR-012**: The connection-error prompt’s Cancel MUST leave the connection setting unchanged.
- **FR-013**: The ✘ MUST NOT overlap a dialog’s heading or content at any supported width.
- **FR-014**: In Files to Import, the Erase and Filter tool buttons MUST stay available and visually apart from the right-aligned Import and Cancel pair.
- **FR-015**: Cancel and ✘ MUST close their dialog whatever its fields hold, including an empty required field.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: All 10 dialogs in scope show right-aligned, bottom-placed action and dismiss buttons with a green action and a red dismiss, in both color schemes.
- **SC-002**: All 10 dialogs in scope can be closed in one click or keypress from a ✘ in their upper-right corner.
- **SC-003**: In every dialog in scope, closing with ✘ leaves the app exactly as Cancel would. No dialog applies a change after ✘ or Cancel.
- **SC-004**: A first-time user asked to back out of any dialog in scope finds the way out within 2 seconds, without reading the button labels.
- **SC-005**: Focus on opening is unchanged for every dialog in scope. For example, a user can open Rename and start typing at once.

## Assumptions

- **Order**: The shared order puts the dismiss button first and the action button last, at the far right. Most dialogs already show it (Add Spot, Add Files, Import Directory, Regex to Unselect, Clear Unselected, Publish). Rename and the connection-error prompt change order.
- **Colors**: The app’s existing green “add” and red “cancel” button colors, already used by Add Spot, Add Files, Import Directory, Settings, and Publish, are the green and red meant here. No new shades are introduced.
- **The ✘ itself**: It looks like Publish’s existing ✘, a bare glyph with no button chrome, so every dialog’s corner matches.
- **Out of scope**: Dialogs with no Cancel or dismiss-without-acting choice keep their current buttons. These are the drop Uploads status (Stop and Close), Moved links, the Logs viewer, the plain error notice, the import log, and the unsupported-browser notice. They could adopt the ✘ later.
- **Publish**: Publish counts as in scope even though its dismiss button reads “Close”. That button closes without publishing, as Cancel does elsewhere.
- **No behavior change beyond closing**: Apart from fixing the connection-error prompt’s Cancel (FR-012), what each dialog’s buttons do is unchanged. Only their place, color, and the new ✘ are added.
