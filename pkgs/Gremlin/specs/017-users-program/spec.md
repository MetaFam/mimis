# Feature Specification: Users Directory Program

**Feature Branch**: `master`

**Created**: 2026-12-06

**Status**: Draft

## Clarifications

### Session 2026-12-06

- Q: A user's own `/Mïmis/` folder vs. the system's? → A: The site is in development with no legacy users, so `/Mïmis/` is simply present in everyone's root listing. Because it's there, the name is taken: a user can't add their own `Mïmis` entry at the root.
- Q: Working or published state inside another user's tree? → A: Published. Walking into a user shows their latest published tree, as published links do (spec 011).
- Q: Users with no tree in this graph? → A: Their published tree, the same view as for everyone else.

**Input**: User description: "I'm OK with it being at a fixed place, but like the idea of putting it in a subdirectory for some context. How about `/Mïmis/users/`? I would like the node type to be "`Program`", and for it to have a script tag that is a string. That string should be sent into a local import which exports a `process` function that takes in a path, then spits out an object with either: the key `walk`, a location in the graph described by owner & uuid, & add some additional path; the key `list` & a listing of resources. Both lowercase & checksummed addresses should be accepted. The users displayed are anyone with a User node in the graph."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Browse the users Mïmis knows (Priority: P1)

Anyone opens `/Mïmis/users/` and sees a folder entry for every user the system knows. Each entry is named by the user's Ethereum address.

**Why this priority**: Users can't reach other people's trees until they can find them. Today the only ways in are a published link or a mount someone already made.

**Independent Test**: With three users known to the graph, open `/Mïmis/users/` and check that it lists exactly those three, each by its address, and that `/` lists `Mïmis/`, which lists `users/`.

**Acceptance Scenarios**:

1. **Given** users A, B and C are known to the system, **When** anyone opens `/Mïmis/users/`, **Then** it lists three folders named by A's, B's and C's addresses in checksummed form, ordered by address.
2. **Given** any signed-in user, **When** they open `/`, **Then** `Mïmis/` is listed after their own entries, and opening it lists `users/`.
3. **Given** the signed-in user is A, **When** they open `/Mïmis/users/`, **Then** A is listed too.
4. **Given** a user is known only because one of their published Updates was received, **When** anyone opens `/Mïmis/users/`, **Then** that user is listed.

---

### User Story 2 - Walk into another user's tree by address (Priority: P1)

A user who knows someone's address opens `/Mïmis/users/0xAbC…/docs/guide/`. They see that user's published `/docs/guide/` folder, as the latest Update from each of that user's devices has it, with breadcrumbs back up through `users/` and `Mïmis/`. This is the same view a published link with no device, `mïmis://0xAbC…/docs/guide/`, opens (spec 011, FR-020 to FR-022). The address can be typed in lowercase or in its checksummed form.

**Why this priority**: This is the purpose of the feature: one place in every tree that leads to every other tree.

**Independent Test**: With user B having published `/docs/guide/intro`, sign in as A, open `/Mïmis/users/<B lowercase>/docs/guide/` and then `/Mïmis/users/<B checksummed>/docs/guide/`, and check that both list `intro`. Then check that a change B made after publishing doesn't show.

**Acceptance Scenarios**:

1. **Given** B has published `/docs/guide/intro`, **When** A opens `/Mïmis/users/<B>/docs/guide/`, **Then** `intro` is listed, and the breadcrumbs read `/`, `Mïmis`, `users`, `<B>`, `docs`, `guide`.
2. **Given** the same, **When** A opens the path with B's address in lowercase, and again in checksummed form, **Then** both show the same folder.
3. **Given** an address written in mixed case that isn't a valid checksum, **When** it is opened, **Then** a plain message says it isn't a valid address.
4. **Given** a well-formed address that no user has, **When** it is opened, **Then** a plain message says no such user is known.
5. **Given** B's published tree has no `/docs/missing/`, **When** A opens `/Mïmis/users/<B>/docs/missing/`, **Then** a plain message says the path isn't in B's published tree, as published links say it.
6. **Given** B staged or made changes after their last publish, **When** A opens B's folder, **Then** only the published state shows.
7. **Given** A opens `/Mïmis/users/<A>/docs/`, **When** it loads, **Then** it shows A's own published `/docs/`, not A's working tree.
8. **Given** B's published tree mounts another tree, **When** A walks into it, **Then** the mount is listed by its name and creator without its contents merged in, as published links show mounts.
9. **Given** B is known only from Updates received from another site, **When** A opens `/Mïmis/users/<B>/`, **Then** B's published tree shows like anyone else's.
10. **Given** B is known but has never published, **When** A opens `/Mïmis/users/<B>/`, **Then** a plain message says B hasn't published anything yet.
11. **Given** A is inside B's tree through `/Mïmis/users/<B>/`, **When** A opens a folder, a file or a breadcrumb, **Then** A stays within B's published tree under the same `/Mïmis/users/<B>/` prefix.

---

### User Story 3 - Directories that are programs (Priority: P1)

The users directory is the first of a kind of entry that is computed rather than stored: a Program. When a path reaches a Program, the Program is handed the rest of the path. It answers in one of two ways:
- **Walk**: continue in a user's published tree at a place named by its owner and, optionally, a Spot's uuid, with what is left of the path appended. With no uuid, the walk starts at the owner's root.
- **List**: here is a listing of entries.

Later Programs, such as ENS names or lookup by content address, plug in the same way.

**Why this priority**: The user asked for this structure, and the users directory is built on it. Without it the directory would be a special case.

**Independent Test**: Install a test Program that walks a fixed name to a known Spot and lists one entry. Place it at a test path, then check that walking through it and listing it both work, and that a Program naming a script that isn't installed shows an error naming that script.

**Acceptance Scenarios**:

1. **Given** a Program whose script answers `walk` with owner B, Spot uuid U, and a remaining path, **When** a path reaches it, **Then** resolution continues from the Spot with uuid U in B's published tree along that path.
2. **Given** a Program whose script answers `walk` with owner B, no uuid, and a remaining path, **When** a path reaches it, **Then** resolution continues from B's published root along that path.
3. **Given** a Program whose script answers `list`, **When** its path is opened, **Then** those entries are listed, and each can be opened by its name.
4. **Given** a Program whose script names nothing installed, **When** its path is opened, **Then** a plain error names the script, and the rest of the tree still works.
5. **Given** a Program whose script throws an unexpected error or answers with neither `walk` nor `list`, **When** its path is opened, **Then** a plain error names the Program's path, and nothing is changed.
6. **Given** a Program whose script refuses by throwing an error with a client status, **When** its path is opened, **Then** that error's message is shown as is.

---

### Edge Cases

- **A `Mïmis` of the user's own**: adding, renaming or moving an entry to the name `Mïmis` at the root is refused, the way any name already in use is refused.
- **A walk to a uuid that isn't in the owner's published tree**: a plain message says the place isn't in their published tree.
- **A user who publishes while someone is looking**: the next page opened shows the newer Update, as published links do.
- **Address case**: the same address in lowercase, all uppercase, or valid checksum form opens the same user. Mixed case with a wrong checksum is refused as not a valid address.
- **The prefix**: an address without its `0x` prefix, or of the wrong length, isn't a valid address.
- **Walking in a loop**: published trees don't contain `/Mïmis/` (FR-013), so a walk can't lead back to the users Program.
- **Many users**: the listing has thousands of entries. It opens within the time in SC-002.
- **Editing**: everything under `/Mïmis/` is read-only, the walked-into published trees included, as published views are (spec 011, FR-014).
- **The Program as a script**: only scripts installed with the site can run. A Program can't carry code of its own.

## Requirements *(mandatory)*

### Functional Requirements

> **Amended 2026-12-20**: there is no default `/Mïmis/` folder. A users list exists only where a user adds one with Add Users List, in their own tree. FR-001, FR-011's `Mïmis` crumb, FR-012 and FR-014's `/Mïmis/users/` prefix no longer apply: read them for a users list at any path, whose prefix is that path. `Mïmis` is an ordinary name. FR-002 to FR-010 and FR-013 stand, for the users script wherever it runs.

- **FR-001**: The system MUST provide a `/Mïmis/` folder at the root of every signed-in user's view, containing a `users/` entry. A user MUST NOT be able to add, rename or move an entry of their own to `Mïmis` at the root; it is refused as a name already in use.
- **FR-002**: `/Mïmis/users/` MUST be a Program: a kind of node whose entries are computed by a named script rather than stored as links.
- **FR-003**: A Program MUST carry a script name. Only scripts installed with the site MUST run, and a Program naming any other script MUST fail with a message naming it.
- **FR-004**: When a path reaches a Program, the system MUST hand the Program's script the rest of the path. The script MUST either answer with exactly one of the following, or refuse by throwing an error:
  - a **walk**: an owner, optionally the uuid of a Spot in that owner's published tree, and the path still to walk;
  - a **list**: the entries to show at that point.
- **FR-005**: On a walk, resolution MUST continue in the owner's latest published tree across all their devices, at the named Spot or at the root when no uuid is given, along the returned path. It MUST show what a published link with no device shows for that author and path (spec 011, FR-020 to FR-022), including mounts listed by name and creator. It MUST never show the owner's working tree.
- **FR-006**: On a list, the system MUST show the entries as a folder listing, and each entry MUST be openable by its name.
- **FR-007**: A refusal, meaning a thrown error with a client status such as an invalid or unknown address, MUST show its message as is. Any other thrown error, or an answer with neither or both of walk and list, MUST produce a plain error naming the Program's path. Neither affects the rest of the tree.
- **FR-008**: The users script MUST list one entry for every User node in the graph, named by its address in checksummed form and ordered by address.
- **FR-009**: The users script MUST accept an address in lowercase, all uppercase or valid checksum form, and MUST walk to that user's published root with the rest of the path. This holds whether or not the user has a working tree in this graph.
- **FR-010**: An address in mixed case that isn't a valid checksum, or one that isn't well formed, MUST show "not a valid address". A well-formed address with no User MUST show "no such user is known". A known user with nothing published MUST show that they haven't published anything yet.
- **FR-011**: Breadcrumbs for a path through a Program MUST show every segment as typed, `Mïmis`, `users` and the address included, and each MUST open its own level.
- **FR-012**: Everything under `/Mïmis/` MUST be read-only, including the published trees walked into: no add, rename, move, drop or delete actions are offered.
- **FR-013**: A Program and the `/Mïmis/` folder MUST NOT be part of any user's published tree.
- **FR-014**: Navigating within a walked-into tree, through folders, files and breadcrumbs, MUST keep the `/Mïmis/users/<address>/` prefix.

### Key Entities

- **Program**: A node in the graph that stands for computed entries. It has a script name. It has no stored children, and its listing and walks come from the script.
- **Script**: A program installed with the site and named by a Program. Given the rest of a path, it answers with a walk or a list, or throws an error to refuse.
- **Walk**: Where resolution continues: the owner, which is a user's address; optionally, the uuid of a Spot in the owner's published tree; and the path still to walk.
- **Listing entry**: A name to show, and what opening it leads to.
- **User**: A person known to the system by an Ethereum address. This includes people known only from Updates received from elsewhere.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From their own root, a signed-in user can reach any known user's tree in 3 steps (`Mïmis` → `users` → the address) or by typing one URL.
- **SC-002**: With 10,000 known users, `/Mïmis/users/` lists them within 2 seconds.
- **SC-003**: A path through the users Program opens within 0.5 seconds more than the same path opened as a published link.
- **SC-004**: Lowercase, uppercase and checksummed forms of an address open the same tree in 100% of cases. A mistyped checksum is never taken for a different user.
- **SC-005**: Adding a second Program needs no change to how paths are resolved, only a new installed script and a Program node.

## Assumptions

- `/Mïmis/` is the same for everyone: it is provided by the system, not by any user's tree. It is listed last in `/`, after the user's own entries.
- Like published links, `/Mïmis/` and the trees reached through it need no session, since everything they show is public. A visitor without one sees the sign-in banner above the view (plan R3).
- A walk lands in published trees only, as the user chose. A Program that walks into working trees would be a later change.
- The users script gives no uuid, so the walk starts at the user's root across all their devices. A script's walk can't name a device in this feature, but the URL's `?device=` picks one device's view under `/Mïmis/users/<address>/`, as the conglomeration's file links do.
- Listing entries show a name only. Display names, avatars and ENS names are later Programs or later work.
- The editor extension's file API doesn't show `/Mïmis/` in this feature.
- Mounting a Spot reached through `/Mïmis/users/` into one's own tree is out of scope, because published views are read-only.
