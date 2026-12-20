# Contract: Peer Service, Operator Script, and Status Query

## `mimis-peer` service

Docker Compose service, built from `config/peer/Dockerfile`, running `build/peer/main.js` on Node 24.

| Env | Required | Meaning |
|---|---|---|
| `PUBLIC_JANUSGRAPH_URL` | yes | Gremlin endpoint, e.g. `ws://janusgraph:8182/gremlin` |
| `PUBLIC_JANUSGRAPH_USERNAME`, `PUBLIC_JANUSGRAPH_PASSWORD` | no | as for the site |
| `PASSPORT_API_KEY`, `PASSPORT_SCORER_ID` | yes | Human Passport Stamps API v2 credentials from the developer portal. The scorer's threshold is the deployment's bar for new authors. |
| `PASSPORT_LOOKUPS_PER_HOUR` | no | Lookup budget, default 100. |
| `KUBO_API` | yes | Kubo RPC, e.g. `http://kubo:5001/api/v0`. Kubo must be 0.43 or later with `Pubsub.Enabled: true`. |

The service exits non-zero if Kubo's pubsub is off or the graph is unreachable at start, and Compose restarts it. Once running, a lost graph or Kubo connection is retried with backoff; while it's down, announcements are dropped, not queued.

## `kubo` service (Compose)

`ipfs/kubo:v0.43` or later. Its init script sets `Pubsub.Enabled true`, publishes swarm port 4001 TCP/UDP, and keeps the RPC off the public internet except behind Caddy with basic auth. The site on Vercel reaches it there with private server env `KUBO_USERNAME` and `KUBO_PASSWORD`, which `getIPFS()` sends as basic auth, and `mimis-peer` reaches it directly on the internal network. A deployment that already runs Kubo elsewhere sets the same config there and points `KUBO_API` and the site's `PUBLIC_IPFS_API` at it.

## `scripts/block-author.ts`

```text
node scripts/block-author.ts <address> [--unblock] [--remote]
```

- Sets or removes `blockedAt` on the `User` with that lowercase address, creating the `User` under the `Users` root if missing.
- Uses `.env.local` and `assertLocalGraph`, the same pattern as `backfill-representations.ts`, and imports only files by their `.ts` paths, so plain Node runs it.
- Prints `blocked <address>`, `unblocked <address>`, or `unchanged <address>`.

## `network` remote query (site)

`src/lib/remotes/network.remote.ts`, a `query` taking no input and requiring a session:

```text
{
  peer: { online: boolean, peers: number | null, seenAt: string | null },
  mine: Array<{ cid, device, sequence, announcedAt: string | null, announcedTo: number | null }>,
  collected: Array<{ cid, author, device, sequence, arrivedAt }>, // newest first, at most 20
}
```

`online` is `seenAt` under 60 s old. `mine` is the signed-in user's Updates published through this deployment, newest first, at most 20.

## `/network/` view

- Reads the `network` query.
- Shows the peer status line, "Your Updates" with an announced/not-announced state, and "Collected" with each row linking to `/?author=<author>&device=<device>`.
- Says "The network peer is offline" when `online` is false. Publishing elsewhere in the app is unaffected (FR-013).
