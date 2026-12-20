# Trust & Resilience Requirements Quality Checklist: Gossip Published Updates Between Peers

**Purpose**: Test whether the requirements for accepting input from strangers on a public channel, and for staying useful when peers, Kubo, or the graph fail, are complete, clear, consistent, and measurable before tasks are written.

**Created**: 2026-12-20

**Feature**: [spec.md](../spec.md) · [plan.md](../plan.md) · [research.md](../research.md) · [contracts/messages.md](../contracts/messages.md) · [contracts/operations.md](../contracts/operations.md)

**Depth**: Standard · **Audience**: Reviewer of the spec and plan, before `/speckit-tasks` · **Focus**: Adversarial peers and abuse limits; attribution; failure and recovery; operator controls

**Related**: [requirements.md](requirements.md) covers general spec quality. Signature validity itself is covered by 003's and 010's checklists and isn't repeated here.

## Requirement Completeness

- [ ] CHK001 Does the spec state a threat model for the channel, naming who is untrusted (any peer, any announcer, any catch-up responder) and what each could try (forgery, flooding, cap exhaustion, censorship)? [Gap, Constitution I]
- [x] CHK002 Is there a limit on how many entries one catch-up reply may make a peer fetch? FR-015 exempts replies from FR-009, so a hostile index of a million bogus CIDs would tie up the fetch queue for hours. [Gap, Spec §FR-015, Research R5] — Resolved: FR-015 caps one reply per responder per catch-up and 10,000 entries per reply.
- [ ] CHK003 Are requirements defined for when several peers answer one catch-up with different indexes: are all walked, in what order, and under what combined bound? [Gap, Spec §FR-015]
- [x] CHK004 Is the spec's response to new-author cap exhaustion defined? Twenty junk authors an hour would keep every genuine new author out indefinitely. [Gap, Spec §FR-017, SC-008] — Resolved: the hourly cap was replaced by a Human Passport check (FR-017).
- [x] CHK005 Are requirements defined for peers that churn identities to dodge the per-origin limits, given that peer IDs cost nothing to make? [Gap, Spec §FR-009, SC-006, Research R7] — Partly resolved: identity churn no longer buys graph entry (FR-017); per-origin limits still only protect bandwidth.
- [ ] CHK006 Does the spec say whether live announcements and catch-up entries share the fetch capacity, and which gets priority, so a large catch-up can't delay SC-001? [Gap, Spec §FR-009, §FR-015]
- [ ] CHK007 Is it specified whether a blocked author's already-recorded Updates still appear in published links, conglomeration views, and `/network/`? FR-016 keeps the records but says nothing about showing them. [Gap, Spec §FR-016, §FR-010]
- [ ] CHK008 Are observability requirements defined, covering drop reasons, counts per reason, and cap or rate-limit hits, so an operator can tell attack from outage? quickstart scenario 3 expects drop reasons in a log no requirement asks for. [Gap, Quickstart §3]
- [ ] CHK009 Are growth limits or retention rules defined for `User`, `Device`, and `Update` vertices collected from strangers, beyond the hourly cap? [Gap, Spec §FR-017]
- [ ] CHK010 Is recovery specified for each dependency the peer loses mid-run (Kubo subscription, graph connection, DHT), including whether it resubscribes and re-sends `catch-up` afterward? [Completeness, Contracts §operations]

## Requirement Clarity

- [ ] CHK011 Is "the peers it connects to" in FR-015 defined in terms the plan can implement? The plan broadcasts `catch-up` to the whole topic, which isn't the same thing. [Ambiguity, Spec §FR-015, Research R6]
- [ ] CHK012 Is "when a new peer joins the channel" defined, for example as first sighting since start or as unseen for an hour, and is the spec text consistent with research R6? [Clarity, Spec §FR-015, Research R6]
- [ ] CHK013 Is "the per-peer rate limit" tied to a stated identity, the origin peer, rather than the relaying neighbor? Gossipsub delivers through relays. [Clarity, Spec §FR-009, Contracts §messages]
- [ ] CHK014 Is "authors new to its graph" defined for an author whose `User` exists only because the operator blocked them, or because of a sign-in with no Updates? (research R9 says "no Updates yet"; the spec should say so too.) [Ambiguity, Spec §FR-017, Research R8]
- [ ] CHK015 Is the fetch timeout's scope clear: does the 30 seconds cover the Update block only, or also the blocks verification needs? [Clarity, Spec §FR-008]
- [ ] CHK016 Is "online" defined with a threshold in the spec, rather than only in the operations contract's 60 seconds? [Clarity, Spec §FR-012, Contracts §operations]

## Requirement Consistency

- [x] CHK017 Do the operations contract's "Kubo RPC on the internal network only" and the site's need to reach Kubo RPC from Vercel, to publish blocks and announce, agree? [Conflict, Contracts §operations, Research R3] — Resolved: Kubo RPC is reachable from the site only behind Caddy basic auth (contracts/operations.md).
- [x] CHK018 Are skips by unverified hints consistent with FR-006? Skipping on a hinted blocked author lets a spoofed hint drop an honest Update. That's harmless only while dropped CIDs are never remembered, and the spec should say that dependency. [Consistency, Spec §FR-006, §FR-008, Data Model §lifecycle] — Resolved: data-model.md explains why hint skips are safe (dropped messages leave no state; only Passport results are kept per author).
- [ ] CHK019 Is FR-002's "the deployment's peer MUST announce" consistent with the plan, where the site announces through Kubo and the peer process is uninvolved? [Consistency, Spec §FR-002, Research R3]
- [ ] CHK020 Does US2's "within one re-announcement interval" wording anywhere still conflict with SC-002's 60 seconds after the catch-up clarification? [Consistency, Spec §US2, SC-002]
- [ ] CHK021 Are FR and SC numbers in order and free of gaps, given that FR-014 follows FR-018 and SC-008 precedes SC-006? [Consistency, Traceability]
- [ ] CHK022 Is `author` named and encoded the same way everywhere: a lowercase hex address in the graph and MST keys, 20 bytes on the wire? [Consistency, Data Model, Contracts §messages]

## Acceptance Criteria Quality

- [ ] CHK023 Do SC-001 and SC-002 say how many trials make "95% of trials", and under what network conditions (same host, peered, DHT only)? [Measurability, Spec §SC-001, §SC-002]
- [ ] CHK024 Can SC-005 be measured objectively, given a baseline and tolerance for "takes no longer"? [Measurability, Spec §SC-005]
- [ ] CHK025 Does SC-006 define "a source" the same way FR-009 does, and does it cover many sources at once? [Measurability, Spec §SC-006, §FR-009]
- [ ] CHK026 Is there a success criterion for catch-up under a hostile or oversized index? [Gap, Spec §SC-002]

## Scenario & Edge Case Coverage

- [ ] CHK027 Are requirements defined for two deployments sharing one Kubo, or one deployment whose Kubo identity changes, which leaves two `Peer` vertices or a stale heartbeat? [Edge Case, Gap, Data Model §Peer]
- [ ] CHK028 Is behavior specified when a device publishes through two deployments and both re-announce it, possibly with different latest sequences? [Edge Case, Spec §FR-004]
- [ ] CHK029 Is behavior specified for an author unblocked after their announcements were dropped: is anything recovered before their next re-announce or catch-up? [Coverage, Spec §FR-016]
- [ ] CHK030 Is a topic-version break (a `/mimis/2/…` topic) addressed for mixed-version networks, beyond "an accepted break"? [Coverage, Spec Edge Cases, Contracts §messages]

## Dependencies & Assumptions

- [ ] CHK031 Is the dependency on Kubo 0.43 or later with `Pubsub.Enabled` stated in the spec's Assumptions, along with the risk that Kubo pubsub remains marked experimental? [Dependency, Research R1]
- [ ] CHK032 Is the assumption that DHT rendezvous will find other Mïmis peers validated, or is `Peering.Peers` required for deployments behind NAT? [Assumption, Research R11]
- [ ] CHK033 Is it recorded that where production Kubo runs is unknown, so the rollout's ordering assumptions can be checked? [Assumption, Plan §Rollout]

## Notes

- Items checked here mean the requirement text is fixed or the gap is deliberately accepted, with the reason noted inline.
- CHK002, CHK004, CHK017, and CHK018 were real defects, fixed 2026-12-20 along with the switch to Human Passport.
