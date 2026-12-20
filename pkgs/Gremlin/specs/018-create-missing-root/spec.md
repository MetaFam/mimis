# Feature Specification: Create Missing Root

**Feature Branch**: `master`

**Created**: 2026-12-06

**Status**: Draft

**Input**: User description: "I am testing accessing the system with a previously unused account. After I connected my wallet, I got a message that I had no root spot & it stopped there. If the root Spot is missing, it should be created."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - A first sign-in opens an empty tree (Priority: P1)

Someone signs in with a wallet the system has never seen, while the server is already running and others have signed in since it started. Today the page stops with "No root Spot for 0x…". Instead, they land on `/`, which lists only the system's `Mïmis/` folder, and they can add folders and files straight away.

**Why this priority**: It is the request. Without it, nobody new can use the system once anyone else has signed in since the server last started.

**Independent Test**: Sign in as A, then, without restarting the server, sign in with a new wallet B. Check that B sees `/` with only `Mïmis/` and no error, and that B can add `/notes/`.

**Acceptance Scenarios**:

1. **Given** the server has served A since it started, **When** B signs in for the first time, **Then** B sees `/` listing only `Mïmis/`, with no error.
2. **Given** B has just signed in for the first time, **When** B adds a folder `notes` at `/`, **Then** `/notes/` appears in B's listing and not in A's.
3. **Given** B has just signed in for the first time, **When** B opens Publish, **Then** the dialog opens with no changes to publish rather than an error.
4. **Given** the server has just restarted, **When** a new user's first request is for something other than the listing, such as Publish or the moved-links notices, **Then** it succeeds as it would for a user who already had a root.

---

### User Story 2 - A user known only through their published work signs in (Priority: P1)

Since `/Mïmis/users/`, the system knows people whose published Updates it has received but who have never signed in here, so they have no tree on this server. When such a user signs in, they get an empty tree of their own, as a new user does. Their published files are still listed under `/Mïmis/users/<address>/`.

**Why this priority**: These users are already listed for everyone to see, and signing in is the next thing they will do. They meet the same stop as a new user.

**Independent Test**: Receive an Update from C, who has never signed in here. Sign in as C and check that `/` lists only `Mïmis/` with no error, and that `/Mïmis/users/<C>/` still shows C's published files.

**Acceptance Scenarios**:

1. **Given** C's published Update was received but C never signed in, **When** C signs in, **Then** C sees `/` listing only `Mïmis/`, with no error.
2. **Given** the same, **When** C opens `/Mïmis/users/<C>/`, **Then** it still shows C's latest published files.
3. **Given** C has signed in, **When** anyone lists C's devices or published Updates, **Then** they are as they were before C signed in.

---

### User Story 3 - Returning users keep their tree (Priority: P1)

A user who already has a root signs in again, from the same or another device. Their tree is unchanged, and no second root is made.

**Why this priority**: Making a root must never replace or split an existing tree.

**Independent Test**: As A, with `/docs/` in A's tree, sign out and sign in again, then check that `/` still lists `docs/` and that A still has one root.

**Acceptance Scenarios**:

1. **Given** A's tree holds `/docs/`, **When** A signs in again, **Then** `/` lists `docs/` as before.
2. **Given** A has a root, **When** A's first requests after sign-in arrive together, **Then** A still has exactly one root.

---

### Edge Cases

- Several requests from a new user arrive at once, as when the page first loads its listing, notices and pending changes together: exactly one root is made, and every request sees it.
- The server restarts between a user's sign-ins: the user's root is found, not made again.
- Two different new users sign in at the same moment: each gets their own root, and neither sees the other's.
- A signed-out visitor opens a published link or `/Mïmis/users/`: no root is made, and nothing is written for them.
- A request arrives with an expired session: it is refused as today, and no root is made.
- Making the root fails, for example the graph is unreachable: the user sees that their files couldn't be opened, as with any other failure, rather than "No root Spot". The next request tries again.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The first time a signed-in user's request needs their tree, the system MUST make the user's root, empty, if they have none.
- **FR-002**: Whether a user has a root MUST be decided per user, so that one user's sign-in never excuses another's root from being made.
- **FR-003**: Every request that reads or changes the signed-in user's own tree MUST be served from their root, including the listing, search, versions, adding and moving, renaming, ranking, the moved-links notices, and Publish.
- **FR-004**: A user who already has a root MUST keep it unchanged; the system MUST NOT make a second root for them, even when their first requests arrive together.
- **FR-005**: A user the system knows only through their received published Updates MUST get a root on their first sign-in, as a new user does, and their recorded devices and published Updates MUST be unchanged.
- **FR-006**: The system MUST NOT make a root for a request without a session.
- **FR-007**: "No root Spot" MUST NOT reach the user: a failure to make a root MUST show as the ordinary failure to open their files, and a later request MUST try again.

### Key Entities

- **User**: a person identified by their wallet address. Known to the system once they sign in or once their published Update is received.
- **Root**: the top folder of a user's own tree, `/` when they are signed in. Each user has exactly one, made when first needed.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: In 100% of first sign-ins, whether the wallet is new or known only through published work, and however many users signed in before, the user reaches their empty `/` without an error.
- **SC-002**: A new user's first page shows within 2 seconds of connecting their wallet, as for a returning user.
- **SC-003**: After any number of simultaneous first requests from one user, that user has exactly one root.
- **SC-004**: A returning user's tree is identical before and after sign-in in 100% of cases.

## Assumptions

- The message was "No root Spot for 0x…", which today appears whenever a new user signs in after anyone else has since the server started, because the check that a root exists is recorded once for the whole server rather than per user.
- A new user's `/` shows the system's `Mïmis/` folder, as every user's does since spec 017; it is not part of their tree.
- Making a root is invisible to the user: there is no welcome step, prompt or confirmation.
- Signing in already records the user and their device; this feature only ensures the root.
- Removing a user's root, or users without one, is out of scope.
