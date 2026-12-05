# Feature Specification: File View Screens

**Feature Branch**: `master`

**Created**: 2026-11-30

**Status**: Draft

**Input**: User description: "There are five possible screens that a user can see in the file view: A.a. The listing of spots contained by that spot as icons. A.b. That listing of spots contained in a table. B. The top ranked content element for a given spot as a singular display. C. The listing of content elements for a spot as a table. D. A view of a particular content element as a singular display. E. The listing of previous versions of a content element. The program should open with A. When a user clicks a spot, if the selected spot has contains children then A for that spot should be displayed. If it only contains content, then B should be displayed. Clicking on the element shown in B should display view C. Clicking on a particular element in C should show D with that element. As with B, clicking on the content goes to the contents list: C. E should be accessible as should C via Ctrl+Left Click on the spot's item."

## Clarifications

### Session 2026-11-30

- Q: Does Ctrl+Left Click jump straight to a screen, or open the item's menu? → A: It opens the existing item menu, which gains "Contents" (screen C) and "Versions" (screen E) beside its current actions.
- Q: What does clicking a version on screen E do? → A: Screen D shows that version, marked as an older version; clicking it there goes back to E.
- Q: What does Ctrl+Left Click on the Content shown alone on B or D do? → A: It opens the item menu, offering "Versions" (E for that Content), "Contents" (C, the Spot's ranked Contents), and the usual actions.
- Q: How do open screens reflect others' changes? → A: On their next load (navigation or reload), as listings do today; the user's own changes show at once; there is no live push.

## Screens

The file view always shows exactly one of these screens for the Spot it is on:

| Screen | Name | Shows |
| ------ | ---- | ----- |
| A.a | Spots as icons | The Spots this Spot CONTAINS, as a grid of tiles |
| A.b | Spots as a table | The same Spots, one row each, with informational columns |
| B | Best Content | The Spot's top-ranked Content, displayed alone |
| C | Contents table | Every Content the Spot holds, one row each, in rank order |
| D | One Content | A particular Content chosen from C, or one version of it chosen from E, displayed alone |
| E | Versions table | The versions of one Content, newest first |

A.a and A.b are one screen, A, in two layouts; the user's choice of layout is remembered across Spots and visits.

```text
            click Spot with children
   ┌──────────────────────────────────┐
   ▼                                  │
 ┌───┐ click leaf Spot ┌───┐ click  ┌───┐ click row ┌───┐
 │ A │────────────────▶│ B │───────▶│ C │──────────▶│ D │
 └───┘                 └───┘        └───┘◀──────────└───┘
   │  Ctrl+click item ⇒ “Contents”   ▲       click
   ├─────────────────────────────────┘
   │  Ctrl+click item ⇒ “Versions”  ┌───┐ click version ┌───┐
   └───────────────────────────────▶│ E │──────────────▶│ D │
                                    └───┘◀──────────────└───┘
                                            click
```

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Browsing into Spots lands on the right screen (Priority: P1)

A user opens Mïmis and sees the root's Spots (A). They click `image`, which contains other Spots, and see `image`'s Spots (A). They click `hat`, which holds files but contains no Spots, and see the best hat displayed on its own (B), with no extra click to get past a listing.

**Why this priority**: Opening and descending the tree is the most common thing anyone does. Landing on a list of one file when the user wanted to see that file is the friction this feature removes.

**Independent Test**: Seed a root containing `image/`, `image/hat` holding two Contents, and `image/empty` holding nothing. Open the root, click through, and check which screen each click lands on.

**Acceptance Scenarios**:

1. **Given** the app is opened at the root, **When** it loads, **Then** screen A shows the root's Spots in the user's last chosen layout (icons the first time).
2. **Given** screen A of `/image/`, **When** the user clicks a Spot that CONTAINS other Spots, **Then** screen A shows that Spot's Spots.
3. **Given** screen A of `/image/`, **When** the user clicks `hat`, which holds Contents and CONTAINS no Spots, **Then** screen B displays `hat`'s top-ranked Content.
4. **Given** screen A of `/image/`, **When** the user clicks a Spot that CONTAINS Spots and also holds Contents, **Then** screen A shows its Spots.
5. **Given** screen A of `/image/`, **When** the user clicks `empty`, which holds nothing, **Then** screen A shows an empty listing that still accepts dropped files and new Spots.
6. **Given** screen A, **When** the user switches between icons and table, **Then** the same Spots are shown in the other layout, and the next Spot opened on screen A uses that layout too.

---

### User Story 2 - From the best file to its alternatives and back (Priority: P1)

On screen B the user sees the best hat. They click it and get the table of every hat the Spot holds (C). They click the third row and see that hat on its own (D). Clicking it takes them back to the table (C).

**Why this priority**: A Spot can hold several candidate files (spec 004). Without a path from the best one to the rest, the alternatives are invisible.

**Independent Test**: Seed `hat` with three Contents, open it, click through B → C → D → C, and check the screen and the displayed Content at each step.

**Acceptance Scenarios**:

1. **Given** screen B of `hat`, **When** the user clicks the displayed Content, **Then** screen C lists all of `hat`'s Contents in rank order.
2. **Given** screen C of `hat`, **When** the user clicks the third row, **Then** screen D displays the third Content.
3. **Given** screen D of `hat`, **When** the user clicks the displayed Content, **Then** screen C is shown again.
4. **Given** screen C reached from B, **When** the user goes back in the browser, **Then** screen B is shown; going back again from B returns to the screen A they came from.
5. **Given** screen D of a video Content, **When** the user uses the player's own controls, **Then** playback works and does not leave screen D; only a click outside the controls on the Content goes to C.

---

### User Story 3 - Reaching Contents and versions from any item (Priority: P2)

On screen A the user Ctrl+Left Clicks the `hat` tile. The item's menu, which already offers editing, renaming, and deleting, now also offers "Contents" and "Versions". Choosing "Contents" opens screen C for `hat`, even though `hat` might also CONTAIN Spots. Choosing "Versions" opens screen E for `hat`'s top-ranked Content.

**Why this priority**: A Spot with child Spots never lands on B, so without this its Contents are hard to reach. Versions are recorded since spec 004 but not yet visible anywhere.

**Independent Test**: Seed a Spot that both CONTAINS Spots and holds Contents, Ctrl+Left Click its tile, choose each new menu entry, and check the resulting screen. Repeat from the Content shown on B and on D.

**Acceptance Scenarios**:

1. **Given** screen A listing `hat`, **When** the user Ctrl+Left Clicks `hat`'s tile (in either layout), **Then** the item's menu offers "Contents" and "Versions" along with its existing actions.
2. **Given** that menu, **When** the user chooses "Contents", **Then** screen C lists `hat`'s Contents, whether or not `hat` CONTAINS Spots.
3. **Given** that menu, **When** the user chooses "Versions", **Then** screen E lists the versions of `hat`'s top-ranked Content.
4. **Given** screen C, **When** the user Ctrl+Left Clicks a row, **Then** its menu offers "Versions", which opens screen E for that row's Content.
5. **Given** screen B or D, **When** the user Ctrl+Left Clicks the shown Content, **Then** its menu offers "Versions", which opens screen E for that Content, and "Contents", which opens screen C for the Spot, along with the usual actions.
6. **Given** a Spot that holds no Contents, **When** the user Ctrl+Left Clicks its tile, **Then** "Contents" and "Versions" are absent or disabled.
7. **Given** a touch device, **When** the user long-presses a tile, row, or shown Content, **Then** the same menu opens, as Ctrl+Left Click does today.

---

### User Story 4 - Seeing a file's versions (Priority: P2)

On screen E the user sees one row per version of a Content, newest first: when it was saved, who wrote it, its size, and whether it is published. They click an older version and see it on its own (D), marked as an older version; clicking it there returns them to the versions (E).

**Why this priority**: Principle I keeps every published version; showing them lets people follow a file's history, which spec 004 left to a later feature.

**Independent Test**: Seed a Content with a chain of three versions, the newest unpublished, open screen E, and check the rows and their order; click the oldest and check that D shows its data, marked as older, and that clicking it returns to E.

**Acceptance Scenarios**:

1. **Given** a Content with three versions, **When** screen E opens for it, **Then** it shows three rows, newest first, the newest marked current.
2. **Given** a Content whose current version is unpublished, **When** screen E opens, **Then** that row is marked unpublished and the others published.
3. **Given** a Content with one version, **When** screen E opens, **Then** it shows that one row.
4. **Given** screen E, **When** the user clicks an older version's row, **Then** screen D displays that version's data, marked as an older version of the Content.
5. **Given** screen D showing an older version, **When** the user clicks the displayed data, **Then** screen E for that Content is shown again.
6. **Given** screen E, **When** the user clicks the current version's row, **Then** screen D displays the Content with no older-version mark.

---

### User Story 5 - Every screen has an address (Priority: P3)

The user copies the address while on screen D, E, or C and sends it to someone, or reloads the page; the same screen opens on the same Spot and Content.

**Why this priority**: Mïmis is a public collaboration space; pointing someone at a particular candidate or version is part of critiquing it.

**Independent Test**: For each screen, reload the page and open its address in a fresh window, and check the same screen and selection appear.

**Acceptance Scenarios**:

1. **Given** any of screens A–E, **When** the page is reloaded, **Then** the same screen is shown for the same Spot and, for D and E, the same Content.
2. **Given** an address for screen D naming a Content the Spot no longer holds, or a version the Content doesn't have, **When** it is opened, **Then** screen C for that Spot is shown with a notice that the Content is gone.
3. **Given** the user moves between screens, **When** they use the browser's back and forward buttons, **Then** they step through the screens in the order visited.

---

### Edge Cases

- A Spot whose top-ranked Content is of a type that can't be shown inline (e.g. a PDF or an unknown type): B and D show the Content's icon, name, type, and size, and a link to open its data; clicking the icon goes to C, as clicking a displayed Content does.
- A Spot with exactly one Content: B shows it; clicking goes to C with one row, so its versions and actions are still reachable.
- A Spot that CONTAINS Spots but holds no Contents, or holds nothing: always screen A.
- The Content shown on B, D, or E is removed, reranked, or given a new version by someone else while open: the screen keeps what it loaded until the user navigates or reloads, then shows what the Spot now holds; if D's or E's Content is gone by then, C is shown with a notice, as FR-016 states. The user's own changes show at once.
- A Content's version chain is long: E shows every version without the page becoming unusable (it scrolls).
- Ctrl+Left Click on macOS, where it also means a secondary click: it opens the same item menu, and does not navigate.
- A plain click with a modifier other than Ctrl (e.g. middle-click, Shift, or ⌘ on macOS) keeps the browser's own behavior of opening the address in a new tab or window.
- The breadcrumb for the current Spot still offers the switch between a Spot's Spots and its Contents, as it does today, landing on A or C respectively.
- In the second pane, when dual panes are on, the same screens and rules apply independently of the first pane.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The file view MUST show exactly one of screens A (in layout A.a or A.b), B, C, D, or E at a time.
- **FR-002**: On opening the app with no screen named in the address, the file view MUST show screen A for the root.
- **FR-003**: Opening a Spot from screen A, the search results, or a breadcrumb MUST show screen A if the Spot CONTAINS any Spot, screen B if it CONTAINS none and holds at least one Content, and screen A otherwise.
- **FR-004**: Screen A MUST offer a switch between the icon layout (A.a) and the table layout (A.b), and the chosen layout MUST persist across Spots and visits.
- **FR-005**: Screen B MUST display the Spot's top-ranked Content alone, using the Content's newest version.
- **FR-006**: Clicking the Content displayed on screen B, or on screen D when it shows no particular version, MUST show screen C for the same Spot.
- **FR-007**: Screen C MUST list every Content the Spot holds, one row each, in rank order, with at least its type, size, number of versions, and a preview or icon.
- **FR-008**: Clicking a row on screen C MUST show screen D displaying that row's Content.
- **FR-009**: Screen C MUST keep the existing ability to reorder Contents by dragging rows (spec 004).
- **FR-010**: Ctrl+Left Click (and long-press on touch devices) on a Spot's item on screen A MUST open the item's menu, which MUST offer "Contents" (going to screen C for that Spot) and "Versions" (going to screen E for that Spot's top-ranked Content) whenever the Spot holds at least one Content.
- **FR-011**: Ctrl+Left Click (and long-press) on a row of screen C MUST open a menu offering "Versions", going to screen E for that row's Content.
- **FR-012**: Ctrl+Left Click (and long-press) on the Content shown on screen B or D MUST open the item menu offering "Versions", going to screen E for that Content, and "Contents", going to screen C for the Spot, beside the menu's existing actions.
- **FR-013**: Screen E MUST list every version of one Content, newest first, showing for each when it was saved, its author(s) (the owners of the tree holding the Content), its size, and whether it is published, and marking the current one.
- **FR-014**: Clicking a version on screen E MUST show screen D displaying that version's data, marked as an older version unless it is the current one; clicking the displayed data there MUST return to screen E for the same Content.
- **FR-015**: Each screen, with its Spot, for D and E its Content, and for D an older version when one is shown, MUST have a distinct address, so reloading, sharing, and the browser's back and forward buttons reproduce it.
- **FR-016**: An address naming a Content the Spot no longer holds, or a version the Content doesn't have, MUST show screen C for that Spot with a notice saying the named Content or version is gone.
- **FR-017**: Content that can't be displayed inline MUST be shown on screens B and D as its icon, name, type, size, and a link to its data, and MUST behave as a displayed Content for FR-006.
- **FR-018**: Dropping files on screens B, C, D, or E MUST add them to the Spot as alternative Contents, and dropping on screen A MUST nest them, as the drop rules of spec 004 already state for a Spot's Contents page and its listing. *(Amended by spec 009 FR-007 & FR-011: on screen A, only drops on the background nest. Drops on an entry are placed by name.)*
- **FR-019**: Clicking a Spot or Content with a modifier other than Ctrl, or with the middle button, MUST keep the browser's default of opening the screen's address in a new tab or window.

### Key Entities *(include if feature involves data)*

- **Spot**: A named place in the tree. It CONTAINS other Spots and holds a ranked list of Contents. Which of these it has decides whether opening it lands on A or B.
- **Content**: One candidate file at a Spot (spec 004). It has a type, a rank among the Spot's Contents, and a chain of versions.
- **Version**: One saved state of a Content's data. It links to the version it replaced, has a size, an author, a time, and is either published or not; the newest is current.
- **Screen**: Which of A–E is shown, for which Spot, for D and E, which Content, and for D, which version. It is part of the address.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Opening a Spot that holds files but no child Spots shows its best file in one click from the parent listing, down from two clicks or more.
- **SC-002**: Any Content of any Spot is displayed within three user actions of that Spot's parent listing; any version of it within five.
- **SC-003**: Every screen transition named in this spec (A→A, A→B, B→C, C→D, D→C, A→C, A→E, C→E, E→D, D→E) is covered by an automated test that checks the resulting screen.
- **SC-004**: Reloading the page on any of screens A–E returns the same screen and selection in 100% of tested cases.
- **SC-005**: A user unfamiliar with the app, asked to find the third alternative of a file and then its oldest version, succeeds without help.

## Assumptions

- Ranking, alternatives, and version chains are those built by spec 004; this feature only shows them and adds navigation, and changes neither ranking rules nor storage.
- "Top-ranked Content" is the head of the Spot's ranked list as the viewer's own layers resolve it, as in today's listing.
- "Versions" opened from a Spot's item means the versions of its top-ranked Content; the versions of any other Content are reached through that Content's row on screen C.
- Restoring an older version, comparing versions, and editing a version are out of scope; screen E lists versions and D displays one.
- The existing item-menu actions (edit in VS Code, rename, delete, resolve move) stay as they are; "Contents" and "Versions" are added to the same menu.
- Ctrl+Left Click is the trigger on every platform, as the item menu uses today; on touch devices long-press stands in for it.
- The existing breadcrumb switch between a Spot's Spots and its Contents is kept and lands on screens A and C.
- Screens show others' changes only when next loaded; live updates pushed to open screens are out of scope.
- Screen E shows whatever versions the listing can already see; who can see an unpublished version is unchanged by this feature.
