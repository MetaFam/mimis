# Implementation Plan: Reach Content Through Its Spot, in a Single Merkle Tree

**Branch**: `010-single-merkle-tree` | **Date**: 2026-12-05 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/010-single-merkle-tree/spec.md`

## Summary

Each Update gets a single index. A Spot's `contents` entries link the Content's version by address, as `contains` entries already link child Spots. Contents are then reached through their Spots, and the `contents` MST goes away.

How it fits together:

- **Encoding**: `Holding` gains `target: CID`. `Update`, `Signed`, and the typed data lose `contents` and gain a signed `author`, and the EIP-712 domain moves to version `'2'` (R1, R4).
- **Selection**: taking a Content also takes each Spot holding it, with its `AS` entry, so a new Content version is always linked by a new Spot version (R2).
- **Publishing**: an `AS` entry's target resolves like a `CONTAINS` entry's (`last.get(to) ?? toCid`), and only the `spots` MST is built. The existing membership rule already indexes Spots versioned only for a Content change (R3).
- **Reading**: `rebuild()` folds each Content from its entry's `target` and drops the Content index (R5).
- **Proxies**: a proxy's mount also names its target's holding Spot. `rebuild()` resolves proxies into `shows`, given each creator's latest Update. It does one index lookup per Update along the path to that Spot, and falls back to a search when the hint is stale (R6, spec FR-009, FR-015).
- **Validation**: Updates use a strict schema, so the old two-index shape is rejected. The recovered address must equal the signed `author`, so an altered Update is rejected. This is a clean break, and the database is reset (R4, spec FR-012, FR-013).

## Technical Context

**Language/Version**: TypeScript 6, Node 24

**Primary Dependencies**: SvelteKit 3, `@ipld/dag-cbor`, `multiformats`, `viem` (EIP-712), `valibot` 1.2, `gremlin`. There are no new dependencies.

**Storage**: JanusGraph (unchanged schema), and IPFS through Kubo for published blocks, pinned recursively once per Update.

**Testing**: Vitest 4, server project. Graph tests run against a real JanusGraph in a rolled-back transaction; encodings are real DAG-CBOR in `memoryBlocks()`.

**Target Platform**: Node server (SvelteKit), plus browser wallets for signing

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**:

- **SC-005**: publishing 1,000 pending Spots and Contents takes under 30 s, `publish.perf.test.ts`'s existing bound. Removing one MST build offsets the occasional extra Spot version.
- **FR-015**: resolving a proxy reads only the creator's Update chain, the index path to one key per Update, and two version chains.

**Constraints**:

- Blocks stay ≤ 1 MiB. A `target` adds about 40 bytes to each `contents` entry, and version chains absorb it.
- Requests to Gremlin stay under 64 KiB. Selection adds no queries: `AS` rows already carry `toCid`.
- There's no backward compatibility (FR-013).

**Scale/Scope**: 6 modules edited (`updates.ts`, `changes.ts`, `selection.ts`, `publish.ts`, `rebuild.ts`, and the test helper `testing.ts`), with their tests, plus 2 docs. `received.ts` picks up the new validation through `validateUpdate()` with no edit, and `mst.ts`'s existing `get()` serves proxy lookups.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Gate | Pre-design | Post-design |
| --------- | ---- | ---------- | ----------- |
| I. Public Collaboration | Published, signed, additive | ✅ | ✅ Every version stays content-addressed and signed. The signed `author` makes each Update attributable from its own bytes. New Content versions link `previous`. Proxies read others' trees without copying them. The reset is local and drops no one else's data. |
| II. Succinct Code | Smallest correct change | ✅ | ✅ One index and one map are removed; `AS` targets reuse the `CONTAINS` path; one selection rule covers one or many holders |
| III. Thorough Tests | Expected path, edges, errors | ✅ | ✅ Tests cover the single-edit counts, first publish, re-rank, removal, Spot and Content version chains with `target`s, two holders, rebuild round-trips, a mismatched or missing `target`, old-shape and altered-Update rejection, and proxies: cross-tree, minimal loads, a stale hint, chains, cycles, and a missing head |
| IV. Minimal Comments | Only non-obvious whys | ✅ | ✅ The expected comments say why holders republish an unchanged `AS` entry, and why the schema is strict |

No violations.

## Project Structure

### Documentation (this feature)

```text
specs/010-single-merkle-tree/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── documents.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/lib/
├── updates.ts                     # Holding.target; Proxying.spot; author signed, no contents; domain '2'; strictObject
├── updates.test.ts
└── server/
    ├── changes.ts                 # toCid on AS entries; spot on a proxy's MOUNT
    ├── changes.test.ts
    ├── selection.ts               # taking a Content takes its holders' AS entries
    ├── selection.test.ts
    ├── publish.ts                 # AS target; spots MST only; Plan without contents
    ├── publish.test.ts
    ├── publish.perf.test.ts       # rerun for SC-005
    ├── rebuild.ts                 # Content from entry target; no latest.contents; resolves proxies with heads
    ├── rebuild.test.ts
    ├── received.test.ts           # new shape recorded; old shape & altered Updates rejected
    └── testing.ts                 # snapshot(): mounts' spot, proxies' shows
src/lib/components/
└── PublishDialog.svelte.test.ts   # typed-data fixture: author, no contents

docs/Claude’s graph structure.md    # Update interface, table diagrams, “Editing a representation”
specs/003-publish-updates/contracts/documents.md   # “Revised by 010” note
```

**Structure Decision**: A single SvelteKit app. The format lives in `src/lib/updates.ts`, shared by the browser, server, and reader. The publish pipeline (`changes` → `selection` → `publish`) and the reader (`rebuild`) are in `src/lib/server/`. No UI change: `Prepared.counts` keeps its shape.

## Complexity Tracking

No violations.
