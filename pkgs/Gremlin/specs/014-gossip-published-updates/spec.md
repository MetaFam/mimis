# Feature Specification: Gossip Published Updates Between Peers

**Feature Branch**: `014-gossip-published-updates`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "allow broadcast of the most recent published version of the database via libp2p gossipsub & allow for the collection from gossipsub to be saved in the appropriate place in the users graph according to the username and device id."

## Clarifications

### Session 2026-12-20

- Q: Which peers join gossipsub to announce and collect Updates? → A: An always-on, server-side peer for each Mïmis deployment, running beside its graph and storage node. Publishing announces through it, and it collects into that deployment's graph. Browsers don't join the channel.
- Q: Which devices' latest Updates does each peer re-announce? → A: Only those of devices that publish through its own deployment. A peer that joins asks the peers it connects to, once, for the latest Update of every device they have recorded, and verifies each reply like an announcement (FR-015).
- Q: Which authors does a peer accept Updates from? → A: Any validly signed author, except addresses on the deployment operator's blocklist, and, for authors new to the graph, a passing Human Passport score (FR-016, FR-017).
- Q: Does a peer keep its own copy of the Updates it collects? → A: No. It records them only, and published views fetch their blocks on demand from wherever they're served (FR-018).
- Q: How are authors new to a peer's graph evaluated? → A: By Human Passport, read from its Stamps API. A new author is recorded only when their Passport score passes the deployment's scorer threshold (20 by default). This replaces the hourly cap of 20 new authors (FR-017).
- Q: How does the Passport check fit Principle I's rule against assuming a trusted central server? → A: The constitution is amended (1.1.0): a deployment may consult an operator-chosen identity attester to gate new authors, provided its failure only defers admission and never blocks publishing, reading, verifying, or already-admitted authors (FR-017).
- Q: On the public site, which Kubo stores and announces a user's Updates? → A: Both. The site's own Kubo stores and announces each Update as a reliable mirror, and when the publisher's browser uses a local Kubo, the browser also pins the Update there and announces it from there (FR-002). Users' file data stays on their local Kubo or Filecoin, as before.

## Context

A device's published state is named by the address of its latest signed Update (003, 010). Today that address only travels by hand: someone copies it and pastes it into "Record Update", which verifies it and records it under `Users` → `User` (author's Ethereum address) → `Device` (device id) → `Updates`. Published links and conglomeration views (011) are rebuilt from the latest Update recorded for a device, so an author nobody has pasted in yet is invisible.

This feature puts those addresses on a shared peer-to-peer broadcast channel. Each Mïmis deployment runs one always-on peer beside its graph and storage node. Here a deployment's peer means its Kubo node, which carries the channel, together with the `mimis-peer` process that collects; the site announces through the same Kubo. That peer announces the latest Update of each device that publishes through the deployment, and collects announcements from every other peer, verifying them and recording them in the same place "Record Update" does. Browsers never join the channel; they see its effects through the graph. Nobody has to be told an address for an author's published tree to show up.

"Username" in the request is read as the author's Ethereum address, which is the only user identity Mïmis has (Constitution Principle I). The device id is the one the Update signs.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Others see my publish without being told (Priority: P1)

An author publishes through one Mïmis deployment. Without copying or sending anything, a second person using another deployment can open the author's published link (`mïmis://<address>@<device>/…`) and see the tree the author just published.

**Why this priority**: It's the whole point: publishing becomes sharing. Broadcasting without collecting, or the reverse, delivers nothing on its own, so this story covers one announcement end to end.

**Independent Test**: Run two deployments, A and B, each with its own peer and graph. Publish `/docs/a.txt` through A as `0xA11…`, device `D1`. Within the target time, peer B has the Update recorded under `User` `0xA11…` → `Device` `D1` → `Updates`, and B's published link for `/docs/a.txt` shows the file.

**Acceptance Scenarios**:

1. **Given** the peers of deployments A and B are both running and connected, **When** `0xA11…` publishes Update sequence 1 from `D1` through A, **Then** A's peer announces its address, and B records it under `0xA11…` → `D1` with its sequence and address, creating the `User` and `Device` if B had neither.
2. **Given** B has recorded `D1`'s sequence 1, **When** `D1` publishes sequence 2, **Then** B records sequence 2, and B's published view of `D1` shows sequence 2's tree.
3. **Given** the announcement reaches B, **When** B records it, **Then** no listing in any of B's own users' working trees changes, and nothing from `0xA11…`'s tree is merged into them.
4. **Given** `0xA11…` publishes through A while A's peer is down or no other peer is reachable, **When** the publish completes, **Then** it succeeds exactly as it does today, and the announcement is not reported as a failure of the publish.

---

### User Story 2 - Peers that join later catch up (Priority: P2)

The broadcast channel keeps no history, so a peer that was offline when an author published would never hear of it. So a peer that joins asks the peers it connects to, once, for the latest Update of every device they have recorded, including ones they collected, and each peer also re-announces the latest Update of each device that published through its own deployment at a regular interval. A peer that starts later still collects what the network knows, even for authors whose own deployment is down.

**Why this priority**: Without it, only peers online at the instant of a publish ever learn about it, which for a small network means almost nobody. It depends on Story 1's announcement and collection.

**Independent Test**: Publish through A while B is stopped, and let a third deployment C collect it. Stop A, then start B. B's catch-up from C records A's latest Update without A being reachable.

**Acceptance Scenarios**:

1. **Given** `D1` published sequence 5 through A while B was offline, **When** B comes online and connects to A, **Then** B's catch-up request to A returns sequence 5, and B records it.
2. **Given** C has collected `D1`'s sequence 5 and A is down, **When** B joins and connects to C, **Then** C's catch-up reply includes `D1`'s sequence 5, and B records it.
3. **Given** a catch-up reply naming an Update that fails verification, **When** B processes it, **Then** that entry is discarded as a bad announcement would be (FR-008), and the reply's other entries are still processed.
4. **Given** a peer re-announces an Update B already recorded, **When** B receives it, **Then** B records nothing new and does not fetch the Update again.
5. **Given** a device's announcements of sequence 5 and then 4 arrive at B in that order, **When** B processes them, **Then** both are recorded, and sequence 5 stays the device's latest.
6. **Given** A's graph holds several Updates from each device that published through A, plus Updates collected from elsewhere, **When** A's peer re-announces, **Then** it announces only the latest Update of each device that published through A.

---

### User Story 3 - Forged and broken announcements change nothing (Priority: P2)

Anyone can put anything on the broadcast channel. A peer collecting from it records an Update only if the Update itself is well formed and its signature recovers to the author it names, so a forged, altered, unreachable, or junk announcement never puts anything under a user or device.

**Why this priority**: Collection writes to the graph on the say-so of strangers. Without verification, the channel lets anyone attribute content to anyone, which breaks Principle I.

**Independent Test**: From a third peer, announce (a) an address that isn't an Update, (b) an Update whose signed sequence was altered, (c) an address nobody serves, (d) a message that isn't an announcement at all. Verify B records none of them and stays responsive.

**Acceptance Scenarios**:

1. **Given** an announcement naming an Update whose recovered signer differs from its signed author, **When** B receives it, **Then** B records nothing.
2. **Given** an announcement whose stated author or device disagrees with the Update it names, **When** B verifies it, **Then** the Update is recorded under the author and device the Update itself signs, never under those the announcement claims, or rejected if it is invalid.
3. **Given** an announcement naming an address that can't be fetched within the fetch time limit, **When** B gives up, **Then** nothing is recorded, and a later announcement of the same address is tried again.
4. **Given** a malformed message or one over the size limit, **When** B receives it, **Then** B discards it without fetching anything.
5. **Given** one peer floods the channel with announcements, **When** B receives them, **Then** B processes at most the per-peer rate limit from that peer and keeps collecting from others.
6. **Given** B's operator has blocked `0xBAD…`, **When** a valid Update signed by `0xBAD…` is announced, **Then** B records nothing for it and leaves it out of its catch-up replies.
7. **Given** `0xNEW…` is new to B's graph and their Human Passport score is below B's threshold, **When** a valid Update from them arrives, **Then** B doesn't record it, while Updates from authors B already knows keep being recorded.
8. **Given** `0xNEW…`'s score later passes, **When** their Update is announced again after B's recheck interval, **Then** B records it and keeps the passing result until it expires.
9. **Given** a flood of valid Updates from 1,000 fresh keys, **When** B receives them, **Then** B spends no more than its Passport lookup budget on them, and records none whose score doesn't pass.

---

### User Story 4 - See what the network has brought in (Priority: P3)

A signed-in user can see that collection is working: whether their deployment's peer is connected to the broadcast channel, how many peers it hears, and the most recently collected Updates, each with its author, device, sequence, and when it arrived. From any of them they can open that device's published view.

**Why this priority**: It's how a user confirms their publish went out and finds authors they didn't know about, but Stories 1–3 work without it.

**Independent Test**: With B collecting Updates from A, open B's network status and verify it shows connected, at least one peer, and A's latest Update with author, device, and sequence, linking to its published view.

**Acceptance Scenarios**:

1. **Given** B has collected Updates, **When** the user opens network status, **Then** they see the newest collected Updates first, each with author, device, sequence, and arrival time, and choosing one opens its published view.
2. **Given** the user just published, **When** they open network status, **Then** they see that the Update was announced and how many peers the channel had at that moment.
3. **Given** the deployment's peer is down or can't join the channel, **When** the user opens network status, **Then** it says plainly that the peer is offline, and publishing still works.

---

### Edge Cases

- The same Update arrives from several peers at once: it is fetched and recorded once.
- Two devices of the same author announce at the same time: each is recorded under its own `Device`.
- An announcement arrives for an author or device the peer has never seen: the `User` and `Device` are created, as "Record Update" does.
- An author's device publishes through two deployments: both peers may announce the same Update, and the duplicate is ignored by every collector.
- A peer announces an Update the network already knows but with an altered comment or creation time: the signature still verifies, and it's treated as the Update already recorded (003 FR-026).
- An announcement names an older Update than the device's latest one a collector holds: it is recorded if new, and doesn't change which Update is latest.
- The channel is reachable but the storage nodes holding an Update aren't: the announcement is dropped after the fetch limit and retried when announced again.
- A collector's graph is unreachable: announcements are dropped, not queued without bound, and collection resumes when the graph returns.
- An author is blocked after B has already recorded their Updates: those records stay, as contributions are never destroyed (Principle I), but nothing new from them is recorded or included in B's catch-up replies. Unblocking resumes collection with the next announcement.
- Authors who publish through the deployment itself are never checked against Human Passport by their own deployment.
- Human Passport is unreachable or the lookup budget is spent: Updates from new authors are dropped unrecorded, to be retried on a later announcement, and authors already in the graph keep being recorded.
- A known author's Passport expires or drops below the threshold: they stay known, and their Updates keep being recorded. Only entry into the graph is gated.
- A collected author's blocks are no longer served by any reachable node: the Update stays recorded, and that author's published view says plainly that their published tree can't be fetched right now, rather than showing an error code.
- The broadcast channel's name changes between app versions: peers on different names don't hear each other, and that's an accepted break, not corruption.
- The deployment's peer restarts: it rebuilds the set of devices to re-announce from its graph, so nothing has to be published again for re-announcing to resume.
- An Update is published while the deployment's peer is down: the peer announces that device's latest Update once it is back, through re-announcing.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Each Mïmis deployment MUST run one always-on peer, beside its graph and storage node, that stays joined to one shared, public Mïmis broadcast channel. Browsers MUST NOT need to join the channel.
- **FR-002**: When a publish completes (003 FR-012), the deployment's peer MUST announce the new Update's address on the channel. When the publisher's browser uses a local Kubo, the browser MUST also pin the Update on that node, with everything it links, and then announce it from there. A failed or missing announcement, from either node, MUST NOT fail or undo the publish.
- **FR-003**: An announcement MUST carry the Update's address and, as unverified hints, its author's address, device id, and sequence, and nothing else. It MUST be small enough for a single channel message, at most 1 KiB.
- **FR-004**: Each peer MUST re-announce the latest Update of every device that has published through its deployment, as its graph records them, at a fixed interval of at most 5 minutes. It MUST NOT re-announce devices it only collected.
- **FR-005**: Each peer MUST collect announcements from the channel: fetch the Update by address, verify it as "Record Update" does (010 FR-002, FR-012), and record it under `Users` → `User` (the Update's signed author) → `Device` (its signed device id) → `Updates`, with its sequence and address, creating the `User` and `Device` when missing.
- **FR-006**: The author and device an Update is recorded under MUST come from the verified Update alone. Hints in the announcement MAY be used to skip work (such as an Update already recorded) but MUST NOT decide where anything is recorded.
- **FR-007**: An Update already recorded MUST NOT be fetched or recorded again. Copies differing only in unsigned fields are the same Update (003 FR-026).
- **FR-008**: An announcement MUST be discarded without being recorded when it is malformed, over the size limit, names something that isn't a valid Update, names an Update whose signature doesn't recover its signed author, or can't be fetched within 30 seconds. A discarded address MUST be tried again if announced again later.
- **FR-009**: Collection MUST limit how many announcements it processes from any one peer, at most 10 a minute, and how many fetches run at once, at most 8, so one peer can't exhaust another's storage, graph, or network.
- **FR-010**: Recording a collected Update MUST NOT change any working tree or merge the collected tree into the browsable graph (003 FR-025). It MUST make the Update available to published links and conglomeration views (011 FR-011, FR-021), so a device's latest recorded sequence is what they show.
- **FR-011**: Recording older sequences after newer ones MUST NOT change which Update is a device's latest.
- **FR-012**: The system MUST show signed-in users the channel status (online or offline and the number of peers), whether and when each of their own Updates was announced, and the most recently collected Updates with author, device, sequence, and arrival time, each linking to its published view.
- **FR-013**: The app MUST keep working when the deployment's peer is down or can't join the channel: browsing, editing, publishing, and "Record Update" behave as they do today, and the status says the peer is offline.
- **FR-015**: When a peer joins the channel, it MUST ask each peer it connects to, once, for the latest Update address of every device that peer has recorded, and each peer MUST answer such requests. A peer MUST walk at most one reply from each responder per catch-up, and at most 10,000 entries from each reply. Every address in a reply MUST be verified, deduplicated, and checked against the blocklist and Human Passport like an announcement (FR-005 to FR-008, FR-016, FR-017), but is exempt from FR-009's per-peer announcement limit, so a large reply still meets SC-002. Answering MUST be limited per requesting peer, at most one full reply a minute.
- **FR-016**: The deployment operator MUST be able to block and unblock author addresses. A peer MUST NOT record Updates from a blocked author, and MUST leave blocked authors out of its catch-up replies. Blocking MUST NOT delete what was already recorded.
- **FR-017**: An author is new to a peer's graph when the graph has no recorded Updates of theirs, whether or not a `User` exists for them (for example from signing in, or from being blocked and unblocked). A peer MUST record an Update from an author new to its graph only when that author's Human Passport score meets the deployment's scorer threshold. Authors who publish through its own deployment are exempt. A passing result MUST be kept until its expiration. A failing or missing result MUST NOT be looked up again for that author for 24 hours. Lookups MUST stay within a per-hour budget the operator sets, so fresh keys can't exhaust the deployment's Passport quota. An Update dropped by this check MUST be recorded if announced again once the author passes.
- **FR-018**: A peer MUST NOT keep its own copy of collected Updates or the versions they link: it records each Update's author, device, sequence, and address only, and published views fetch blocks on demand. When those blocks can't be fetched, the published view MUST say so plainly (011 FR-016).
- **FR-014**: Only Update addresses MUST ever be sent on the channel: no session data, unpublished changes, or anything not already public.

### Key Entities

- **Broadcast channel**: The one public, peer-to-peer topic every Mïmis peer joins. It holds no history; peers that aren't listening miss what's sent.
- **Announcement**: A message on the channel naming one Update's address, with unverified hints of its author, device, and sequence.
- **Peer**: A deployment's presence on the channel: its Kubo node, which carries gossipsub, plus the always-on `mimis-peer` process that collects into the deployment's graph, re-announces, and answers catch-up. The site announces new publishes through the same Kubo node.
- **Collected Update**: An Update recorded because of an announcement, under its verified author's `User` and its `Device`, exactly like one recorded through "Record Update", plus the time it arrived.
- **Catch-up request**: A joining peer's one-time request to a connected peer for the latest Update address of every device that peer has recorded. The reply is treated as a batch of announcements.
- **Blocklist**: The deployment operator's list of author addresses its peer won't record or pass on in catch-up replies.
- **Passport check**: The deployment's lookup of a new author's Human Passport score against its scorer's threshold, kept on the author until it expires (if passing) or for 24 hours (if not).
- **Device's latest Update**: The recorded Update with the highest sequence for a device, which published views rebuild from.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: When two peers are online and connected, a published Update is recorded by the other peer within 30 seconds in at least 95% of trials.
- **SC-002**: A peer that comes online after a publish records that device's latest Update within 60 seconds of connecting to any peer that has recorded it, in at least 95% of trials, even when the author's own deployment is down.
- **SC-003**: Across a test set of forged, altered, unreachable, malformed, and oversized announcements, 100% are discarded and none is recorded under any user or device.
- **SC-004**: An Update announced by many peers or many times is recorded exactly once.
- **SC-005**: Publishing takes no longer, as the user sees it, than it does without broadcasting, whether or not any peer is reachable.
- **SC-008**: A blocked author's valid Updates are recorded 0 times. A flood of valid Updates from 1,000 fresh keys without passing Passports adds 0 authors to a graph and uses no more than one hour's lookup budget.
- **SC-006**: A peer receiving a flood of 1,000 announcements a minute from one source keeps recording genuine Updates from other peers within SC-001's time.
- **SC-007**: A person who has never been sent an address can open a newly published author's link and see their tree, in a two-peer demonstration, without pasting anything.

## Assumptions

- The broadcast channel is libp2p gossipsub, as the request names. Peers run server-side, beside each deployment's graph and storage node; the plan decides how (for example, through the storage node's own pubsub) and how peers find each other.
- "Username" means the author's Ethereum address. There is no other name for a user, and none is added here.
- "The appropriate place in the user's graph" is where "Record Update" already records: `Users` → `User` (address) → `Device` (device id) → `Updates`. Importing a collected tree into the browsable graph or merging trees stays out of scope, as in 003 and 011.
- "The most recent published version of the database" means each device's latest Update address. Only addresses travel on the channel; Updates and their versions are fetched from public storage as today, and collectors don't replicate them, so an author's published tree stays available only while some node serves it.
- Every peer collects every author it hears except those its operator blocks and new authors without a passing Human Passport score. Per-user following or muting, and shared blocklists between deployments, are out of scope.
- Discovering authors on-chain (granite's registry) is out of scope; the channel is the only discovery added here.
- Peers don't re-announce devices they only collected; the network's memory of them travels through catch-up replies instead.
- Human Passport's Stamps API, run by Human Tech, is a dependency. Each deployment's operator supplies their own API key and scorer, and so chooses the threshold. Reading scores from Passport's onchain decoder is a possible later addition.
- Limits (1 KiB message, 5-minute re-announce, 10 announcements a minute per peer, 30-second fetch, Passport threshold 20, 24-hour recheck, 10,000 catch-up entries) are starting values the plan may tune without changing behavior.
