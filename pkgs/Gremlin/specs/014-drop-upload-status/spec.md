# Feature Specification: Show the Status of Dropped Uploads

**Feature Branch**: `014-drop-upload-status`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "When files are being uploaded from a drag from the file system, there's no status modal, only some messages in the console."

## Background

A user can add files to Mïmis in three ways: the “Import Files” dialog, the “Import Directory” dialog, and dragging files or folders from the computer’s file system onto the file browser. The Import Directory dialog shows a running log of its work and ends with “Import complete.” A drag shows nothing. The files are uploaded one at a time while the page looks idle, and progress goes only to the browser’s developer console. A large folder can take minutes with no sign that anything is happening. Then entries simply appear in the listing.

Failures are also hidden. If one file fails, the rest of the drop stops and the reason appears, at best, in the error dialog with no word of what was already added. If the server rejects a single file, nothing reports it at all.

This feature shows a status window while a drop uploads. It says what is being added, how far along the drop is, and how each file turned out.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See that a drop is uploading and when it is done (Priority: P1)

A user drags several files, or a folder, from the file system onto the listing, onto an entry, or onto a breadcrumb. As soon as they drop it, a status window opens. It names the destination, shows how many files have been added out of how many found, names the file now uploading, and lists each file as it finishes. When the last file is added, the window says the drop is complete and gives a summary such as “12 files added to /photos/2026.”

**Why this priority**: This is the reported problem. Without it the user can’t tell a slow upload from a broken one, and may drop the files again or leave the page mid-upload.

**Independent Test**: Drop a folder of 20 small files onto the listing. Check that the window opens within a moment, the count rises to 20 of 20, each file is listed, and the window ends with a completion summary naming the destination.

**Acceptance Scenarios**:

1. **Given** a listing that takes drops, **When** the user drops 3 files on its background, **Then** a status window opens before the first file finishes uploading, naming the destination folder.
2. **Given** an upload in progress, **When** each file finishes, **Then** it is listed in the window, and the count of files added rises by one.
3. **Given** an upload in progress, **When** a file starts uploading, **Then** the window names it as the current file.
4. **Given** the last file has been added, **When** the drop finishes, **Then** the window says it is complete and gives how many files were added and where.
5. **Given** a drop onto an entry or a breadcrumb rather than the listing’s background, **When** it uploads, **Then** the same window shows, naming the folder the files actually go into.

---

### User Story 2 - Learn which files failed without losing the rest (Priority: P2)

Partway through a drop, a file fails: the storage service can’t be reached, the file can’t be read, or the server rejects it. The window marks that file as failed with the reason. The remaining files keep uploading. At the end the summary separates what was added from what failed, such as “18 files added, 2 failed.”

**Why this priority**: Today one failure stops the whole drop without saying what was already added, and some failures aren’t reported at all. The user needs to know exactly which files to try again.

**Independent Test**: Drop a folder holding a file the browser can’t read, such as one whose permissions forbid it, among readable files. Check that the unreadable file is marked failed with a reason, every other file is added, and the summary counts both.

**Acceptance Scenarios**:

1. **Given** a drop of 5 files where the third can’t be read, **When** the drop runs, **Then** the third is marked failed with the reason, and the other 4 are added.
2. **Given** a file the server refuses to record, **When** the drop runs, **Then** that file is marked failed with the server’s reason rather than shown as added.
3. **Given** the storage service is unreachable, **When** the drop runs, **Then** the failure says the storage service at its configured address couldn’t be reached, as the Import Directory dialog already does.
4. **Given** a drop with failures, **When** it finishes, **Then** the summary gives the count of files added and of files failed, and the failed files stay listed with their reasons until the window is closed.

---

### User Story 3 - Stop a drop partway (Priority: P3)

A user drops the wrong folder, or a much larger one than they meant. They press “Stop” in the status window. The file now uploading finishes or fails, and no more files start. The summary says the drop was stopped and how many files were added before it stopped.

**Why this priority**: It saves time and clutter when a drop was a mistake. It isn’t needed to fix the reported problem.

**Independent Test**: Drop a folder of 200 files, press Stop after about 10 are added, and check that no more are added and the summary reports the stop and the count added.

**Acceptance Scenarios**:

1. **Given** an upload in progress, **When** the user presses Stop, **Then** no file starts uploading after the current one.
2. **Given** a stopped drop, **When** it settles, **Then** the summary says it was stopped and how many files were added, and those files stay in the listing.

---

### Edge Cases

- **A single file**: the window still opens. A quick upload may finish almost at once, and the window then shows the completion summary rather than flashing past unseen.
- **Folders**: the total isn’t known until each folder has been read. The window shows the count found so far and says it is still looking until every folder has been read. The total never goes down.
- **Empty folders**: a drop holding no files at all ends with a summary saying no files were found.
- **Nested folders**: each file is listed by its path within the drop, such as `trip/day 1/beach.jpg`, so files with the same name in different folders can be told apart.
- **Unicode and long names**: names show as they are. Long paths wrap or are shortened in the middle without hiding the file’s own name.
- **Closing the window mid-drop**: closing it doesn’t stop the drop. Files keep uploading, and the window opens again when the drop finishes to show the summary.
- **A second drop while one is running**: it is added to the same window and its files are counted in. Its destination is listed too if it differs.
- **Leaving the page mid-drop**: the browser warns that an upload is in progress before the page is left or reloaded.
- **Moves within Mïmis**: dragging a Spot or Content to a new place uploads nothing, so it shows no status window.
- **Dropping a new version on a Content in the Contents table**: it is a one-file upload from the file system, so it shows the same window.
- **Developer logging**: messages for developers may still go to the console, but no user-facing progress or failure is shown only there.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Dropping one or more files or folders from the file system onto any drop target that takes them (the listing’s background, an entry in tile or table view, a breadcrumb, or a Content in the Contents table) MUST open a status window before the first file finishes uploading.
- **FR-002**: The window MUST name the destination folder of the drop by its path.
- **FR-003**: The window MUST show the number of files added so far and the number of files found so far, and MUST show while folders are still being read that the total may still grow.
- **FR-004**: The window MUST name the file now uploading.
- **FR-005**: The window MUST list each file, by its path within the drop, as it finishes, marked as added or failed.
- **FR-006**: A failed file MUST be listed with a reason the user can understand. When the storage service can’t be reached, the reason MUST name its configured address.
- **FR-007**: A file failing MUST NOT stop the files after it from uploading.
- **FR-008**: A file the server refuses to record MUST be reported as failed, never as added.
- **FR-009**: When the drop finishes, the window MUST show a summary with the count of files added, the count failed if any, and where they went.
- **FR-010**: The window MUST offer a Stop control while uploading. Once Stop is pressed, no further file MUST start. Files already added MUST stay.
- **FR-011**: Closing the window MUST NOT stop the drop. When the drop finishes, the window MUST open again to show its summary.
- **FR-012**: While a drop is uploading, leaving or reloading the page MUST first ask the user to confirm.
- **FR-013**: The window’s contents MUST stay until the user closes it after the drop finishes.
- **FR-014**: A drop started while another is running MUST be shown in the same window, with its files counted in.
- **FR-015**: Moving a Spot or Content by dragging it within Mïmis MUST NOT open the status window.
- **FR-016**: The listing MUST show newly added files as they are added, not only at the end of the drop.

### Key Entities

- **Drop**: one release of files or folders from the file system onto a target. It has a destination folder, the files found in it, whether its folders are all read, and a state: uploading, finished, or stopped.
- **Upload item**: one file within a drop. It has its path within the drop, its size, and an outcome: waiting, uploading, added, or failed with a reason.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In 100% of drops from the file system, the status window is visible within 1 second of the drop.
- **SC-002**: At every moment of a drop, the user can see how many files have been added and which file is uploading, without opening the browser’s developer tools.
- **SC-003**: In a drop with failures, 100% of the files that failed are named in the window with a reason, and 100% of the others are added.
- **SC-004**: A user can tell, from the summary alone, whether a drop fully succeeded, partly succeeded, or was stopped, and how many files it added.
- **SC-005**: After pressing Stop, at most the one file uploading at that moment is still added.

## Assumptions

- **“Status modal”** means a window over the page, like the Import Directory dialog’s log, which the user names as the missing piece. Its look follows that dialog and the page’s other dialogs.
- **Files upload one at a time**, as today. Progress is counted in files. A progress bar by bytes would be a welcome addition but isn’t required.
- **Uploads aren’t undone.** Mïmis only adds to the graph, so stopping a drop leaves what was already added. Removing it is done with the usual Delete.
- **The Import Files and Import Directory dialogs** keep their own behavior and are out of scope, except that the new window should feel consistent with them.
- **Retrying failed files** from the window is out of scope. The user drops them again.
- **A published tree takes no drops**, as today, so it never shows the window.
