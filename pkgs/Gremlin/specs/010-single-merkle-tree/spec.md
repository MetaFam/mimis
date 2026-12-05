# Feature Specification: Reach Content Through Its Spot, in a Single Merkle Tree

**Feature Branch**: `010-single-merkle-tree`

**Created**: 2026-12-05

**Status**: Draft

**Input**: User description: "I want to significantly change the structure used to communicate updates. Rather than separate Merkle search trees for Spots and Content, I want to include Content nodes that are to be included through their associated Spots, so there is a single Merkle tree."

## Clarifications

### Session 2026-12-05

- Q: Must readers keep accepting Updates published with two indexes, and can a device's chain continue from one? → A: No. It's a clean break: the database is reset, old Updates aren't read, and each device starts again at sequence 1 (FR-013).
- Q: How can a received Update altered in a signed part be told apart, when signature recovery always yields some address? → A: The signed information includes the expected author's address. An Update is valid only if the address recovered from its signature equals its signed `author` (FR-002, FR-012).
- Q: When a proxy's target Content gets a new version, what must a rebuild show? → A: Rebuilding follows proxies into their creators' trees and shows each target's current version, loading as few of the creator's blocks as the lookup needs (FR-009, FR-015).
- Q: How is SC-005's performance target measured? → A: Against the existing publish performance bound: under 30 seconds, not a comparison with a two-index baseline (SC-005).
- Q: Must SC-004 be one combined test tree? → A: No. The rebuild tests together meet it: every kind of change is covered by at least one multi-Update test that rebuilds to exactly the browsed tree (SC-004).

## Context

Today an Update carries two indexes: `spots` (Spot uuid → Spot version) and `contents` (Content uuid → Content version). A Spot's `contains` entries already link each child Spot's version by address, so a new Spot is reached through its parent. A Spot's `contents` entries, though, name each Content by uuid alone, so every published Content version needs its own entry in the `contents` index for a reader to find it (003 FR-022), and a Spot's version isn't the root of a tree that includes its files.

This feature makes a Spot's `contents` entries link the Content's version by address, the same way `contains` entries link a child Spot's. A Content is then reached through the Spot that holds it, the `contents` index goes away, and each Update has a single Merkle tree: one index, whose entries, and everything they link, cover every version the Update publishes.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Publish a file change through its Spot (Priority: P1)

A user replaces the data of `/icon/hat/top` and publishes. The Update publishes a new version of `top`'s Content and a new version of the `top` Spot whose `contents` entry for that Content links the new Content version. The Update has one index, with an entry for `top`. Nothing else is versioned: `/`, `icon`, and `hat` are untouched.

**Why this priority**: It's the core of the change. Every other story depends on a Content's version being reachable from its Spot's version.

**Independent Test**: Publish a tree, change one file's data, publish again, and verify the second Update has a single index with exactly one entry (the file's Spot), that the Spot's version links the new Content version, and that a tree rebuilt from the latest Update matches the browsed tree.

**Acceptance Scenarios**:

1. **Given** a published file `/icon/hat/top` holding Content `C₁`, **When** its data is replaced and the change is published, **Then** the Update holds a new version of `C₁`, a new version of `top` listing only `C₁`'s `contents` entry with its link to that new version, and one index entry, for `top`.
2. **Given** a new file `/icon/hat/fedora` dropped into published `hat`, **When** it is published, **Then** `hat` gets a new version whose `contains` entry links `fedora`'s first version, `fedora`'s version links its Content's first version, and the index has one entry, for `hat`.
3. **Given** a user's first publish, **When** it completes, **Then** the index has exactly one entry, for the root, and every Spot and Content version in the Update is reachable from the root's version by following links.
4. **Given** any published Update, **When** it is inspected, **Then** it has no Content index, and its signature covers its single index.

---

### User Story 2 - Rebuild a published tree from one Merkle tree (Priority: P1)

Anyone holding a device's latest Update address rebuilds the user's tree, including every file's versions, using only Spot lookups: a Spot's latest version comes from the index, and each Content's latest version comes from the Spot's current `contents` entry for it.

**Why this priority**: Publishing is only useful if others can read what was published. The rebuilt tree must stay identical to what the user browses.

**Independent Test**: Publish a known test tree across several Updates that add, replace, rank, and remove files, then rebuild from the latest Update's address and compare with the browsed tree.

**Acceptance Scenarios**:

1. **Given** a tree published across five Updates mixing additions, data replacements, re-rankings, and removals of files, **When** it is rebuilt from the latest Update's address, **Then** it matches the browsed tree exactly, including each file's versions and ranking.
2. **Given** a published Spot version, **When** everything it links is fetched, following `previous` too, **Then** it includes, for every Content the Spot held when that version was written, the Content's version at that time and that version's data.
3. **Given** a Content removed from its Spot, **When** the tree is rebuilt, **Then** the Content no longer appears, and no Content version was published for the removal.

---

### User Story 3 - Keep ranking, versions, and proxies working (Priority: P2)

Re-ranking a Spot's Contents and keeping a file's earlier versions behave as they did before this change. A proxy of another user's Content now shows that Content's current version when the tree is rebuilt.

**Why this priority**: Ranking and versions are existing behaviors (specs 004 and 005) that must survive the format change. Resolving proxies is new, but it builds on rebuilding (US2).

**Independent Test**: Re-rank two Contents, replace a file's data twice, and add a proxy of another user's Content; publish; and verify the rebuilt tree shows the same order, version history, and proxied Content as the browsed tree.

**Acceptance Scenarios**:

1. **Given** a Spot with Contents `A`, `B`, `C`, **When** `C` is moved before `A` and published, **Then** only the moved entries are republished, each still linking its Content's current version, and no Content gets a new version.
2. **Given** a Content whose data has been replaced twice across two Updates, **When** the tree is rebuilt, **Then** both earlier versions are listed, as before.
3. **Given** a proxy Content mounting another user's Content, **When** the other user publishes a new version of that Content and the proxy's tree is rebuilt with that user's latest Update, **Then** the proxy shows the new version, without the proxy's publisher republishing anything.
4. **Given** a proxy whose target is in a creator's tree of 10,000 Spots, **When** it is resolved, **Then** only the creator's Updates, the index nodes on the path to the target's holding Spot, that Spot's versions, and the target Content's versions are loaded.
5. **Given** a proxy whose target Content has since moved to another Spot in its creator's tree, **When** it is resolved, **Then** it still shows the target's current version, found by searching the creator's tree.

---

### User Story 4 - Record received Updates in the new format (Priority: P3)

A received Update in the new format is checked and recorded under its author and device, as received Updates are today.

**Why this priority**: Recording others' Updates is unchanged in purpose; only the shape of what's signed changes.

**Independent Test**: Receive an Update with a single index signed by `0xA11…` and verify it is recorded under that User and Device. Then verify that one whose shape is wrong, or whose signed parts were altered, is rejected.

**Acceptance Scenarios**:

1. **Given** an Update with a single index signed by `0xA11…`, **When** it is received, **Then** it is recorded under `0xA11…` and its device.
2. **Given** an Update whose signed fields don't match the new shape, **When** it is received, **Then** it is rejected as malformed and nothing is recorded.
3. **Given** an Update signed by `0xA11…`, **When** its `author`, `sequence`, or `spots` is changed and it is received, **Then** its signature recovers an address other than its `author`, so it is rejected as malformed and nothing is recorded.

---

### Edge Cases

- A Content whose data changes while its Spot has no other change: the Spot still gets a new version, listing only that Content's entry, now linking the new Content version.
- A ranking change (`after`) with no data change: the republished entry links the Content's current, already-published version, and no Content version is written.
- A Content and its Spot are both new: neither gets an index entry. The Content is reached through the Spot, and the Spot through its parent's `contains` entry.
- A Content version split into a chain because it's too large for one block: the Spot's entry links the chain's last version.
- A Spot split into a chain because many of its Contents changed: only the last version is indexed, and readers fold the chain to find each Content's latest link.
- A Content held by more than one Spot (not created by the app today, but not forbidden): every holding Spot in the publisher's tree republishes its entry for that Content.
- A Content with a second holding Spot that isn't staged: that Spot is brought into the Update with only its entry for the Content (FR-004, FR-010).
- A proxy whose target is in the publisher's own tree, and one whose target is in another user's tree: both resolve to the target Content's latest version.
- A proxy whose creator's latest Update isn't known to the rebuild: it is left unresolved and listed by its target, as before this change.
- A proxy whose target is itself a proxy is followed in turn. A chain of proxies that returns to one already followed is left unresolved rather than followed forever.
- A proxy whose target no longer exists in the creator's tree is left unresolved.
- A user's first Update still marks exactly one root, and that root is the index's only entry.
- An Update that changes nothing in any Spot or Content still isn't published (003 FR-019).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each Update MUST carry a single index from Spot uuid to Spot version, and MUST NOT carry a Content index. This replaces the `spots` and `contents` pair of 003 FR-005.
- **FR-002**: Each Update MUST carry its `author`, the publishing account's address. The signature MUST cover the author, device, sequence, single index, and previous Update, and MUST NOT cover a Content index. This replaces 003 FR-006.
- **FR-003**: Each `contents` entry in a Spot version MUST link the Content's version at the time the entry was written, by address, alongside the existing uuid, type, and ranking (`after`). This mirrors how `contains` entries link child Spot versions.
- **FR-004**: Publishing a new version of a Content MUST publish a new version of every Spot holding it in the publisher's tree, republishing that Spot's `contents` entry for the Content with a link to the new version. Other entries of that Spot MUST NOT be republished because of it.
- **FR-005**: The index MUST have an entry for the newest version in the Update of each Spot published before (003 FR-021), including Spots versioned only because one of their Contents changed (FR-004), plus the root in the user's first Update (003 FR-028). New Spots and every Content MUST be reached by links and MUST NOT get index entries.
- **FR-006**: Every Spot and Content version an Update publishes MUST be reachable by following links from the Update, through its index, so that fetching everything an Update links fetches every version it publishes and the data those versions name.
- **FR-007**: A republished `contents` entry, for a ranking change or any other reason, MUST link the Content's current published version, or its new version when the same Update publishes one.
- **FR-008**: A reader MUST find a Content's latest version from its holding Spot's current `contents` entry: the Spot's latest version comes from the index (or the link that reached it), and folding the Spot's versions gives the latest entry for the Content. Content versions' `previous` links MUST still give the Content's full version history.
- **FR-009**: Each proxy's published mount MUST name, besides its target Content and creator, the uuid of the Spot holding that target when the mount was written. Rebuilding a tree MUST resolve each proxy to its target's current version in the creator's tree, given that creator's latest Update. It finds the holding Spot through the creator's index, and reads the Content through that Spot's entry (FR-008). If that Spot no longer holds the target, it MUST search the creator's tree for it.
- **FR-015**: Resolving a proxy MUST load only the blocks its lookup needs: the creator's Updates, the index nodes on the path to the holding Spot's uuid, that Spot's versions, and the target Content's versions. It MUST NOT rebuild the creator's whole tree, except in FR-009's fallback.
- **FR-010**: Publishing a new version of a Content MUST include, in the same Update, each holding Spot's entry for it, even when no holding Spot is staged other than the one through which the Content's change was staged. The entry is what makes the new version reachable.
- **FR-011**: Rebuilding a user's tree from their latest Update's address MUST match what they browse, as 003 FR-018 requires, including each file's versions (004), ranking (004), mounted links (005), and proxies.
- **FR-012**: Received Updates MUST be validated against the new shape. An Update MUST be rejected as malformed if it is missing a signed field, carries a field this format doesn't define, or has a signature that recovers to an address other than its `author`. Because the author is signed, altering any signed part makes the recovered address differ, so the alteration is detected from the Update alone.
- **FR-013**: This change MUST be a clean break: readers MUST accept only the single-index shape, and an Update with a Content index MUST be rejected as malformed (FR-012). Updates published before this change aren't read or migrated. The local database is reset, so every device starts again at sequence 1 and its first Update republishes its user's tree.
- **FR-014**: Publishing MUST NOT change any listing (003 FR-013), and a cancelled or failed publish MUST leave every pending change pending (003 FR-014).

### Key Entities

- **Update**: One signed publish from one device: author, device, sequence, previous Update, a single index of Spot versions, signature, creation time, and optional comment. It no longer carries a Content index. Its author is stated in the Update and confirmed by the signature, rather than derived from the signature alone.
- **Index**: The Update's single Merkle search tree from Spot uuid to that Spot's newest version in the Update. It's where the Update meets the already-published graph.
- **Spot version**: As before (003, 004, 005), except each `contents` entry also links the Content's version by address. A Spot version is therefore the root of a Merkle tree covering its files' versions at the time it was written.
- **Content version**: uuid, previous version, `blobs`, and, for a proxy, `mounts`. Each mount now also names its target's holding Spot (FR-009). It is reached through its holding Spot's entry instead of through a Content index.
- **Proxy**: A Content with no data of its own that shows another Content, possibly another user's. It names its target Content, the Spot holding the target, and the target's creator when that's another user.
- **Holding Spot**: The Spot whose `contents` entry names a Content. A change to a Content is published through its holding Spot.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of Updates published after this change have exactly one index and no Content index.
- **SC-002**: For 100% of Updates, fetching everything reachable from the Update fetches every Spot and Content version it publishes, with none needing a separate lookup.
- **SC-003**: An Update changing one file's data in a tree of 10,000 published Spots publishes exactly one Content version, one Spot version, and one index entry.
- **SC-004**: Every kind of change (additions, data replacements, re-rankings, removals, mounted links, and proxies) is covered by at least one test tree published across several Updates. Each such tree, rebuilt only from the latest Update's address, matches the browsed tree exactly.
- **SC-005**: Publishing 1,000 pending Spots and Contents takes under 30 seconds, not counting the time spent waiting for the user to sign, as it did with two indexes.
- **SC-006**: 100% of received Updates that were altered in a signed part, have a Content index, or carry a field the format doesn't define are rejected, and nothing is recorded.

## Assumptions

- Each Content is held by exactly one Spot in practice: the app creates a Content only under the Spot a file is dropped on. FR-004 covers several holders so the format doesn't depend on that.
- A Content rarely moves between Spots, so the holding Spot a proxy names is usually still right, and FR-009's search of the creator's whole tree is rare.
- Whoever asks for a rebuild supplies each creator's latest Update address. Finding those addresses (from received Updates, or the on-chain registry) is out of scope.
- The index stays atproto's MST, version 3, keyed by Spot uuid, and its name in the Update is a planning concern.
- The cost of FR-004 (one extra Spot version per changed Content, carrying a single entry) is accepted in exchange for dropping the Content index and making every version reachable from the Update.
- Encoding rules (block size, version chains, entry order, tombstones, replacement) are unchanged from 003.
- The local graph's structure (User −WRITES→ Spot −AS→ Content −IS→ Blob) is unchanged; only what is published, and how readers find it, changes.
- On-chain registration and peer announcement of Updates remain out of scope, as in 003.
- The user resets the database before this change ships. Backward compatibility, migration, and keeping published chains going are out of scope.
