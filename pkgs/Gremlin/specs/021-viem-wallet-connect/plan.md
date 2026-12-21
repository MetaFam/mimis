# Implementation Plan: A Lightweight Wallet Connection in Place of AppKit

**Branch**: `021-viem-wallet-connect` (not created; work continues on `master`) | **Date**: 2026-12-20 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/021-viem-wallet-connect/spec.md`

## Summary

AppKit, its wagmi adapter, and wagmi itself are removed. In their place is one small, app-wide wallet module built on viem.

1. **One wallet state, one session state**:
   - `#lib/wallet/wallet.svelte.ts` holds `connection` (and why it was `lost`) as `$state`, plus `connect`, `restore`, `disconnect`, `signMessage` and `signTypedData` (contracts/wallet.md).
   - `#lib/wallet/session.svelte.ts` holds `me`, `resume` (one `whoami` per load), `signIn` (the SIWE flow, moved out of `SIWE.svelte`), `signOut`, and the rules that join the two states (contracts/session.md, R12).
   - The welcome view, page menu, and publish dialog all read the same states, so listeners, `whoami` and `logout` each run once.
2. **Browser wallets**: these are found by EIP-6963 through `mipd`, with `window.ethereum` as the fallback. Requests go through viem's `createWalletClient` over `custom(provider)` (R1, R2).
3. **Phone wallets**: these pair through `@walletconnect/universal-provider`, imported only on demand. The QR code is rendered with `uqr`, and phone app links come from WalletConnect's Explorer registry with a 3 s fallback. `@walletconnect/ethereum-provider` is avoided because it depends on `@reown/appkit` (R3, R4, R5).
4. **Picker**: `WalletPicker.svelte` is a `<dialog>` mounted once in the root layout. On desktop it opens at once and fills in the wallets when they're found; on a phone that has a browser wallet it goes straight to that wallet (R6, R13, clarification Q2).
5. **Lazy layers**: a first-time visitor downloads only the button. The wallet core loads on sign-in or when a wallet is remembered, and pairing code loads only for "Phone wallet" (R7).
6. **Session rules**: the session alone signs a visitor in, whatever the wallet's state. A locked or revoked browser wallet only shows as not connected. An account switch, the Disconnect button, or a pairing ended from the phone app signs the visitor out. Restoring uses only non-prompting `eth_accounts` and a stored pairing, and a pairing is remembered from the moment it is chosen (R8, R14, clarification Q4).
7. **Interfaces kept**: `SIWE.svelte` becomes a thin view over `session` and `wallet`, keeping its props and `open()`, so Welcome, the page, and their tests and stub are unchanged apart from `<appkit-button>` being replaced by the shortened address and Disconnect (FR-012).
8. **Configuration**: `PUBLIC_APPKIT_PROJECT_ID` becomes the optional `PUBLIC_WALLETCONNECT_PROJECT_ID`. When unset, "Phone wallet" is hidden (R10).

## Technical Context

**Language/Version**: TypeScript 6, Svelte 5 runes (`$state`, `$derived`, `$effect`)

**Primary Dependencies**:

- Removed: `@reown/appkit`, `@reown/appkit-adapter-wagmi`, `@reown/appkit-wallet-button`, `@wagmi/core`, `wagmi`.
- Kept: `viem` 2.45 (wallet client, `viem/siwe`).
- Added: `mipd` 0.0.7 (EIP-6963 store), `@walletconnect/universal-provider` 2.26 (lazy), `uqr` 0.1 (lazy).

**Storage**: Browser only. `localStorage['mimis.wallet']` holds the remembered wallet id, and the universal provider keeps its own `wc@2:` session keys. Nothing changes on the server or in the graph.

**Testing**: Vitest 4 browser mode (Chromium) with a test-only EIP-1193 fake wallet backed by viem's `privateKeyToAccount`, which produces real signatures. `#lib/wallet/phone.js` is mocked at the module boundary because the relay can't be reached from tests. `registry.ts` is tested against a recorded Explorer response, plus timeout and error cases (R11).

**Target Platform**: Evergreen desktop browsers with extension wallets, phone browsers (iOS Safari, Android Chrome), and wallet apps' in-app browsers.

**Project Type**: Web application (a single SvelteKit app)

**Performance Goals**:

- The wallet code loaded before "Phone wallet" is ≤10% of today's AppKit chunks (SC-001).
- The picker opens in under 0.2 s and the wallet prompt in under 1 s (SC-002).
- There are zero third-party requests on load (SC-003).

**Constraints**:

- No wallet code runs during server-side rendering.
- The SIWE server endpoints are unchanged (FR-004).
- An Update signature is never submitted for an account other than the signed-in one (spec edge case).

**Scale/Scope**:

- Source changes: 9 files new (`wallet.svelte.ts`, `session.svelte.ts`, `browser.ts`, `phone.ts`, `registry.ts`, `WalletPicker.svelte`, `src/assets/phone.svg`, `src/assets/wallet.svg`, and the test helper `fakeWallet.ts`, with its recorded `explorer.fixture.json`), 7 changed (`SIWE.svelte`, `PublishDialog.svelte`, `Welcome.svelte`, `signin.ts`, `+layout.svelte`, `env.ts`, `package.json`), and 1 deleted (`appkit.ts`).
- Test changes: the SIWE and PublishDialog tests are rewritten, `dialogChrome` gets its mock updated, and there are new tests for the wallet and session modules, the picker, the registry, and `signin.ts`.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
| --- | --- | --- |
| I. Public Collaboration | ✅ | Every Update is still signed by the author's Ethereum account (EIP-712), and SIWE verification is unchanged. The only data stored is a wallet identifier in the visitor's own browser. WalletConnect's relay only carries signing requests: it is a transport, not a trusted server, and it is optional (FR-001). |
| II. Succinct Code | ✅ | Five packages and their large transitive tree go. The added code is one state module and three lazily loaded modules, each with one job. `mipd` and viem are reused instead of hand-rolling EIP-6963 or typed-data encoding. `ethereum-provider` was rejected because it would bring AppKit back. Registry responses of an unexpected shape throw. |
| III. Thorough Tests | ✅ | Tests come first. The session module's rules get one test per row of contracts/session.md, including two mounted `SIWE` instances making one `whoami` and one `logout`. The fake wallet produces real signatures, which the real `verifyMessage` and `recoverTypedDataAddress` check (no hand-written fixtures). Every acceptance scenario and edge case gets a browser test: multiple announcements, the injected fallback, rejection (4001), a pending request (-32002), `NoWallet`, account switch, disconnect from the wallet, an account change during publish, picker close, and registry timeout. |
| IV. Minimal Comments | ✅ | Expected why-comments: why not `ethereum-provider` (it depends on AppKit), why `eth_accounts` and never `eth_requestAccounts` in `restore`, why `signTypedData` re-checks the account, and why the account's state is followed rather than dialog events. |

**Post-design re-check** (after clarification Q4 and analysis I1, I2, U1, U2): ✅ There are no violations. `session.svelte.ts` is the one new module; it removes duplicated per-instance logic rather than adding a layer (R12). The error classes stay in the static module, so `signin.ts` pulls in no lazy code (R7). Each new module has one job, and none wraps another for its own sake. `wallet.svelte.ts` is split from `browser.ts`/`phone.ts` only so the heavy parts load lazily (FR-011), which the spec requires.

## Project Structure

### Documentation (this feature)

```text
specs/021-viem-wallet-connect/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── wallet.md
│   ├── siwe-component.md
│   └── registry.md
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks
```

### Source Code (repository root)

```text
src/
├── env.ts                               # PUBLIC_APPKIT_PROJECT_ID → optional PUBLIC_WALLETCONNECT_PROJECT_ID
├── routes/
│   └── +layout.svelte                   # + <WalletPicker/>
└── lib/
    ├── appkit.ts                        # deleted
    ├── signin.ts                        # noteFor: + -32002, + NoWallet
    ├── signin.test.ts                   # + those cases, cause chains
    ├── wallet/
    │   ├── wallet.svelte.ts             # static: connection/picking $state, connect/restore/disconnect/sign*, remembered id
    │   ├── wallet.svelte.test.ts
    │   ├── wallet.phone.svelte.test.ts   # phone pairing, with phone.js & registry.js mocked
    │   ├── session.svelte.ts            # static: me, resume (one whoami), signIn (SIWE flow), signOut, the joining rules
    │   ├── session.svelte.test.ts
    │   ├── browser.ts                   # lazy: mipd store → WalletChoice[], viem client over custom(provider), listeners
    │   ├── phone.ts                     # lazy: UniversalProvider init/connect/restore, EIP-1193 adapter, display_uri
    │   ├── registry.ts                  # lazy: walletApps(), appLink()
    │   ├── registry.test.ts
    │   └── fakeWallet.ts                # test-only EIP-1193 + EIP-6963 announcer over privateKeyToAccount
    └── components/
        ├── WalletPicker.svelte          # dialog: choices, QR (desktop) / app links (phone), close → null
        ├── WalletPicker.svelte.test.ts
        ├── SIWE.svelte                  # thin view over `session` & `wallet`; <appkit-button> → short address, Connect Wallet / Sign In, Disconnect
        ├── SIWE.svelte.test.ts          # rewritten against fakeWallet
        ├── PublishDialog.svelte         # wallet.connection / wallet.signTypedData; Connect button
        ├── PublishDialog.svelte.test.ts # @wagmi/core & appkit mocks → reactive wallet stand-in
        ├── PublishDialog.wallet.svelte.test.ts # end-to-end with the real wallet module & fakeWallet
        ├── dialogChrome.svelte.test.ts  # appkit mock → wallet module
        └── Welcome.svelte               # NoWallet note links to ethereum.org's wallet finder
```

**Structure Decision**: This is a single SvelteKit app. The wallet code gets its own `src/lib/wallet/` folder because it is now four modules with a shared state, split by load time. The UI stays in `src/lib/components/`.

## Spec Note

User Story 2 scenario 2 ("wallet has switched to another account → mismatch note") predates clarification Q4 and FR-007. Under FR-007 a switch before publishing ends the session, so the mismatch note can only appear for a switch made *while* the signature is pending (`AccountChanged`). The contracts follow FR-007, and the scenario has been reworded to match (analysis I4).

## Complexity Tracking

There are no constitution violations to justify.
