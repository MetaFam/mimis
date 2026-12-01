# Contract: `versions` query remote

`src/lib/remotes/versions.remote.ts`, a thin wrapper over `versionsAt()` in `src/lib/server/versions.ts`.

## Server functions

```ts
// The rows for one Content, by graph id.
versionsOf({ source, content }: { source: GraphTraversalSource, content: Id }): Promise<Array<Version>>

// Finds the Content by uuid at `path`, then calls versionsOf().
versionsAt({ source, from, path, content }: {
  source: GraphTraversalSource
  from: GraphTraversal   // the user's root, as listingAt takes it
  path: Array<string>
  content: string        // a Content uuid
}): Promise<Array<Version>>
```

The remote calls `versionsAt({ source: g(), from: await writeLayer(), path, content })` and passes errors through `rethrow('Versions', err)`.

## Input (Valibot)

```ts
v.object({
  path: v.array(v.string()),
  content: v.string(),   // a Content uuid
})
```

## Output

`Array<Version>`, newest first (see data-model.md → Version).

```ts
interface Version {
  cid: string
  size: number
  createdAt: string
  published: boolean
  current: boolean
  authors: Array<string>
}
```

## Behaviour

1. Empty path segments are dropped, as `listing` does.
2. `versionsAt()` finds the Content by `uuid` among `listingAt({ source, from, path }).contents`, which is the user's merged view.
3. A proxy's versions are its target's: `MOUNT` is followed to the Content holding Blobs, up to the same `MAX_PROXIES` limit as `currentBlob()`.
4. Rows are ordered by walking `PREVIOUS` from the current Blob.

The query is a `query`, not a `command`, so it is reachable from GET (memory: remote fn endpoints).

## Errors

| Case | Result |
| --- | --- |
| No Content with that uuid at `path` | `versionsAt()` throws `error(404, 'No Content <uuid> at /<path>.')`. The client falls back to C with a notice (FR-016) |
| Several or no current Blobs, a branch, or an unreached Blob | Throws `Error`, reported as a 500 by `rethrow('Versions', err)` |
| JanusGraph unreachable | The same message mapping as `listing`, by way of `rethrow` |

## Tests (server project, real JanusGraph, rolled-back transaction)

- A one-version Content gives one row, current and published or unpublished as seeded.
- A three-version chain is ordered newest first, with `current` only on the first and `published` per edge.
- An unpublished overwrite (`putRepresentation` over an unpublished Blob) still gives one row, with the new cid.
- A proxy lists its target's versions.
- `versionsAt()` finds a Content under a Unicode path (`/帽子 🎩/été/`) and at the root path `[]`.
- `versionsAt()` gives a 404 `HttpError` for an unknown uuid, and for a uuid held elsewhere but not at `path`.
- A seeded branch (two Blobs naming the same `PREVIOUS`) throws.
- A seeded unreached Blob throws.
- `authors` is the Content owner's `INCLUDES.author`.
