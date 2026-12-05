# Quickstart: Reach Content Through Its Spot, in a Single Merkle Tree

## Before you start

Reset the database (spec FR-013): Updates published in the two-index format aren't read, and each Device's `sequence` and `head` must start over. Old Updates pinned in Kubo can be unpinned, but nothing depends on it.

## Automated checks

```sh
pnpm test:unit --run --project server src/lib/updates.test.ts src/lib/server/changes.test.ts src/lib/server/selection.test.ts src/lib/server/publish.test.ts src/lib/server/rebuild.test.ts src/lib/server/received.test.ts
pnpm test:unit --run --project server src/lib/server/publish.perf.test.ts
pnpm run lint && pnpm run check
```

What they prove:

- **Encoding** (`updates.test.ts`):
  - A Spot's `contents` entries carry `target` as a CID link, including across a two-block chain.
  - The typed data signs `author`, has no `contents`, and uses domain version `'2'`.
  - An Update with `contents` or another unknown field is malformed, and so is one whose signature recovers anyone but its `author`.
- **Selection** (`selection.test.ts`): replacing a published file's data selects its Content and its Spot's `AS` entry; a Content with two holders selects both holders; a re-rank selects no Content.
- **Publishing** (`publish.test.ts`): one file edit in a published tree yields one Content version, one Spot version, and one index entry (SC-003); a first publish indexes only the root; every published block is reachable from the Update (SC-002).
- **Rebuilding** (`rebuild.test.ts`):
  - Multi-Update trees covering additions, data replacements, re-rankings, removals, mounted links, and proxies rebuild to `snapshot()` exactly (SC-004).
  - A Content chain folds through its holding entry.
  - A `target` with the wrong uuid, or no `target`, throws.
- **Proxies** (`rebuild.test.ts`):
  - A proxy shows its target's new version in another user's tree, reading only the lookup's blocks (FR-015).
  - It survives a stale holding Spot, and follows a proxy of a proxy.
  - It is left unresolved on a cycle, a missing head, or a missing target.
- **Receiving** (`received.test.ts`): a new-format Update is recorded. One with a `contents` field, a changed `author`, or an altered signed part is rejected, and nothing is recorded (SC-006).
- **Performance** (`publish.perf.test.ts`): 1,000 pending Spots and Contents publish in under 30 s, the existing bound (SC-005).

## Manual

1. With the database reset, run `pnpm dev`, sign in, add `/icon/hat/top.svg`, stage everything, and publish. The wallet prompt shows domain version 2, your account as `author`, and no `contents` field.
2. Inspect the Update in Kubo (`ipfs dag get <cid>`): it has `author` and `spots`, and no `contents`. `ipfs dag get <cid>/spots` has one entry, the root.
3. Replace `top`'s data and publish again. The new Update's `spots` has one entry, `top`, and `ipfs dag get` on that Spot version shows one `contents` entry whose `target` is the new Content version.
4. `ipfs pin ls --type=recursive` lists the Update, and `ipfs refs -r <cid>` includes the new Content version and its data.
