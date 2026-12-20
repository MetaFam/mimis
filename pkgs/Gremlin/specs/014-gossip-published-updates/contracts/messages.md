# Contract: Broadcast Messages

**Topic**: `/mimis/1/updates`, carried by Kubo's gossipsub (`Pubsub.Router: gossipsub`).

**Encoding**: one DAG-CBOR map per message, at most 1,024 bytes encoded. Larger messages are dropped before decoding. Unknown `kind`s and extra fields are dropped as malformed, and so is anything whose `mimis` isn't `1`. A breaking change takes a new topic (`/mimis/2/…`).

**Origin**: the Kubo pubsub `from` peer ID, which Kubo signs. It is used only for rate limiting, never as identity.

## `update`

```text
{ mimis: 1, kind: "update", update: CID, author: bytes(20), device: string, sequence: int }
```

- `update`: the Update's CID (DAG-CBOR, sha2-256).
- `author`, `device`, `sequence`: hints only. They are used to skip blocked or already-recorded Updates early, and never to decide where an Update is recorded (FR-006).
- Sent on publish (by the site) and every 5 minutes for each `local` Device (by the peer).
- Receivers: at most 10 a minute per origin.

## `catch-up`

```text
{ mimis: 1, kind: "catch-up" }
```

- Sent by a peer when it first sees topic peers after starting, and when it sees a peer ID that's new in the last hour.
- Receivers: at most 1 a minute per origin. Each accepted one is answered with `index`.

## `index`

```text
{ mimis: 1, kind: "index", index: CID }
```

- `index`: the root of the sender's catch-up MST (see [data-model.md](../data-model.md#catch-up-index-ipfs-not-graph)).
- Receivers that have sent `catch-up` in the last 2 minutes walk it. Others ignore it. Each value goes through the announcement path without the per-origin `update` limit, at fetch concurrency 8 (research R5).

## Rendezvous

- Rendezvous CID: the identity-multihash raw CID of the UTF-8 bytes `/mimis/1/updates`, computed in code and never hard-coded.
- Peers `routing/provide` it every 6 hours, and while they have fewer than 3 topic peers, `routing/findprovs` it every 10 minutes and connect to the providers they find.
