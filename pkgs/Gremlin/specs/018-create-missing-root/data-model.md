# Data Model: Create Missing Root

There are no new labels, properties or edges. This feature only enforces an invariant that already exists.

```text
Users −INCLUDES{author}→ User{address} −USES→ Device{uuid} −COMMITS→ Updates
                         User{address} −WRITES→ Spot{uuid}          (the root)
```

## Invariant

Every `User` whose address has a session on this server has exactly one `WRITES` root by the time any request on their own tree reads it.

| User before the request | After `verifyBase(address)` |
| --- | --- |
| None | `Users`, `User`, a new `Device`, `Updates`, and an empty root |
| `User`, `Device` and `Updates` from a received Update, but no root | The same, plus an empty root. The Device is reused, not added |
| `User` with a root | Unchanged |

## Process state

`based: Map<address, Promise<void>>` holds one entry per address that has had its root verified in this process:

- the entry is set on the first call;
- concurrent calls share it;
- it is deleted if the promise rejects.

It is never persisted.
