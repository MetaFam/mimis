# Feature Specification: System Entry Icons

**Feature Branch**: `master`

**Created**: 2026-12-06

**Status**: Draft

**Input**: User description: "I would like to have a custom icon on the entries for `Mïmis`, `users`, & each user. Would the best way to do that to designate a location in the Spots tree & say those Spots hold the images for the desired locations? Why isn't Mïmis a regular Spot? Is there an actual node in the graph for `users`?"

## Clarifications

### Session 2026-12-06

- Q: Where do the `Mïmis` and `users` pictures come from? → A: From the settings. They default to the well picture for `Mïmis` and the people picture for `users`, and they aren't stored in the graph or in anyone's tree.
- Q: Where are the picture settings edited? → A: In the settings dialog, alongside the other settings.
- Q: Where in a user's tree is their picture? → A: Their published root's own Content.

### Session 2026-12-07

- Q: Should a user's picture come from `/Mïmis/avatar` instead? → A: No. It stays their published root's own Content, so spec 017's rules for `/Mïmis/` stand unchanged: `Mïmis` at the root is the system's alone, everything under it is read-only, and none of it is published.

### Session 2026-12-20

- Q: Should the `Mïmis` and `users` pictures come from the settings after all? → A: No. They are files in the system's folder: `/Mïmis/icons/home` for `Mïmis` itself and `/Mïmis/icons/users` for `users`. This replaces the first two answers of 2026-12-06.

## Background

These are answers to the questions in the request, as the system stood after specs 017 and 018.

- **`Mïmis` is a Spot in the graph.** It is irregular in four ways:
  - No user writes it, so it has no owner, and every change to it is refused.
  - No user's root links to it. The system adds it to the end of the `/` listing, because a link or a mount in each user's root would be published with their tree.
  - It has no Contents of its own, so it shows the plain folder icon.
  - Paths below it are resolved by the system folder's own rules, and its listing is a plain list of names, without icons.
- **`users` is a node in the graph.** It is a Program, linked from the `Mïmis` Spot under the name `users`, and it names the `users` script.
- **The users it lists are not nodes in the Spots tree.** Each comes from a known User's address. Walking into one leads into that user's published tree.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - `Mïmis` and `users` look like what they are (Priority: P1)

A signed-in user opens `/` and sees the `Mïmis` entry with a picture of a well, rather than the plain folder icon. Opening it, they see `users` with a picture of people. Both pictures are files in `/Mïmis/icons/`, which anyone can open.

**Why this priority**: These are the two entries everyone sees. They are the most visible part of the request.

**Independent Test**:

1. Sign in as a new user. Check that `/` shows `Mïmis` with the well picture, and that `/Mïmis/` shows `users` with the people picture, in both the icon and the table layouts.
2. Open `/Mïmis/icons/`, and check that it lists `home` and `users` as those pictures, and that each opens.

**Acceptance Scenarios**:

1. **Given** any signed-in user, **When** they open `/`, **Then** the `Mïmis` entry shows the well picture instead of the folder icon.
2. **Given** anyone, signed in or not, **When** they open `/Mïmis/`, **Then** the `users` entry shows the people picture.
3. **Given** `/Mïmis/` is open, **When** the user switches between the icon and table layouts, **Then** `users` keeps its picture and stays openable by its name.
4. **Given** the Content of `/Mïmis/icons/home` is a different image, **When** a signed-in user next opens `/`, **Then** `Mïmis` shows that image.
5. **Given** another entry is added to `/Mïmis/` and a picture of the same name to `/Mïmis/icons/`, **When** `/Mïmis/` is next listed, **Then** the entry shows that picture.
6. **Given** a picture that can't be loaded, **When** the entry shows, **Then** it shows the plain folder icon, and the listing is otherwise unaffected.

---

### User Story 2 - Each user shows their picture (Priority: P1)

Anyone opens `/Mïmis/users/` and sees every known user. A user whose published root has an image as its best Content shows that image. Other users show the plain folder icon.

**Why this priority**: Telling users apart is hard with only 42-character addresses, so each user needs a picture of their own.

**Independent Test**: With user A having published an image on their root, and user B having published nothing, open `/Mïmis/users/`. Check that A shows that image and B shows the folder icon.

**Acceptance Scenarios**:

1. **Given** A's published root has an image as its best Content, **When** anyone opens `/Mïmis/users/`, **Then** A's entry shows that image.
2. **Given** B has never published, or B's published root has no Contents, **When** anyone opens `/Mïmis/users/`, **Then** B's entry shows the plain folder icon.
3. **Given** A changes their root's Content but hasn't published since, **When** anyone opens `/Mïmis/users/`, **Then** A's entry still shows the last published picture.
4. **Given** A publishes a new picture on their root, **When** anyone next loads `/Mïmis/users/`, **Then** A's entry shows the new picture.
5. **Given** A's picture can't be fetched, **When** the listing shows, **Then** A's entry shows the plain folder icon, and the rest of the listing is unaffected.

---

### User Story 3 - Program entries show their owner's picture (Priority: P2)

A Program lists entries computed by its script. An entry that leads into someone's tree shows that tree's owner's picture. A later Program, such as an ENS directory, gets this without any change to how listings are shown or to what its script answers.

**Why this priority**: The users directory is the first Program to need this, and others will follow. Building it as a special case for users would have to be undone for the next Program.

**Independent Test**: Install a test Program with four entries:

- one that walks into the root of a user who has a picture;
- one that walks to a Spot deep in that same user's tree;
- one that walks into the tree of a user who hasn't;
- one that leads to another listing.

Check that only the first two show a picture, and that it is the owner's.

**Acceptance Scenarios**:

1. **Given** a Program entry walks into A's tree, at the root or at any Spot in it, **When** its listing is opened, **Then** the entry shows A's picture.
2. **Given** a Program entry walks into the tree of a user without a picture, **When** its listing is opened, **Then** the entry shows the plain folder icon.
3. **Given** a Program entry leads to another listing rather than into a tree, **When** its listing is opened, **Then** the entry shows the plain folder icon.

---

### Edge Cases

- **Publishing the system's pictures**: the `Mïmis` and `users` pictures are never part of any published tree, since no user's root leads to the system's folder.
- **A root Content that isn't an image**: a video, a document or anything else gives the plain folder icon.
- **A root with several Contents**: only its best Content counts. If that isn't an image, the folder icon shows, even if a lesser one is an image.
- **A user with several devices**: the picture is the best root Content in the newest published Update whose root has Contents. If that Content isn't an image, the folder icon shows; an older device's image isn't used. This is the same view that walking into the user with no device chosen shows.
- **Many users**: with 10,000 users, the names show as quickly as they do now. Pictures may appear after the names, and they never delay the listing.
- **An entry with no picture of its name in `icons`**, such as `icons` itself: the entry shows the plain folder icon.
- **A walk to a Spot deep in a tree**: the entry shows the owner's picture, from their root, not the Content of the Spot it leads to.

## Requirements *(mandatory)*

### Functional Requirements

> **Amended 2026-12-20**: there is no default `/Mïmis/` folder, so there is no `/Mïmis/icons/` either. FR-001 to FR-005 no longer apply. A users list shows the people picture shipped with the site, and FR-006 to FR-011 stand for the entries a script lists wherever it is added.

#### System pictures

- **FR-001**: `/Mïmis/icons/` MUST hold a picture named `home` and one named `users`. They MUST start as the well picture and the people picture shipped with the site, and a picture that has since been changed MUST be left as it is.
- **FR-002**: The `Mïmis` entry at `/` MUST show the picture `home`, and any entry in `/Mïmis/` MUST show the picture in `/Mïmis/icons/` that shares its name.
- **FR-003**: `/Mïmis/icons/` and its pictures MUST be openable like any folder and file, and read-only, as everything under `/Mïmis/` is.
- **FR-004**: An entry without a picture, or with one that can't be loaded, MUST give the plain folder icon.
- **FR-005**: The system pictures MUST NOT be in any user's tree, and MUST NOT be part of any published tree.

#### Listings

- **FR-006**: `/Mïmis/` and every listing a Program gives MUST show their entries in each layout a folder can be listed in, with a picture. Each entry MUST stay openable by its name, and stay read-only.

#### User pictures

- **FR-007**: The users Program's entry for each user MUST show the best Content of that user's published root, if it is an image.
- **FR-008**: Any Program entry that walks into a user's tree MUST show that user's picture by the rule in FR-007, wherever in the tree it leads. An entry that leads elsewhere MUST show the plain folder icon.
- **FR-009**: A user with no published root Content, with a best root Content that isn't an image, or with one that can't be fetched, MUST show the plain folder icon.
- **FR-010**: Only published pictures MUST show in `/Mïmis/users/`, never a user's unpublished changes.
- **FR-011**: Fetching pictures MUST NOT delay the listing of names in `/Mïmis/users/`.

### Key Entities

- **System picture**: an image in `/Mïmis/icons/`, named for the entry of `/Mïmis/` that shows it, or `home` for `Mïmis` itself.
- **User's picture**: the best Content of the user's published root, when that is an image.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: With the pictures the site ships, `Mïmis` on `/` and `users` on `/Mïmis/` never show the plain folder icon.
- **SC-002**: With 10,000 known users, `/Mïmis/users/` still lists every name within 2 seconds, as spec 017 requires. Pictures for the users in view appear within 2 seconds after that.
- **SC-003**: After a user publishes a new root picture, the next load of `/Mïmis/users/` shows it.
- **SC-004**: A user whose root has no Contents can set their picture in 3 steps: open `/` showing its Contents, drop an image there, and publish. A root that already has Contents takes one more step: moving the image first.
- **SC-005**: A second Program's entries that walk into users' trees show their owners' pictures, with no change to how listings are shown or to what its script answers.

## Assumptions

- The well and people pictures are the ones already in the site's assets, `well.svg` and `users.svg`.
- Changing a system picture means changing its Content in the graph, since no user owns the system's folder. No page offers it.
- A root's Content is added as any folder's own Content is today, by dropping a file while the folder's Contents are shown. A dropped file goes last among them, so on a root that already has Contents, the user moves the image first, as they would reorder any folder's Contents. This feature adds no new way to set or rank it.
- A root's Content keeps showing where it already does in the user's own tree. This feature only adds where it is shown.
- Spec 017's rules for `/Mïmis/` are unchanged.
- Breadcrumbs, the page title and the browser tab keep showing names only, without pictures.
- Display names and ENS avatars are out of scope.
