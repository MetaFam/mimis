# Research: Reach Content Through Its Spot, in a Single Merkle Tree

## R1 — How a Spot's `contents` entry links its Content

**Decision**: Add `target: CID` to each `contents` entry, next to `uuid`, `type`, and `after`. It is the Content's newest version in this Update if the Update versions it, otherwise its recorded `cid`. `changes.ts` gives `AS` entries a `toCid`, as it already does for `CONTAINS`, and `publish.ts` resolves the target the same way it does for `contains`: `last.get(to) ?? CID.parse(toCid)`.

**Rationale**:

- `contains[].target` already works this way (003 FR-011), so readers and the encoder treat both fields alike.
- `fingerprint()` already leaves the Content's version out of an `AS` entry's fingerprint, as it does for `CONTAINS`. Re-pointing an entry at a new Content version therefore never makes it look edited, and nothing about pending state changes.
- An `AS` entry has no version to link only if its Content was never published and isn't in this Update. Selection always brings a new Content along with its Spot (003 FR-030), so that can't happen, and `required()` throws if it does.

**Alternatives considered**:

- Naming the field `content` or `version`: `target` matches `contains`, and the entry's key stays `uuid`, so `sortByKey()` and the reader's fold are unchanged.
- Linking only the Content's first version and following a `next` pointer: Content versions are immutable, so nothing could point forward.

## R2 — Which Spots republish when a Content changes

**Decision**: In `select()`, whenever a Content is taken, also take each Spot that holds it through an `AS` edge, with that `AS` entry, whether or not the entry is pending. A reverse map from Content id to `{ holder, entry }` is built once, beside `incoming`. A holder already selected, such as the staged Spot, just gains the entry. Any other holder joins with reason `connect`, since the entry is what connects the new version to the published graph.

**Rationale**:

- A Content is selected today only through its staged Spot (pending Content) or through its Spot's `AS` entry (new Content). In the first case the `AS` entry is usually not pending, so nothing republishes it. This rule closes that gap (spec FR-004, FR-010).
- One rule covers the single holder the app creates today and the several holders the format allows (spec Assumptions), without a special case.
- A republished entry keeps its fingerprint. Recording it as published again in `plan.edges` is a no-op.

**Alternatives considered**:

- Marking the `AS` entry pending whenever its Content is pending. That couples two holders' pending state, and it would show the Spot as changed in staging views when only the file changed.
- A new `Reason` such as `holds`. `connect` already means "brought along so readers can reach a change", and the included list only shows non-staged reasons, which with one holder never occurs.

## R3 — The single index

**Decision**: Keep the field `spots`: an MST from Spot uuid to that Spot's newest version in the Update. Membership is unchanged (003 FR-021, FR-028): Spots published before, plus the root in its first Update. A Spot versioned only for a Content change has a `cid`, so it is indexed with no new rule. Drop `contents` from `Update`, `Signed`, the sealed `Plan`, and `prepare()`/`commit()`.

**Rationale**: The field still holds exactly what its name says. Renaming it (`index`, `tree`) would churn the typed data, the plan, and every test for no change in meaning.

**Alternatives considered**: Making the Update's root a single Spot version (the user's root) instead of an index. Every edit would then rewrite every ancestor up to the root (Option B in [docs/update structure options.md](../../docs/update%20structure%20options.md)), which this design avoids by keeping uuid-addressed Spot lookups.

## R4 — The signed typed data, the author, and the clean break

**Decision**:

- Add `author` to the `Update`: the publisher's address, lowercase `0x…`, as a string, like a mount's `creator`. Sign it as the EIP-712 type `address`, first in the type list.
- Remove `contents` from the type list, and bump the EIP-712 domain `version` from `'1'` to `'2'`.
- In `validateUpdate()`, after recovery, reject an Update whose recovered address isn't its `author`, as malformed with the reason `the signature isn’t author’s`.
- Validate with `v.strictObject`, so an Update carrying `contents`, or any field this format doesn't define, is rejected as malformed with the reason `contents isn’t a field of an Update`. valibot 1.2 reports an unknown key with `expected: 'never'` and the object's own message (`isn’t a map`), so `validateUpdate()` words that issue itself.

**Rationale**:

- ECDSA recovery checks nothing on its own: an altered message with an untouched signature recovers a different, valid address. Signing the author turns recovery into a check. Altering any signed field, `author` included, changes the digest, so recovery gives an address other than the signed `author` (spec FR-012, SC-006).
- `address` is the EIP-712 type wallets display as an account, so the signer sees whose Update they're signing.
- The spec's clean break (FR-013) means a reader must not quietly accept an old Update. `v.object` strips unknown keys, so an old two-index Update would pass validation. A strict schema rejects it outright.
- The domain version is what wallets show the user, and the meaning of `spots` changed: it now covers Contents. `'2'` tells signers and readers which format they're looking at, for one character.

**Alternatives considered**:

- Comparing the recovered address with an outside source, such as the on-chain registry. That is out of scope (003), and it would leave the Update unverifiable on its own.
- Keeping domain `'1'`: the changed type list already changes every digest, so it's safe, but the wallet prompt wouldn't show that the format changed.
- Supporting both shapes: ruled out by the clarification (the database is reset).

## R5 — Reading (`rebuild.ts`)

**Decision**: Drop `latest.contents`. For each folded `contents` entry, fold the Content from the entry's `target`, which is its latest version because the Spot's latest version is already resolved from the index. Reject a `target` whose version's `uuid` differs from the entry's `uuid`.

**Rationale**: A Spot's newest fold always holds the newest entry for each Content (FR-004), so no second lookup is needed (FR-008). A mismatched uuid is a malformed document, which per the constitution throws rather than being coerced.

**Alternatives considered**: Building a uuid → Content map by walking every Spot first. A single tree doesn't need it. R6's fallback is the one case that walks a tree.

## R6 — Proxies resolve, loading as little as possible

**Decision**:

- **Publishing**: a proxy Content's `mounts` entry becomes `{ target, spot, creator? }`, where `spot` is the uuid of the Spot that holds the target through `AS` when the entry is written. If several Spots hold it, take the lowest uuid. `changes.ts` reads it as the target's `in('AS')` Spot uuid. `fingerprint()` leaves `spot` out: the hint is advisory, and a move in someone else's tree mustn't make the proxy pending.
- **Reading**: `rebuild({ head, blocks, heads? })`. `heads` maps a creator's lowercase address to their latest Update CID. Each proxy in the tree gains `shows`: its target's current `blobs`. Proxies are resolved after the tree is built, by `resolve(target, spot, creator)`:
  1. **Own tree** (no `creator`): the Spot's latest version comes from the `latest` map this rebuild already filled.
  2. **Another's tree**: walk the creator's Update chain once, validating each Update and caching it per creator. Then, newest first, `get(update.spots, spot)` from `mst.ts`, which walks only the path to that key, until one Update has it.
  3. Fold that Spot's versions and take its current entry for `target`. Fold the Content from that entry's `target` CID.
  4. **Stale hint**: if the Spot doesn't hold `target`, or no index has the Spot, rebuild the creator's tree without resolving its own proxies, and search it for `target`.
  5. **Chains and gaps**: if the target is itself a proxy, resolve its mount in turn. A proxy already on the chain, a creator missing from `heads`, or a target found nowhere leaves `shows` absent.
- **Measuring loads**: `blocks.get` is wrapped in a counter in tests, so FR-015 is checked by which CIDs were read.

**Rationale**:

- Without a Content index, a Content uuid can only be found by walking a tree (spec FR-009, FR-015). Naming the holding Spot turns that into one index lookup per Update, plus that Spot's and Content's version chains.
- The creator's Update chain has to be read anyway to know which index is newest. Those blocks are small, and they're cached across proxies of one creator.
- Moves between Spots are rare (spec Assumptions), so the full-tree fallback is rare but keeps results correct.
- A cycle, a missing head, or a missing target is legitimate variance between trees, not a malformed document, so it gives an absent `shows` rather than a throw (Constitution II).

**Alternatives considered**:

- Uuid-only proxies with a full walk of the creator's tree: simplest, but it loads the whole tree, which FR-015 rules out.
- Re-pointing proxies by republishing when their target moves: the proxy's owner can't see moves in someone else's tree.
- Putting a Content index back for random access: that undoes the feature.

## R7 — Pinning and blocks

**Decision**: Unchanged. The Update is still pinned recursively, once (as `blocks.pin` does). A Spot version now links its Contents' versions, which link their blobs, so a recursive pin of an Update covers every version it publishes and their data through `spots` alone (spec FR-006, SC-002).

**Rationale**: Per-item pins cost about ¼ s each, and a single recursive pin on the root is the established pattern.

## R8 — What else carries the old shape

**Decision**: Update these too:

- `docs/Claude’s graph structure.md`: the `Update` interface and its table diagram (`contents` index), and the "Editing a representation" section, which says no Spot changes.
- 003's [contracts/documents.md](../003-publish-updates/contracts/documents.md): a "Revised by 010" note, as 004 added.
- `publish.perf.test.ts`: its expected `counts` stay `{ spots: 501, contents: 500 }`, since every new file's `AS` entry was already pending. It's rerun to confirm SC-005.

`Prepared.counts` keeps `contents`: it counts versions published, which is still meaningful, and it isn't shown in the UI.
