# Research: Create Missing Root

## R1 — Why the root went missing

**Finding**: There are two gaps in `src/lib/server/janusgraph.ts` and the remotes.

1. **One flag for every user.** `verifyBase()` runs `base()` only while the module's `checkedBase` is false, and `base()` sets it to true. The first signed-in request after the server starts makes that user's root. Every later user is never checked, so their root is never made.
2. **Readers that never ask for a root.** Only `writeLayer()`, `pending` and `ranking` call `verifyBase()`. `notices` calls `noticesFor()` → `rootOf()`, which throws `No root Spot for 0x…` as soon as the page loads. So do the paths through `treeOf()`: `stage`, `preparePublish` and `commitPublish`. The `/api/fs` endpoints read `layerOf(address)` and report the root as missing.

Users known only through a received Update are a third source. `received.ts`'s `mergeDevice()` makes their `User`, `Device` and `Updates`, but not a root.

## R2 — A root per user, made once per process

**Decision**: Rewrite these in `janusgraph.ts`:

- **`base({ source, address, now })`**: the current body, taking its inputs as arguments rather than from the session. It still reuses the user's first Device, merges `Users → User → Device → Updates` through `mergeDevice`, and `coalesce`s the `WRITES` root.
- **`verifyBase(address, source = g())`**: memoizes one promise per address in a `Map`, so concurrent first requests share one `base()`. A rejected promise is removed from the map, so the next request tries again (FR-007).
- **`ownAddress(opts, source = g())`**: `getSessionAddress(opts)`, then `verifyBase(address, source)` when there's an address. This is how a request for the caller's own tree gets its address. Without a session it makes nothing (FR-006), and with `throw` it refuses as before.
- **`writeLayer()`**: becomes `layerOf((await ownAddress({ throw: true }))!)`.

`checkedBase` goes.

**Rationale**:

- A per-address memo keeps the existing cost: one graph round trip per user per process, then none.
- Sharing the in-flight promise gives FR-004 within a process without a schema change.
- One function that every own-tree entry point calls covers FR-003, so no caller can forget. The present bug is exactly a caller that forgot.

**Alternatives considered**:

- **`rootOf()` makes the root when it finds none.** This fixes `treeOf` and `noticesFor` only, not `layerOf`, which is a synchronous traversal builder. It also turns a read helper, which tests call with any address, into a writer.
- **Make the root at sign-in, in `/api/auth/verify`.** Sessions issued before the fix, including the one that hit this bug, would still have no root. Users whose session outlives a restart wouldn't need it, but the readers in R1 would still throw for the first group.
- **Make the root inside `getSessionAddress()`.** `auth.ts` would import `janusgraph.ts`, which imports `auth.ts`. `whoami`, `/api/auth/code` and `/api/auth/token` don't need a root, and `auth.test.ts` would load the graph client.

## R3 — Concurrency across processes

**Decision**: The guarantee is per process. There's no locked uniqueness on `WRITES`.

**Rationale**:

- The app runs as one Node process. `auth.ts`'s nonce `spent` map already relies on that, and says so.
- Within that process, the memo serializes a user's first requests.
- Enforcing it across processes would need a `ConsistencyModifier.LOCK` schema step on every graph, as `Device.sequence` has (see `backfill.ts`), plus mapping the loser's deadlock or lock errors to a retry. That's a cost with no present need (Principle II).

**Alternatives considered**: An edge multiplicity or a `LOCK`ed key on `WRITES`. Deferred until there's more than one process.

## R4 — Users known only through received Updates

**Decision**: `base()` is unchanged for them. It finds their `User`, reuses their first `Device`, merges, which changes nothing, and adds the missing root. Their devices and Updates are unchanged (FR-005).

**Note, out of scope**: `publish.ts` publishes from the user's oldest Device. For a received-only user, that's the Device whose Updates arrived from elsewhere. Their first publish here would extend that Device's chain with a tree built only from this server's root. This predates the feature, since any user on two servers meets it. Signing in doesn't trigger it. It deserves its own spec on whether a server should publish under a Device it didn't create.

## R5 — Tests

**Decision**:

- **`janusgraph.test.ts`, in a rolled-back transaction:**
  - `base` for a new address, an existing user (the tree is unchanged and there's still one root), and a received-only user (root added; Devices and `Updates` unchanged);
  - `verifyBase` for two addresses one after the other, which is the regression;
  - five concurrent calls for one new address, which leave one root;
  - a failing source followed by a good one, which retries;
  - a second call that doesn't touch the graph.
- **`notices.test.ts`:** a new signed-in user gets `[]`, not `No root Spot`, and a visitor makes no `User`.
- **`stage.test.ts`:** a new user gets the same.

Both override `ownAddress` to run the real `ownAddress` against the test's transaction, through its `source` argument, as `upsertSpot.test.ts` does with `writeLayer`.

**Rationale**: `g()` inside `janusgraph.ts` can't be mocked through the module export, so `verifyBase` takes `source`. A fresh `testAccount()` address keeps each test's memo entry apart.
