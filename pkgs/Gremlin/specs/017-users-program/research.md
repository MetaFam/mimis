# Research: Users Directory Program

## R1 — Where `/Mïmis/` lives

**Decision**: Use two singleton vertices in the graph:

- `Spot{uuid: SYSTEM_SPOT}`, the system folder;
- `Program{uuid: USERS_PROGRAM, script: 'users'}`, reached from it by `CONTAINS{path: 'users', uuid: USERS_LINK}`.

All three uuids are fixed constants. The vertices and edge are made with `mergeV` and `mergeE` the first time a process resolves a `/Mïmis/` path, and the result is memoized for that process the way `verifyBase()` is. No `User` `WRITES` the system Spot.

**Rationale**: The user asked for a `Program` node with a `script` property in the graph. Having no owner has three useful consequences:

- `ownersOf()` finds no one, so `assertOwned` refuses every command aimed at it. Rename, move, drop and delete are refused on the server without any new code.
- Publishing walks from the user's own root, so the system Spot is never in a published tree (FR-013).
- Wide Spot scans such as `backfill.ts` only look for `AS` edges, which the system Spot doesn't have.

**Alternatives considered**:

- Each user's root `MOUNT`s the system Spot as its lowest layer. It would appear through the existing union rules, but the mount would be published in every tree, which breaks FR-013, and a user's own `Mïmis` folder would merge with it.
- A path prefix handled entirely in code, with no graph node. That contradicts the user's design.

## R2 — Resolving `/Mïmis/…`: the published remotes take an optional author

**Decision**: `published` and `publishedVersions` take an optional `author`. Without an author, `path[0]` must be `Mïmis`, and a new `locate()` in `src/lib/server/programs.ts` walks the system Spot's `CONTAINS` edges segment by segment.

- **Arriving at a Spot** answers `{ entries }`: its `CONTAINS` names.
- **Arriving at a `Program`** runs its script on the rest of the path:
  - a `list` answer becomes `{ entries }`;
  - a `walk` answer goes through the unchanged `publishedAt` or `publishedVersionsAt`, with `author: owner`, the `device` from the query, `path: walk.path`, and the new `from: walk.uuid`.
- **A `missing: 'path'`** gets its `nearest` prefixed with the path asked for, less what's left of it in `walk.path`, so it names a full path. A count of segments up to the Program wouldn't do, since a script consumes some of the rest, as the users script does an address.

On the client, `publishedOf(params, path)` returns `{ device? }` for a `Mïmis` path that has no `?author=`. Every component that already takes `published` passes it to the same remotes unchanged, and they're already read-only when it is set.

**Rationale**: Everything a walk shows is a published view (Q2 and Q3, B). That view already has a listing, a conglomeration, content screens, versions, breadcrumbs and read-only behavior, all driven by `{ ...published, path }`. Keeping the full `/Mïmis/users/<address>/…` path in the URL and resolving it on the server means:

- `FileBrowser`, `Breadcrumbs`, `VersionsTable` and `ChoicesTable` need no path arithmetic;
- navigating keeps the prefix for free (FR-014);
- the only client changes are an optional `author` in `queryOf`, rendering `{ entries }` and `{ refused }`, and the conglomeration's author-only reference.

**Alternatives considered**:

- A separate `located` remote family would duplicate both published queries.
- Translating on the client, so a walk becomes `{ author, base: prefix }` with an inner path, would thread a prefix through every URL builder and every breadcrumb.

## R3 — Sessions

**Decision**: Resolving `/Mïmis/` needs no session, as `published` doesn't. This changes the spec's assumption that it does. Without a session, the page shows the compact sign-in banner above the view, as on published links.

**Rationale**: Everything a walk shows is signed and public, and so is the list of addresses (Constitution I). Requiring a session would only add a code path. Since the page treats a non-null `published` reference as a published view, the existing banner logic covers it.

## R4 — Running scripts

**Decision**:

- `programs.ts` builds a map from `import.meta.glob('../programs/*.ts')`, keyed by file name without its extension and excluding `*.test.ts`.
- A Program's `script` must be a key of that map; anything else gives a 500, “No program script “x” is installed.” (FR-003). Only files in `src/lib/programs/` can run.
- A script exports `process(path, { source })` and answers with exactly one of `{ walk }` or `{ list }`, checked with a Valibot union of two strict objects.
- An `HttpError` the script throws is a refusal, such as an invalid or unknown address. The remote answers `{ refused: message }`, which shows as a plain message (FR-010).
- Any other throw, or an answer that fails the schema, is a 500 that names the Program's path (FR-007).

**Rationale**: “A local import” of the script string is a dynamic import limited to the site's own modules, so no user-supplied code can run. Vite needs `import.meta.glob` to bundle dynamically imported modules on the server. `process` also takes a context with the graph source, because listing users needs the graph. The path is still its first argument, as the user described.

**Alternatives considered**: A static `switch` on the script name is less code for one script, but adding a second Program would then change the resolver, which goes against SC-005. A bare dynamic `import(\`../programs/${script}.ts\`)` doesn't bundle reliably, and it doesn't make the allow-list explicit.

## R5 — The users script

**Decision**:

- **`list`**: `V().hasLabel('Users').out('INCLUDES').values('address')`, which gives lowercase addresses. Each is put in checksum form with viem's `getAddress` and sorted by the lowercase address.
- **`walk`**: the address segment must match `/^0x[0-9a-f]{40}$/i`. It's accepted if it is all lowercase, has all-uppercase hex, or `getAddress(segment) === segment`; otherwise the script throws a 400, “… isn't a valid address.” If `Users −INCLUDES→` reaches no `User` with the lowercase address, the same set the list uses, it throws a 404, “No user … is known.” Otherwise it answers `{ walk: { owner: lower, path: rest } }`.
- **A known user with nothing published**: `publishedAt` gives `missing: 'author'` or `'updates'`. For a walk, the remote turns that into `{ refused: '<checksummed> hasn’t published anything yet.' }`.

**Rationale**: `mergeDevice` adds every `User`, whether signed in here or received, to the `Users` singleton, so `INCLUDES` reaches exactly “anyone with a User node” without scanning every vertex. A wrong checksum must never be taken for another user (SC-004).

**Alternatives considered**: `V().hasLabel('User')` makes JanusGraph scan the whole graph for a label. viem's `isAddress(…, { strict: true })` rejects all-uppercase hex, which the spec accepts.

## R6 — Walking to a uuid

**Decision**: `reader.at(path, from?)` starts from Spot `from` when it's given, and gives `{ missing: 'spot' }` if the published tree hasn't got that uuid. `latest()` finds a Spot published more than once; any other is found by a breadth-first search of the tree, as `lookup` searches for a Content. `publishedAt` passes it through. A conglomeration skips devices whose trees lack it, and gives `missing: 'spot'` if none have it.

**Rationale**: Each Update indexes by uuid only the Spots it republishes (010's index membership), so a Spot published once is only reachable through its parents. The search reads the folded Spots a walk from the root would, and it is cached the same way. The spec requires an optional uuid (FR-004, US3-1). It is tested with a test script, since the users script doesn't use it.

## R7 — `/Mïmis/` in the root listing, and its reserved name

**Decision**:

- **In the listing**: at `path: []`, the `listing` remote appends `{ name: 'Mïmis', ids: [systemId], parents: [], contents: [], container: true, childCount: 1, system: true }` after the user's own children. In `FileBrowser`, a child with `system` gets no menu, no drag and no drop target (FR-012).
- **The reserved name**: a new `reservedAt(parent, name)` in `names.ts` returns a 409, ““Mïmis” at the root is the system's folder.”, when `parent` is empty and the name, trimmed and NFC-normalized, is `Mïmis`. It's checked where a root link is made or renamed:
  - `mergePath`, which covers new Spots, added files and imports. It starts at the root when there's no `containerId`, through `writeLayer()`, or when the given container has an incoming `WRITES`.
  - `renameSpot`.
  - `relinkSpot` (moves.ts), when `to` has an incoming `WRITES`. That covers `moveSpot` and also renames' “keep as own”.

**Rationale**: The name is taken because `/Mïmis/` is always listed (Q1). A 409 matches “already contains”. NFC normalization stops the decomposed `Mïmis` from slipping past.
