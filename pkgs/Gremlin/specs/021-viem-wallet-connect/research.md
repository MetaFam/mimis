# Research: A Lightweight Wallet Connection in Place of AppKit

## R1. What carries wallet requests once AppKit and wagmi are gone

**Decision**: Viem's `createWalletClient({ account, chain: mainnet, transport: custom(provider) })` over whichever EIP-1193 provider the visitor chose. `signMessage` (SIWE) and `signTypedData` (Updates) become client calls, and `getConnection` becomes the module's own `$state`.

**Rationale**: Viem is already a dependency. The server already verifies with it (`verifyMessage`, `viem/siwe`), and `updates.ts` builds typed data with it. A browser wallet and a WalletConnect session both expose an EIP-1193 `request`, so one code path serves both. wagmi adds connectors, a store and reconnection logic that this site needs only a sliver of.

**Alternatives considered**:

- Keep `@wagmi/core` without AppKit: it still brings connectors and their WalletConnect dependency for little gain.
- Raw `provider.request` without viem: we would have to hand-encode `eth_signTypedData_v4`, including bigint and JSON serialization, which viem already does correctly.

## R2. How browser wallets are found

**Decision**: EIP-6963 discovery through `mipd`'s `createStore()`, which is already installed as a wagmi dependency and becomes a direct one (≈1 KB). `window.ethereum` is a fallback, listed as "Browser wallet" only when nothing announces itself (spec edge cases). Each wallet is remembered by its `info.rdns`.

**Rationale**: EIP-6963 is how current extensions (MetaMask, Rabby, Coinbase, Rainbow, Brave and others) announce themselves by name and icon without fighting over `window.ethereum`. `mipd` is wevm's own typed store for it, the same authors as viem. Announcements answer `eip6963:requestProvider` synchronously, so restoring a remembered wallet on load needs no timeout.

**Alternatives considered**: A hand-written listener is about 15 lines. It is equally viable, but it would duplicate the types and dedup logic `mipd` already provides (Principle II: prefer an existing dependency).

## R3. How phone wallets pair

**Decision**: `@walletconnect/universal-provider` (2.26), dynamically imported from `src/lib/wallet/phone.ts` only when "Phone wallet" is chosen or a remembered pairing is restored.

- `UniversalProvider.init({ projectId, metadata })` restores a stored session by itself.
- `connect({ optionalNamespaces: { eip155: { chains: ['eip155:1'], methods: ['personal_sign', 'eth_signTypedData_v4', 'eth_accounts', 'eth_chainId'], events: ['accountsChanged', 'chainChanged'] } } })` makes a new pairing.
- The `display_uri` event carries the pairing URI for the QR code and the app links.
- Requests go through `provider.request(args, 'eip155:1')`. A thin adapter makes this an EIP-1193 `request` for viem's `custom()` transport, and forwards `accountsChanged` and `session_delete`/`disconnect`.

**Rationale**: `@walletconnect/ethereum-provider`, the usual EIP-1193 wrapper, now depends on `@reown/appkit` (1.8.19) for its QR modal. Using it would bring back the package this feature removes. The universal provider has no AppKit dependency. Dynamic import keeps its relay and crypto code (the bulk of the remaining weight) out of every page load (FR-011, SC-001).

**Alternatives considered**:

- `ethereum-provider` with `showQrModal: false`: AppKit would still be installed and, depending on the bundler, partly bundled.
- Raw `@walletconnect/sign-client`: the universal provider is a thin layer over it that already handles session restore and request routing; using sign-client directly would mean rewriting that layer.

## R4. QR code

**Decision**: `uqr` (zero dependencies, renders SVG), loaded alongside `phone.ts`.

**Rationale**: It produces an SVG string we can inline, and it is much smaller than `qrcode` (1.5, canvas and PNG paths, several dependencies).

**Alternatives considered**: `qrcode` is already transitively installed through AppKit, but it goes away with AppKit and is heavier.

## R5. The wallet registry for phone app links

**Decision**: When "Phone wallet" is chosen on a phone, fetch WalletConnect's Explorer API:

- `GET https://explorer-api.walletconnect.com/v3/wallets?projectId=…&entries=40&page=1&platforms=ios,android` (the platform matching the phone), with `AbortSignal.timeout(3000)`.
- Each listing gives `name`, `image_id` (logo at `/v3/logo/md/{image_id}?projectId=…`), `mobile.native` and `mobile.universal`.
- The app link is `{universal || native}wc?uri={encodeURIComponent(uri)}`, preferring universal links (more reliable on iOS).
- An "Other wallet" link (`wc:` URI as is, which Android hands to any installed wallet) and a "Copy pairing link" button are always shown, and are the only choices when the fetch fails or times out.

**Rationale**: This is the registry AppKit itself draws on (clarification Q3), fetched only after the visitor's choice and only on phones; a desktop shows the QR code alone. Results are not cached between visits (spec, Key Entities).

**Alternatives considered**: AppKit's newer `api.web3modal.org/getWallets` requires SDK-identifying headers meant for AppKit itself.

**Verified 2026-12-20** against a live response with the deployment's project id: the v3 endpoint answers 200 with `{ listings, count, total }` and the fields above. A missing link comes as `""` or `null` (TokenPocket, Fireblocks), and some wallets have only a universal link (Trezor Suite). `src/lib/wallet/explorer.fixture.json` holds five recorded listings. If the endpoint moves, keep the fallback behavior and change only the URL and field mapping in `registry.ts`.

## R6. Telling a phone from a desktop

**Decision**: `navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod/.test(navigator.userAgent)`, evaluated once, in `wallet.svelte.ts`.

**Rationale**: This drives two choices: whether to list "Phone wallet" when a browser wallet exists, and whether "Phone wallet" shows a QR code or app links. In both, a wrong guess only costs a tap or a scan, never access. Client Hints answer exactly this question where available, and iPads that report a desktop UA land on the QR path, which still works.

**Alternatives considered**: `matchMedia('(pointer: coarse)')` misclassifies touch laptops.

## R7. Loading only what is needed

**Decision**: There are three layers.

1. `wallet.svelte.ts` and `session.svelte.ts` are static and tiny: they hold the `$state`, the remembered-wallet key, the picker request, the error classes (`NoWallet`, `AccountChanged`, `PhoneUnreachable`), and the session's `whoami`/`logout` calls.
2. `browser.ts` (mipd, viem's wallet client) is imported on sign-in, or on load when a wallet is remembered. `viem/siwe` is imported by `session.svelte.ts` inside its sign-in function.
3. `phone.ts`, `registry.ts` and `uqr` are imported only for "Phone wallet" or a remembered pairing.

**Rationale**: This satisfies FR-011, SC-001 and SC-003 without a build-time flag. A first-time visitor downloads only the button.

Any class that static code checks with `instanceof` must live in layer 1. If `signin.ts` imported `PhoneUnreachable` from `phone.ts`, the WalletConnect provider would end up in the first download (analysis I1).

**Measurement**: Today's wallet weight is the sum of the chunks reachable from `appkit.ts` in `pnpm site:build`. Record it before removal and compare against the `browser.ts` chunk (quickstart §1).

## R8. Account changes, disconnects, and the session

**Decision**: The wallet connection and the session are separate states (clarification Q4; FR-006, FR-008).

| Wallet signal | Wallet connection | Remembered id | Session |
| --- | --- | --- | --- |
| `accountsChanged([])` from a browser wallet (locked or revoked; the two are indistinguishable) | `null` | kept, so a later unlock restores without a prompt | kept |
| `accountsChanged([b])` where `b` isn't `me` | address becomes `b` | kept | ended (`logout`), sign-in offered for `b` (FR-007) |
| A connection whose address isn't `me`, made to publish or on restore | set | set | ended, as above (spec edge case) |
| `session_delete` (pairing ended from the phone app) | `null` | forgotten | ended (US5 scenario 6) |
| The site's Disconnect button | `null` after `wallet_revokePermissions` (errors ignored) or `provider.disconnect()` | forgotten | ended |
| Pairing expired, or browser wallet absent, on load | `null` | kept (pairing: forgotten when `resume` finds no session) | kept |

The wallet module records why a connection was lost in `wallet.lost: 'locked' | 'ended' | null`. The session module (R12) ends the session only for `'ended'`, or when the address doesn't match `me`.

Restoring uses only `eth_accounts` and the stored pairing, neither of which prompts.

**Rationale**: Browsing needs only the session, and the wallet matters only when something must be signed (clarification Q4). Following the account's state rather than dialog events keeps what the uncommitted `SIWE.svelte` change achieved: a silent reconnect on load is picked up.

## R9. Error notes

**Decision**: `noteFor` in `signin.ts` gains two cases:

- `-32002` (request already pending): "Finish or dismiss the request open in your wallet."
- `NoWallet` (thrown by `connect()` when there is no choice to offer): "Signing in needs a wallet: a browser extension or, where offered, a phone wallet app."
- `PhoneUnreachable` (`phone.ts` wraps a relay connection failure in it, with `cause`): "Phone wallets can’t be reached right now."

All three classes are defined in `wallet.svelte.ts` (R7).

The welcome view's note links "a wallet" to `https://ethereum.org/wallets/find-wallet/` when it is the `NoWallet` note. Closing the picker or the pairing view resolves `connect()` to `null`, which maps to SIWE's existing `onclose`.

**Rationale**: Each failure has its plain message in one place, reusing the existing cause-chain walk.

## R10. Configuration

**Decision**: Rename `PUBLIC_APPKIT_PROJECT_ID` to `PUBLIC_WALLETCONNECT_PROJECT_ID` and make it `v.optional(v.string())`. When it is unset, "Phone wallet" is not offered (FR-001). The WalletConnect metadata becomes Mïmis's own: name "Mïmis", the site's origin, and its logo, replacing AppKit's "SvelteKit Example" boilerplate.

**Rationale**: The old name would describe a package that is no longer used. Deployments must rename the variable; quickstart §0 says so.

## R11. Testing approach

**Decision**:

- Browser-mode Vitest gets a test-only fake wallet, `src/lib/wallet/fakeWallet.ts`. It is an EIP-1193 provider backed by viem's `privateKeyToAccount`, so `personal_sign` and `eth_signTypedData_v4` return real signatures that `verifyMessage` and `recoverTypedDataAddress` accept (Principle III: real encodings).
- It announces itself over `eip6963:announceProvider`, can emit `accountsChanged`, and can reject with 4001 or -32002 on demand.
- The phone path mocks `#lib/wallet/phone.js` at the module boundary, since tests cannot reach the relay. `registry.ts` is tested against a recorded Explorer response, including timeout and error fallbacks.
- `SIWE.stub.svelte` and the Welcome and page tests are unchanged, because SIWE's props are kept (FR-012).
- The session module is tested in the browser project with `whoami`, `logout` and `fetch` (nonce and verify) mocked. The verify mock checks the real signature with `verifyMessage`.

**Known limitation, unchanged**: `/api/auth/verify` uses ECDSA `verifyMessage`. Smart-contract wallets (ERC-1271), which some phone wallets create, fail verification today and will continue to fail. Supporting them is a separate change, which would need a public client and an RPC endpoint.

## R12. Who owns the session

**Decision**: A static `#lib/wallet/session.svelte.ts` owns the signed-in address and its rules, once for the whole app.

- `session.me` is `$state`.
- `session.resume()` calls `whoami()` once per page load (a shared promise) and sets `me` from the session alone, whatever the wallet's state (FR-006).
- `session.signIn()` runs the SIWE flow (nonce → `createSiweMessage` → `wallet.signMessage` → `/api/auth/verify`) that `SIWE.svelte` holds today.
- `session.signOut()` calls `logout()` and sets `me = null`.
- One `$effect.root` applies R8's rules. It ends the session when `wallet.connection?.address` differs from `me`, or when `wallet.lost === 'ended'`.

`SIWE.svelte` becomes a view over `session` and `wallet`: it keeps its props, binds `me` to `session.me`, and maps errors to notes.

**Rationale**: Welcome and the page each mount a `SIWE`. With per-instance logic, `whoami` and `logout` ran once per instance, and the two instances could disagree (analysis I2). The session is app-wide state, like the wallet, so it gets one owner. The SIWE flow moves with it, so the publish dialog's Connect, which may lead to a sign-in after an account switch, uses the same code.

**Alternatives considered**: Only the instance with `button` enabled applies the rules. That is fragile: Welcome renders without a button, and only one of the two instances may be mounted.

## R13. The picker opens at once

**Decision**: On sign-in, `connect()` sets `picking` with `choices: 'loading'` before it awaits `import('./browser.js')`. The dialog therefore opens immediately with "Looking for wallets…", and the choices fill in when the chunk arrives (usually under 100 ms; it is small).

On a phone, `picking` is set only if the import takes longer than 200 ms; otherwise the wallet is asked for directly (FR-003). If, once loaded, the browser wallet is the only choice, the dialog closes and the wallet is asked directly.

There is no prefetch on hover or focus, which would load wallet code before the visitor presses sign-in and so break FR-011.

**Rationale**: This meets SC-002's 0.2 s target on any network without loading wallet code early (analysis U2).

## R14. Remembering a pairing in progress

**Decision**:

- `remember('phone')` runs when "Phone wallet" is chosen, before the pairing is approved.
- Closing the pairing view, or a rejected or unreachable pairing, calls `forget()`.
- On load, a remembered `'phone'` calls `resume`. If the universal provider has an approved session (approved in the wallet app while the tab was unloaded), the visitor is connected and the session rules apply. Otherwise the id is forgotten without error.

**Rationale**: This covers the spec edge case where a phone visitor approves in the wallet app while the browser unloads the tab (analysis U1).
