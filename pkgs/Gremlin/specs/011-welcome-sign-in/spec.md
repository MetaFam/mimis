# Feature Specification: Welcome, Sign-In, & Published Links for Visitors Without a Session

**Feature Branch**: `011-welcome-sign-in`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "When a user visits the site for he first time they get an error: “Unauthorized: No valid session cookie or bearer token found.” and are unable to progress. I would like to replace that with an explanation of what the site is & a login button." Added: "When a user arrives on a fully specified path that also includes an Ethereum address & device id, the file should be displayed in context." Added: "If a `mïmis://` link is opened without a recognized device id for that user, a conglomeration view is opened for that path showing a listing of all possible files."

## Clarifications

### Session 2026-12-05

- Q: Does a published link show the author’s signed, published tree or their current working tree? → A: The latest signed Update from that device, rebuilt from its blocks; unpublished work is never shown.
- Q: Does a published view merge in other authors’ layers the tree mounts? → A: No; only the author’s own entries are shown, & each mount is listed by name, with its creator, without its contents.
- Q: How is a published link written? → A: A Mïmis link is `mïmis://<eth address>@<device id>/path/`.
- Q: How does a Mïmis link become a site URL, & which schemes are accepted? → A: `mïmis://0xA11…@001…/test/path/` becomes `https://mimis.example.com/test/path?author=0xA11…&device=001…`; `mimis://` is also allowed, for registering as a protocol handler.
- Q: Browsers only let a site register `web+` schemes; how is the site registered? → A: The site registers `web+mimis://` as its browser handler; `mimis://` & `mïmis://` are accepted when pasted, & left for apps or the editor to register.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A first-time visitor learns what Mïmis is & can sign in (Priority: P1)

Someone opens the site for the first time, with no session. Instead of an error naming cookies & bearer tokens, they see a short explanation of what Mïmis is (a public, peer-to-peer file collaboration graph whose changes are signed with an Ethereum account), what they need to take part (a wallet), & a prominent sign-in button. Pressing it starts the existing wallet sign-in. Once signed in, they see the file browser they came for.

**Why this priority**: Today a new visitor hits a dead end; nothing else on the site is reachable until this works.

**Independent Test**: Clear all site data, open the site’s root, & confirm the explanation & sign-in button appear with no error text; sign in with a test wallet & confirm the root listing appears.

**Acceptance Scenarios**:

1. **Given** a visitor with no session, **When** they open the site’s root, **Then** they see the explanation & a sign-in button, & no error message.
2. **Given** the welcome view, **When** the visitor presses sign in & completes the wallet connection & signature, **Then** the welcome view is replaced by the file browser for their tree, without a manual reload.
3. **Given** a visitor with a valid session, **When** they open the site, **Then** they go straight to the file browser & never see the welcome view.

---

### User Story 2 - A published link shows its file in context, signed in or not (Priority: P1)

Someone shares a link whose path begins with an author’s Ethereum address & one of that author’s device ids, followed by the path of a file in that author’s tree. Whoever opens it, with or without a session, sees that file displayed as that author last published it from that device, in context: its folder’s listing around it, with the file open, & a breadcrumb trail of the path. A visitor without a session also sees a short note of what Mïmis is & a sign-in button, which don’t block the file.

**Why this priority**: Everything on Mïmis is public; a link to a published file is how it gets shared, & it must work for the people it’s shared with, who mostly won’t have signed in.

**Independent Test**: Publish a file from a test account, clear all site data, open `/docs/notes/todo.txt?author=<address>&device=<device id>` for the account’s address & device id; confirm the file is shown open in its folder’s listing with no sign-in required.

**Acceptance Scenarios**:

1. **Given** an author who has published `docs/notes/todo.txt` from a device, **When** a visitor with no session opens `/docs/notes/todo.txt?author=<address>&device=<device id>` for that author & device, **Then** the file’s content is displayed, open within the listing of `docs/notes`, with breadcrumbs for `docs` & `notes`.
2. **Given** that view, **When** the visitor selects a breadcrumb or a sibling in the listing, **Then** they move within the same author’s published tree, & the address bar keeps the `author` & `device` parameters.
3. **Given** a signed-in user, **When** they open the same link, **Then** they see the author’s published file in context, not a path in their own tree.
4. **Given** a link whose path names a folder rather than a file, **When** it is opened, **Then** that folder’s listing is shown.
5. **Given** the author publishes a newer version of the file from the same device, **When** the link is opened again, **Then** the newer version is shown.

---

### User Story 3 - A visitor following a link to their own tree lands where the link points (Priority: P2)

Someone opens a link to a path without an address & device id (e.g. `/media/book/by/…`) & with no session. They see the welcome view, & after signing in they arrive at the path the link named, not the root.

**Why this priority**: Losing the destination at sign-in makes people navigate by hand, but it doesn’t block them.

**Independent Test**: With no session, open a deep path; sign in; confirm the listing shown is that path’s.

**Acceptance Scenarios**:

1. **Given** no session, **When** a visitor opens a deep path, **Then** the welcome view is shown & the address bar still shows the requested path.
2. **Given** that welcome view, **When** the visitor signs in, **Then** the listing for the requested path is shown.

---

### User Story 4 - Sign-in that doesn’t finish leaves the visitor able to try again (Priority: P3)

A visitor presses sign in but closes the wallet dialog, rejects the signature, or has no wallet. They stay where they were with a short, plain note of what happened & can press sign in again.

**Why this priority**: Without it a failed attempt could reproduce the original dead end, but it only affects visitors whose first attempt fails.

**Independent Test**: From the welcome view, start sign-in & reject the signature request; confirm a plain-language note appears & a second attempt can succeed.

**Acceptance Scenarios**:

1. **Given** the welcome view, **When** the visitor cancels the wallet connection, **Then** the welcome view remains with the sign-in button enabled & no error dialog.
2. **Given** the welcome view, **When** the visitor rejects the signature request, **Then** a note says sign-in was cancelled, & pressing sign in again restarts it.
3. **Given** the welcome view, **When** sign-in fails for another reason (e.g. the server refuses the signature), **Then** a note says sign-in failed & offers to try again, without technical jargon.

---

### User Story 5 - A session that ends returns the visitor to the welcome view (Priority: P3)

A signed-in user signs out, disconnects their wallet, or has their session expire. The next time the site needs their session, they see the welcome view rather than the raw unauthorized error, & signing in returns them to where they were. A published link they are viewing stays visible.

**Why this priority**: It is the same dead end reached by a different route, but rarer than a first visit.

**Independent Test**: While signed in, sign out (or remove the session) & navigate within your own tree; confirm the welcome view appears in place of an error.

**Acceptance Scenarios**:

1. **Given** a signed-in user in their own tree, **When** they sign out, **Then** the welcome view is shown.
2. **Given** a user whose session has expired, **When** they navigate to another path in their own tree, **Then** the welcome view is shown for that path, & signing in shows its listing.
3. **Given** a signed-in user viewing a published link, **When** they sign out, **Then** the published file stays displayed.

---

### User Story 6 - A link without a recognized device shows everything its author published there (Priority: P2)

Someone opens a Mïmis link whose device id isn’t one of that author’s devices, or that has no device id at all (`mïmis://<address>/path/`). Instead of a dead end, they see a conglomeration view for that path. It lists every file the author has published there from any of their devices, each labelled with its device & when it was published, & every folder any of those devices has there. Choosing a file opens it in its device’s published view. Choosing a folder opens the conglomeration view for that folder.

**Why this priority**: An author publishes from several devices, & a link may be shared without a device or with a stale one. It extends US2 rather than blocking anyone, so it comes after the P1 stories.

**Independent Test**: Publish `docs/a.txt` from one of an author’s devices & `docs/b.txt` from another. Open `/docs/?author=<address>` with no session. Expect both files, each labelled with its device, & clicking `a.txt` opens its device’s published view.

**Acceptance Scenarios**:

1. **Given** an author who has published `docs` from two devices, **When** a visitor opens `mïmis://<address>/docs/`, **Then** the conglomeration view for `docs` lists the files from both devices, each labelled with its device & publication time.
2. **Given** the same author, **When** a visitor opens `mïmis://<address>@<unknown device id>/docs/`, **Then** the same conglomeration view is shown, with a note that the address has no device with that id.
3. **Given** both devices have a folder `docs/notes`, **When** the visitor chooses `notes`, **Then** the conglomeration view for `docs/notes` is shown, & the folder is listed once.
4. **Given** the conglomeration view, **When** the visitor chooses a file, **Then** that device’s published view of the file opens, with `author` & `device` in the URL.
5. **Given** none of the author’s devices has published the path, **When** the link is opened, **Then** a plain message says it isn’t in the author’s published files, with a link to the nearest folder any device has published.

---

### Edge Cases

- The visitor has no browser wallet: the sign-in button still opens the wallet connection dialog, which offers other ways to connect (e.g. a mobile wallet), & the explanation says a wallet is needed.
- The wallet is connected but its account isn’t signed in (e.g. a session cleared on the server): the welcome view shows, & signing in asks only for the signature.
- Errors that aren’t about a missing session (the graph store unreachable, a malformed path, a missing Spot) are still shown as errors, not as the welcome view.
- The graph view (`/graph`) without a session shows the same welcome view.
- Requests from the editor extension or other API clients without credentials still receive an unauthorized response for anything other than published links.
- A first-time signer has no tree yet: after signing in they see their new, empty root, as signing in does today.
- A published link’s address is written with mixed case (a checksummed address): it is treated the same as the lowercase one.
- A published link names an address the site has no published Updates for, or a device of the author’s with nothing published yet: a plain message saying which (FR-016) is shown, with the explanation & sign-in for visitors without a session.
- A published link names a device id that isn’t one of the author’s, or none at all: the conglomeration view for the path is shown (US6), with a note when a device id was given.
- Two of the author’s devices publish a file of the same name at the path: both are listed, each with its device, as alternatives.
- A published link’s path isn’t in the author’s published tree (never published, renamed, or removed since): a plain “not found in this author’s published files” message is shown, with the nearest existing folder on the path offered as a link.
- The file has several alternative representations: the one ranked first is displayed, & the others are listed, as the file view does in the visitor’s own tree.
- The file is a proxy of another author’s file: it is displayed as published by that other author, when it can be found; otherwise the proxy is shown as unresolved.
- A published folder mounts layers or links from other authors’ trees: they are listed by name & creator but not opened or merged in, so the view shows only what this author published.
- The author has unpublished changes in their working tree: a published link never shows them.
- A URL with no `author` & `device` parameters is a path in the visitor’s own tree, even when the same path exists in a published tree.
- A URL with `device` but no `author`, or with a value that isn’t an address or a device id: a plain message says the link is incomplete or malformed, rather than falling back to the visitor’s own tree. A URL with `author` alone is a conglomeration view (US6).
- A Mïmis link written `mimis://` or `web+mimis://` rather than `mïmis://`: it is treated identically.
- The visitor declines the offer to register the site as the `web+mimis://` handler, or their browser doesn’t support it: pasting links in the search field still works.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: When a page needs the visitor’s session & there is none, the system MUST show a welcome view in place of the “Unauthorized: No valid session cookie or bearer token found.” message.
- **FR-002**: The welcome view MUST explain, in plain language & in at most about 150 words, what Mïmis is, that everything shared on it is public, & that taking part needs an Ethereum wallet to sign in.
- **FR-003**: The welcome view MUST have a single, prominent sign-in button that starts the existing wallet connection & sign-in.
- **FR-004**: After a successful sign-in from the welcome view, the system MUST show the page the visitor requested, at the path they requested, without a manual reload.
- **FR-005**: If sign-in is cancelled or fails, the system MUST keep the visitor where they were, show a short plain-language note of what happened, & allow another attempt.
- **FR-006**: A visitor with a valid session MUST never see the welcome view in place of their own tree.
- **FR-007**: Errors other than a missing or invalid session MUST continue to be shown as errors.
- **FR-008**: Signing out, disconnecting the wallet, or a session expiring MUST lead to the welcome view on the next page of the visitor’s own tree, never to the raw unauthorized message.
- **FR-009**: Responses to non-browser clients (the editor extension & API callers) MUST be unchanged, except that published links are readable without credentials.
- **FR-010**: A Mïmis link, `mïmis://<eth address>@<device id>/path/` or `mimis://<eth address>@<device id>/path/`, MUST be viewable with or without a session on the site at `/path/?author=<eth address>&device=<device id>`; e.g. `mïmis://0xA11…@001…/test/path/` is `https://mimis.example.com/test/path?author=0xA11…&device=001…`.
- **FR-011**: A published link MUST show the author’s tree as rebuilt from the latest signed Update the site has recorded from that device; the author’s working tree, including staged & unpublished changes, MUST NOT be shown.
- **FR-012**: A published link to a file MUST display the file’s content open within its folder’s listing, with breadcrumbs for each folder on its path.
- **FR-013**: Navigating from a published link’s view (breadcrumbs, siblings, folders) MUST stay within the same author’s published tree & keep the `author` & `device` parameters in the URL.
- **FR-014**: The published view MUST be read-only: no actions that change the shown tree are offered on it. Actions on the signed-in user’s own tree (Add Directory, Import Files, Import Directory, Publish…) stay offered everywhere, at the same path in their own tree (amended 2026-12-20).
- **FR-015**: A visitor without a session on a published link MUST see a short explanation & a sign-in button that don’t cover or replace the file.
- **FR-016**: Published links to unknown authors, devices with nothing published, or paths not in the published tree MUST show a plain message saying which, not an error code. A device id that isn’t the author’s opens a conglomeration view instead (FR-020).
- **FR-017**: The file browser MUST offer a way to copy the published link of the file or folder being viewed, both as a Mïmis link & as its site URL, for a signed-in author, when that file or folder is in their latest published tree.
- **FR-018**: A published view MUST show only the author’s own entries: each layer or link the tree mounts from another tree MUST be listed by its name (or its target’s, for an unnamed layer) & its creator, without merging in its contents.
- **FR-019**: The site MUST offer to register itself as the browser’s handler of `web+mimis://` links, opening each at its site URL; a `mïmis://`, `mimis://`, or `web+mimis://` link pasted in the site’s search field MUST open the same way. Registering `mimis://` itself is left to installed apps & the editor extension.
- **FR-020**: A Mïmis link with no device id, `mïmis://<eth address>/path/` (site URL `/path/?author=<eth address>`), or with a device id that isn’t one of the author’s, MUST open a conglomeration view of the path, with or without a session.
- **FR-021**: The conglomeration view MUST list every file at the path in the latest published tree of each of the author’s devices, each labelled with its device & the time of that device’s latest Update (its `createdAt`, as the author stated it), & every folder at the path in any of those trees, listed once by name.
- **FR-022**: Choosing a file in the conglomeration view MUST open its device’s published view of it; choosing a folder MUST open the conglomeration view of that folder. The conglomeration view MUST be read-only, show only published state, & list mounts by name & creator as FR-018 does.

### Key Entities

- **Session**: whether the visitor is signed in, & as which Ethereum address; decides between the welcome view & the visitor’s own file browser.
- **Requested location**: the path the visitor asked for, kept through sign-in so they arrive there afterwards.
- **Published link** (Mïmis link): `mïmis://<eth address>@<device id>/path/`, or `mimis://…` or `web+mimis://…`, an author’s Ethereum address, optionally one of their device ids, & a path; names a file or folder in what that author last published from that device. Its site URL is the path with `author` & `device` query parameters.
- **Conglomeration view**: a path read across every one of an author’s devices: the union of their latest published trees’ folders at that path, & all their files there, each with the device it came from.
- **Device**: one of an author’s publishing installations; each has its own chain of signed Updates, the latest of which is the published tree a link shows.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of visits without a session to any page of the visitor’s own tree show the welcome view; none show the unauthorized error text.
- **SC-002**: A first-time visitor with a wallet can go from opening the site to seeing their files in under one minute & no more than three actions on the site (press sign in, approve the connection, approve the signature).
- **SC-003**: After signing in from a link to a specific path, the visitor lands at that path every time.
- **SC-004**: The welcome view appears within 2 seconds of opening the site on a typical connection.
- **SC-005**: After a cancelled or failed sign-in, the visitor can complete sign-in on the next attempt without reloading the page.
- **SC-006**: 100% of published links to files that exist in the author’s latest published tree display the file in its folder, with no sign-in needed, within 3 seconds on a typical connection.
- **SC-007**: A published link opened by a visitor without a session needs zero actions to see the file.
- **SC-008**: A conglomeration view across an author’s devices (up to 10) appears within 3 seconds on a typical connection.

## Assumptions

- Browsing without signing in is limited to published links; paths in a visitor’s own tree still need a session.
- A conglomeration view spans only the linked author’s devices, not other authors’.
- A device id that is one of the author’s but has nothing published yet gets the “nothing published from this device” message, not a conglomeration view: the link names a real device, which may publish later.
- A published link names a place, not a version: it shows whatever is at that path in the device’s latest recorded Update.
- Only Updates the site has recorded (published from it or recorded with “Record Update”) can be shown; fetching an unknown author’s Updates from elsewhere is out of scope.
- The existing sign-in method (connecting an Ethereum wallet & signing a message) is reused unchanged; no new account types (email, passwords) are added.
- “First time” means any browser visit without a valid session, so returning visitors whose session ended see the same view.
- The explanation’s wording is drafted from the project’s README & can be edited later without changing the behavior.
- The welcome view & the published view match the site’s existing look (colors, fonts, logo) & reuse the existing file view, rather than introducing a new design.
- Taking a published file into one’s own tree (mounting or proxying it) from the published view is out of scope.
- The editor extension’s token flow stays as it is.
- Device ids are lowercase UUIDs, as the site already makes them: an Update naming any other device id is refused when recorded, so every recorded Update can be linked to.
