# Contract: `stage` command

`src/lib/remotes/stage.remote.ts`, a SvelteKit remote `command` (POST only).

## Input

```ts
{
  stage: Array<number | string>    // Spot ids to stage
  unstage: Array<number | string>  // Spot ids to unstage
}
```

- Both keys required; together at least one id, else `400 Bad Request` (Valibot).
- An id in both lists is refused with `400`.
- Replaces 016's `{ ids, staged }` and 003's `{ all: true }`: `{ ids, staged: true }` ≡ `{ stage: ids, unstage: [] }`.

## Behavior

- One transaction (`inTransaction`): every id takes its state, or, on any refusal or failure, none does (FR-014, FR-020).
- Ids in the session user's pending set are theirs by construction; any other id is checked with `assertOwned`, and staging one with nothing to publish is refused with `400 Spot #… has nothing to publish.` (unchanged from 016).
- **No single-flight refresh**: the command no longer calls `pending().refresh()`; the caller applies the change to its own copy (research R1).

## Output

```ts
{ staged: number }  // how many pending Spots are staged after the change
```

## Errors

| Status | When |
| --- | --- |
| 400 | Empty input, an id in both lists, or staging a Spot with nothing to publish |
| 401 | No session |
| 403 | An id outside the session user's tree |
