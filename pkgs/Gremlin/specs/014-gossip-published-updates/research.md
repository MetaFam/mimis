# Research: Gossip Published Updates Between Peers

**Feature**: [spec.md](spec.md) · **Plan**: [plan.md](plan.md)

## R1. The gossipsub stack: Kubo's pubsub, not a second libp2p node

- **Decision**: Use the deployment's Kubo node as the gossipsub peer, with `Pubsub.Enabled: true` and the default `Pubsub.Router: gossipsub`. Publish and subscribe go through Kubo's RPC (`pubsub/pub`, `pubsub/sub`, `pubsub/peers`) with the `kubo-rpc-client` the app already uses. Require Kubo 0.43 or later.
- **Rationale**: Kubo already runs go-libp2p-pubsub's gossipsub, already has a swarm identity, NAT traversal, and DHT, and already holds the blocks collectors fetch. A second libp2p node would need its own identity, transports, peer discovery, and resource limits, and would still have to fetch blocks from Kubo. `pkgs/granite` already announces over Kubo pubsub, so this has been done in this repo before. Kubo 0.43 fixes CVE-2026-46679, where a peer could exhaust a node's memory with unique topic names. That bug only affects nodes with pubsub turned on, which ours will be. ([Kubo v0.43 changelog](https://raw.githubusercontent.com/ipfs/kubo/master/docs/changelogs/v0.43.md))
- **Alternatives considered**: js-libp2p 3 with `@libp2p/gossipsub` in a Node sidecar. It's current and maintained, but means running and securing a second node. A browser js-libp2p node was ruled out by clarification Q1.

## R2. Where the peer's code runs

- **Decision**: A small long-running Node 24 process, `mimis-peer`, ships as a Docker Compose service beside `janusgraph` and `kubo`. It is built from `src/peer/main.ts` with a Vite SSR build (`vite.peer.config.ts`), so `#lib/*.js` imports resolve exactly as they do under Vitest.
- **Rationale**: The site runs on Vercel functions, which can't hold a `pubsub/sub` stream open. The peer needs one process that stays subscribed, polls topic peers, and runs the re-announce timer. A Vite build reuses `received.ts`, `updates.ts`, and `mst.ts` without a second toolchain.
- **Consequence**: the code the peer imports must not pull in `$app/env` (`settings.svelte.ts`). `mergeUser` and `mergeDevice` move from `janusgraph.ts` to a new settings-free `src/lib/server/devices.ts`. `kuboBlocks` takes an RPC client as a parameter, so the peer can pass its own client built from `KUBO_API`.
- **Alternatives considered**: adapter-node, running the whole SvelteKit server as the peer, which is heavy and drags in every route. Node type stripping without a build, which can't map `#lib/x.js` onto `x.ts`.

## R3. Announcing on publish

- **Decision**: After `commitPublish` commits, the site makes one `pubsub/pub` call through the Kubo RPC it already uses for blocks. The call has a 5-second timeout and swallows errors. On success it sets `announcedAt` and `announcedTo` (the topic's peer count from `pubsub/peers`) on the Update vertex. The periodic re-announce (R6) covers any publish whose announcement failed.
- **Rationale**: Kubo is part of the deployment's peer (FR-002), and the site can already reach it. There's no need to queue anything through the peer process or to poll the graph for new Updates. Announcing outside the publish transaction keeps SC-005: publishing waits on nothing new, because the announcement runs after the response is sent (`waitUntil`) or is capped at 5 seconds.
- **Also from the browser** (clarified 2026-12-20, "Both"): when `settings.useKubo` is on, `PublishDialog` calls `mirror()` after `commitPublish` returns. It pins the Update recursively on the user's local Kubo, which pulls the blocks from the site's node over bitswap, then publishes the same `update` message from there. The site's node stays the always-on mirror, and the user's node adds a copy and a voice that need no server. Pinning comes before announcing, so whoever hears the local announcement can fetch from that node. It's best effort with a 120 s cap, not awaited by the UI, and needs pubsub enabled on the local Kubo to announce. Collectors dedupe the two announcements by CID. Most of the time the browser's Kubo and the site's are the same node, which is both storage and gateway. Since `commit` pins the Update before it returns, `mirror()` checks for a recursive pin first and does nothing when the node already holds the Update. That way a single node never announces twice or spends a second message of its per-origin rate.
- **Alternatives considered**: the peer polling the graph for Updates with `source: 'publish'` that haven't been announced. That adds up to a polling interval of delay to SC-001's 30 seconds.

## R4. Wire format

- **Decision**: Messages are DAG-CBOR maps tagged `{ mimis: 1, kind }`, on topic `/mimis/1/updates`, and are rejected above 1 KiB. There are three kinds: `update` (an Update CID plus author, device, and sequence hints), `catch-up` (a request with no body), and `index` (a CID of an index MST). See [contracts/messages.md](contracts/messages.md).
- **Rationale**: DAG-CBOR and CIDs are what Updates already use, and `validateUpdate` already rejects malformed input by throwing. Announcements are left unsigned because the Update they name is signed (FR-006), so a signature on the message would prove nothing more. Kubo's message signing (`StrictSignatureVerification`) already authenticates the origin peer, which is what rate limiting needs (R7).

## R5. Catch-up: an index block, not a long reply message

- **Decision**: Each peer keeps an index, an atproto MST built with the existing `lib/mst.ts`, mapping `<address>@<device>` to the CID of that device's latest Update, for every device it has recorded whose author isn't blocked. The peer rebuilds it after each recording, debounced to 10 seconds, and pins the new root in place of the old one (`pin update`). A joining peer publishes `catch-up`, and each peer that hears it publishes `index` with its current root, at most once a minute for any one requester. The requester walks the MST with `mst.list`, skips CIDs it has already recorded (`updateByCid`), and passes the rest through the same verify, blocklist, Passport, and record path as announcements, at a fetch concurrency of 8. It walks at most one reply per responder per catch-up and at most 10,000 entries per reply, so one hostile index can't hold the queue for hours.
- **Rationale**: 10,000 devices at about 100 bytes each won't fit in a 1 KiB message. A content-addressed MST does fit, is paged into blocks under 1 MiB by construction, and needs no new protocol. The index is the peer's own data, not a copy of collected Updates, so FR-018 is unaffected.
- **Spec tension resolved**: FR-015 sends catch-up entries through FR-005 to FR-009. Applying FR-009's limit of 10 a minute per peer to catch-up entries would break SC-002's 60 seconds for any index with more than 10 entries. Catch-up entries are instead bounded by FR-015's one reply a minute per requester and by the fetch concurrency. FR-015 is amended to say so.
- **Alternatives considered**: a request/response libp2p protocol through `ipfs p2p`, which is experimental and only reachable as forwarded TCP streams. Replying with many `update` messages, which would flood the topic for every peer.

## R6. Joining, new-peer detection, and re-announcing

- **Decision**: The peer polls `pubsub/peers /mimis/1/updates` every 15 seconds. The first time it sees any peer after starting, and whenever it sees a peer ID it hasn't seen in the last hour, it publishes `catch-up`. Every 5 minutes it publishes `update` for the latest Update of each Device with `local: true`.
- **Rationale**: Kubo has no events for topic joins. Polling every 15 seconds keeps SC-002's 60 seconds with room to spare.

## R7. Rate limiting and abuse

- **Decision**: Limits are counted per origin peer ID (`from` on Kubo's pubsub messages): 10 `update` messages a minute and 1 `catch-up` a minute, each tracked in a sliding window. Anything over the limit is dropped before decoding. Fetches go through one queue with 8 slots and a 30-second timeout each. Failed CIDs are not remembered, so a later announcement retries them (FR-008). Successful ones are found by `updateByCid` before any fetch.
- **Rationale**: Origin peer IDs are signed by Kubo, so a relaying peer can't impersonate them. Gossipsub's own scoring, which Kubo runs, protects the mesh; these limits protect the graph and the fetches (FR-009, SC-006).

## R8. Blocklist

- **Decision**: An operator blocks an author by setting `blockedAt` on their `User` vertex, creating the vertex if it's missing, with `scripts/block-author.ts <address> [--unblock]`. The peer checks it before fetching, using the announcement hint as an early filter, and again on the verified author before recording. The index leaves blocked authors out.
- **Rationale**: A property in the graph is visible to the site and survives restarts, and blocking deletes nothing (FR-016). There's no operator UI in the app yet, so a script is the smallest interface that works.

## R9. New authors: Human Passport

- **Decision**: Before recording an Update whose verified author has no Updates in the graph yet, the peer checks the author's Human Passport score. It calls `GET https://api.passport.xyz/v2/stamps/{PASSPORT_SCORER_ID}/score/{address}` with `X-API-KEY: {PASSPORT_API_KEY}` and records only when `passing_score` is true. The result goes on the `User` vertex (`passportPassing`, `passportScore`, `passportCheckedAt`, `passportExpiresAt`). A passing result is trusted until `expiration_timestamp`. A failing result, a missing Passport, an HTTP error, or a malformed body counts as failing, and isn't looked up again for 24 hours. Lookups go through an in-memory budget of 100 an hour, safely under tier 1's 125 per 15 minutes, which leaves room for other uses of the key. Over budget, the Update is dropped unrecorded so a later announcement retries it. Authors who publish through the deployment are recorded by `commitPublish`, not by the peer, so they're never looked up. Authors already known are never re-gated.
- **Rationale**: The user wants Human Passport as the test of an Ethereum key. An hourly cap could be exhausted by any attacker with 20 fresh keys. A Passport costs real-world effort per key, which is the property the cap only approximated. The threshold belongs to the operator's scorer, so each deployment chooses its own bar. Caching on the `User` keeps lookups to about one per author per day, and the budget means a flood of fresh keys costs the deployment at most an hour's quota, never its whole key.
- **Alternatives considered**: Passport's onchain Decoder (`isHuman` and `getScore` on Optimism, Base, Arbitrum, and others). It needs no key and trusts only the chain, but only passes authors who have paid to push their Passport onchain, which is a minority. The user chose the Stamps API alone (2026-12-20); onchain can be added later. The Models API (`/v2/models/score/{address}`) scores any address from its transaction history with no user action, but it rewards on-chain activity rather than personhood and returns -1 for fresh keys. The hourly cap was replaced.
- **Sources**: [Stamps API v2 reference](https://docs.passport.human.tech/building-with-passport/stamps/passport-api/api-reference), [contract reference](https://docs.passport.human.tech/building-with-passport/stamps/smart-contracts/contract-reference), [Models API](https://docs.passport.human.tech/building-with-passport/models).

## R10. Status for users (FR-012)

- **Decision**: Every 15 seconds, along with the peer poll, the peer upserts one `Peer` vertex (`peerId`, `seenAt`, `peers`). A new `network` remote query reads it. The peer is online when `seenAt` is under 60 seconds old. The query also returns the signed-in user's own Updates with `announcedAt` and `announcedTo`, and the 20 most recently collected Updates (`source: 'gossip'`, ordered by `createdAt`). A new `/network/` view shows them, linking each to `mïmis://<author>@<device>/`.
- **Rationale**: The Vercel site can't reach the peer process directly. The graph is the one thing both of them can reach.

## R11. Finding other Mïmis peers

- **Decision**: The peer provides a rendezvous CID, the identity CID of the bytes `/mimis/1/updates`, through Kubo (`routing/provide`) every 6 hours. Every 10 minutes, while it has fewer than 3 topic peers, it runs `routing/findprovs` on that CID and `swarm/connect`s to the providers it finds. Operators can also list known Mïmis nodes in Kubo's `Peering.Peers`.
- **Rationale**: Gossipsub only meshes with peers it's already connected to, and Kubo doesn't seek out topic peers on its own. A DHT rendezvous needs no central server (Principle I), and `Peering.Peers` keeps known nodes connected regardless.

## R12. Telling devices apart: published here or collected

- **Decision**: New properties. On Update: `source` (`publish`, `record`, or `gossip`), `announcedAt`, `announcedTo`. On Device: `local: true`, set by `commitPublish`. Re-announcing and the index use `Device.local` and the existing latest-by-sequence lookup (`headOf`), so older sequences arriving late can't change which Update is latest (FR-011 already holds). New composite indexes: `updateByCid` (Update `cid`), `deviceByLocal` (Device `local`), and `updateBySource` (Update `source`).
