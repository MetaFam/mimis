# Data Model: A Lightweight Wallet Connection

Everything here lives in the browser. Nothing is added to JanusGraph, IPFS or the server's session.

## WalletChoice

This is one row of the picker. It is the spec's Discovered Wallet.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | A browser wallet's EIP-6963 `rdns` (e.g. `io.metamask`), `'injected'` for the `window.ethereum` fallback, or `'phone'` |
| `name` | `string` | The wallet's announced name, "Browser wallet", or "Phone wallet" |
| `icon` | `string` | A data URI from the announcement; `#assets/wallet.svg` for `'injected'`, `#assets/phone.svg` for `'phone'` |
| `provider` | `EIP1193Provider` | Present for browser wallets. For `'phone'` it is made on choice by `phone.ts` |

Validation and ordering:

- The list is unique by `id`.
- `'injected'` appears only when nothing announced itself.
- `'phone'` appears only when `PUBLIC_WALLETCONNECT_PROJECT_ID` is set and either the device is not a phone or no browser wallet was found (FR-003).
- Announced wallets come in announcement order, and `'phone'` comes last.

## Connection

This is `wallet.connection`, a `$state` in `wallet.svelte.ts` and the spec's Wallet Connection. It is `null` when disconnected. Alongside it, `wallet.lost: 'locked' | 'ended' | null` records why the last connection went away; it is reset to `null` on every new connection.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `WalletChoice['id']` | Which wallet |
| `address` | `` `0x${string}` `` | The first of `eth_accounts`/`eth_requestAccounts`, checksummed |
| `chainId` | `number` | From `eth_chainId`. It is used in the SIWE message only, and no switch is ever requested |
| `client` | `WalletClient` | A viem client over the provider, rebuilt when `address` changes |

### State transitions

```text
            connect(choice) ─ eth_requestAccounts ─┐
null ───────────────────────────────────────────── ▶ Connection
  ▲  restore() ─ eth_accounts non-empty ───────────┘     │
  │                                                      │ accountsChanged([a′]) → address = a′
  │                                                      │
  ├── accountsChanged([])            → lost = 'locked'  (remembered id kept)
  └── session_delete │ disconnect()  → lost = 'ended'   (remembered id forgotten)
```

- `connect()` resolving to `null` (the picker or pairing was closed) leaves the state as it was.
- A rejected request (4001), a pending one (-32002), or no choices (`NoWallet`) throws to the caller, and the state is unchanged.

## RememberedWallet

| Key | Value | Lifetime |
| --- | --- | --- |
| `localStorage['mimis.wallet']` | a `WalletChoice['id']` | Set on a successful browser-wallet connect, or when "Phone wallet" is chosen (before approval, research R14). Removed by disconnect, `session_delete`, a closed, rejected or unreachable pairing, or a remembered `'phone'` whose `resume` finds no session. An empty `accountsChanged` (locked) keeps it. |

The WalletConnect pairing keeps its own session in IndexedDB/localStorage under the `wc@2:` keys, which the universal provider manages. `disconnect()` clears that session through `provider.disconnect()`.

This is an identifier only, not private data (Principle I).

## Session

This is `session` in `session.svelte.ts` (research R12). It is the signed-in address, independent of the wallet except where the rules below join them.

| Field | Type | Notes |
| --- | --- | --- |
| `me` | `` `0x${string}` `` \| `null` | Set by `resume()` from `whoami()` alone, or by `signIn()`. Cleared by `signOut()` |

### Rules (one `$effect.root`, applied once per app)

| When | Then |
| --- | --- |
| `me` is set and `wallet.connection.address` ≠ `me` (case-insensitive) | `signOut()`. The connected wallet is kept, and sign-in is offered for its account |
| `me` is set and `wallet.lost === 'ended'` | `signOut()` |
| `wallet.lost === 'locked'`, or the wallet is absent on load | nothing: `me` is kept |

## WalletApp

This is one phone-wallet app from the registry, the spec's Wallet App Entry. It is held for the open pairing view only.

| Field | Type | Notes |
| --- | --- | --- |
| `id` | `string` | Explorer listing id |
| `name` | `string` | |
| `icon` | `string` | `https://explorer-api.walletconnect.com/v3/logo/md/{image_id}?projectId=…` |
| `link` | `string` | `mobile.universal` if present, else `mobile.native`. A listing with neither is dropped |

The open link is built by `appLink` ([contracts/registry.md](contracts/registry.md)).

## Pairing

This is the spec's Phone Pairing, the universal provider's session. Only its effects are modelled here:

- `uri: string | null`: the current `wc:` pairing URI from `display_uri`, shown as a QR code (desktop) or used in the app links (phone). It clears when the pairing is approved or closed.
- A pairing restored by `UniversalProvider.init` behaves as `restore()` with `id: 'phone'`.
