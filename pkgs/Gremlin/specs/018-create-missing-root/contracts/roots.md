# Contract: Roots

All of these are in `src/lib/server/janusgraph.ts`.

## `base({ source, address, now? }): Promise<void>`

This makes sure `address` has a `User` with a Device, `Updates` and one `WRITES` root. See [data-model.md](../data-model.md) for each starting state. It runs in whatever `source` it's given, which may be a test's transaction.

## `verifyBase(address, source = g()): Promise<void>`

| Call | Effect |
| --- | --- |
| The first for `address` in this process | Runs `base` and stores its promise |
| Any while that promise is pending | Shares it, with no second `base` |
| Any after it resolved | Resolves at once, with no graph access |
| Any after it rejected | Runs `base` again |
| B after A | Runs `base` for B: the memo is per address |

## `ownAddress(opts: { throw?: boolean } = {}, source = g()): Promise<string | null>`

`source` is passed on to `verifyBase`, so remote tests can run the real function inside their transaction.

| Session | `throw` | Result |
| --- | --- | --- |
| Valid cookie or bearer | either | `verifyBase(address, source)`, then the lowercase address |
| None or expired | `true` | A 401, as `getSessionAddress`, with nothing written |
| None or expired | `false` | `null`, with nothing written |
| Valid, but `base` fails | either | The failure is passed on, so each remote's `rethrow` reports it |

## `writeLayer()`

It becomes `layerOf((await ownAddress({ throw: true }))!)`. Its callers don't change.

## Callers moved from `getSessionAddress` to `ownAddress`

Each of these reads or writes the caller's own tree or Device:

- `notices`: no `throw`, so a visitor still gets `[]`.
- `pending` and `ranking`, both functions: their own `verifyBase()` calls go.
- `stage`, `preparePublish`, `commitPublish`, `renameSpot`, `resolveMount` and `myDevice`.
- `/api/fs`: GET, PUT, POST and DELETE.

These keep `getSessionAddress`, since they need no tree:

- `whoami`;
- `/api/auth/code` and `/api/auth/token`;
- `receiveUpdate`;
- `assertOwned` and `mergePath`, whose callers have already resolved the layer.
