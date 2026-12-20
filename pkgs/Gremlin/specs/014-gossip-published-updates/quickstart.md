# Quickstart: Gossip Published Updates Between Peers

**Feature**: [spec.md](spec.md) · **Contracts**: [messages](contracts/messages.md), [operations](contracts/operations.md)

These checks prove the feature end to end with two or three local deployments. Automated tests (see [plan.md](plan.md#testing)) cover the same rules faster. This guide is for the manual walkthrough.

## Prerequisites

- Docker with Compose, Node 24, pnpm, and dependencies installed inside `pkgs/Gremlin`.
- `pnpm build:peer` has produced `build/peer/main.js`.
- For automated tests, a pubsub-enabled Kubo on `localhost:5001` beside the test JanusGraph: `docker run -d --name kubo-test -p 5001:5001 ipfs/kubo:v0.43.2`, then `docker exec kubo-test ipfs config --json Pubsub.Enabled true && docker restart kubo-test`. Tests that need pubsub skip themselves when it's off.
- Schema applied to each graph: `scripts/janus-schema.sh` (define, then enable until all indexes are `ENABLED`).

## Two deployments on one machine

```sh
# A and B each get their own janusgraph, kubo and mimis-peer, on separate ports
docker compose -p mimis-a up -d janusgraph kubo mimis-peer
docker compose -p mimis-b -f docker-compose.yaml -f config/peer/compose.b.yaml up -d janusgraph kubo mimis-peer
# Peer the two Kubos so the test doesn't depend on the public DHT
docker compose -p mimis-a exec kubo ipfs swarm connect "$(docker compose -p mimis-b exec kubo ipfs id -f '<addrs>' | head -1)"
```

Run the site twice (`pnpm dev --port 5173` against A's env, `--port 5174` against B's).

## Scenarios

1. **Publish reaches the other deployment (US1, SC-001)**: Sign in on A and publish `/docs/a.txt`. Within 30 s, B's `/network/` lists the Update under "Collected", and `http://localhost:5174/docs/a.txt?author=<address>&device=<device>` shows the file. A's `/network/` shows the Update as announced to 1 peer.
2. **Late joiner catches up (US2, SC-002)**: Stop B's peer, publish again on A, then start B's peer. Within 60 s of it seeing A, B records the new sequence. Then bring up a third deployment C, let it collect, stop A, start a fresh B graph, and confirm B catches up from C alone.
3. **Junk changes nothing (US3, SC-003)**: From A's Kubo, publish each of the following with `ipfs pubsub pub /mimis/1/updates`:
   - a 2 KiB blob
   - a non-CBOR string
   - an `update` naming a raw-bytes CID
   - an `update` naming an Update with a re-encoded, altered `sequence`
   - an `update` with an unserved CID

   B records none of them, and its peer log shows one drop reason for each.
4. **Blocklist and Passport (FR-016, FR-017, SC-008)**: On B, run `node scripts/block-author.ts <A's address>`. Publish on A and confirm B records nothing new. Unblock and publish again, and it's recorded. For Passport, give B a scorer key, publish on A as an address with a passing Passport, and confirm B records it. Then run `node scripts/gossip-flood.ts 25` against B (25 fresh keys with no Passport) and confirm no new `User`s and at most 25 lookups.
5. **Offline peer (FR-013, SC-005)**: Stop A's `mimis-peer` and `kubo`. Publishing on A still succeeds in the usual time, and `/network/` says the peer is offline.

## Expected automated runs

```sh
npx vitest --run --project server src/lib/gossip.test.ts src/peer
```

These run against real Kubo and JanusGraph containers, following the local test recipe in project memory.
