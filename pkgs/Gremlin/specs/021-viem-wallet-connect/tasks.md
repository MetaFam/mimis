---

description: "Task list for 021 A Lightweight Wallet Connection in Place of AppKit"
---

# Tasks: A Lightweight Wallet Connection in Place of AppKit

**Input**: Design documents from `specs/021-viem-wallet-connect/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/wallet.md](contracts/wallet.md), [contracts/session.md](contracts/session.md), [contracts/siwe-component.md](contracts/siwe-component.md), [contracts/registry.md](contracts/registry.md), [quickstart.md](quickstart.md)

**Tests**: Tests are MANDATORY (Constitution III). Every story's test tasks are written first and seen to fail.

**Organization**: Tasks are grouped by user story so each can be implemented and tested on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies).
- **[Story]**: Which user story the task belongs to (US1–US5).

## Conventions for every task

- **Code style**:
  - Two-space indent and no semicolons.
  - `if(`/`for(`/`catch(` with no space before the parenthesis.
  - Single-expression arrow bodies wrapped in parens, with the body on its own line.
  - `.method()` chain continuations not indented.
  - Trailing commas on entries that sit on their own line.
  - `#lib/…` imports with `.js` extensions.
  - Real Unicode glyphs (… ✘ ⇒) in text, never ASCII stand-ins.
- **Test projects**: files named `*.svelte.test.ts` run in the browser project and are compiled by Svelte, so they may use `$state` (`pnpm vitest --run --project client <file>`). Other `*.test.ts` files run in node (`pnpm vitest --run --project server <file>`).
- **Comments**: only for a non-obvious *why* (Constitution IV). The expected ones are named in the tasks.
- **Signing in tests**: signatures always come from `src/lib/wallet/fakeWallet.ts` (real keys via viem's `privateKeyToAccount`). They are checked with real `verifyMessage` / `recoverTypedDataAddress`. Never stub a signature string.
- **Uncommitted work**: `SIWE.svelte` and `SIWE.svelte.test.ts` hold uncommitted changes (reacting to the account's state rather than dialog events). Their behavior, picking up a silent reconnect on load, carries into the new modules, and their text is superseded by T019 and T014. Commit or stash them before starting, so they stay in history.
- **Mocking the env and `isPhone`** (revised during T006: `vi.resetModules()` returns the same module instance in Vitest's browser mode, so modules can't be reloaded per case): `vi.mock` applies to a whole file, and a mocked module's exports are copied once when it loads (revised during T043: mutating the factory's object, or a getter on it, changes nothing), so the project id is fixed per file. src/lib/wallet/wallet.svelte.test.ts mocks it unset and holds the no-project-id cases; src/lib/wallet/wallet.phone.svelte.test.ts mocks it as `'test'`. `isPhone()` is a function that reads `navigator` when called, so cases stub `navigator.userAgentData`/`navigator.userAgent` with `Object.defineProperty`. `browser.ts` discovers wallets afresh on every call, keeping no state between tests. Module state is reset between cases through the public API (`disconnect()`, `picking.close()`). A slow first import of `browser.js` can only be staged in a file of its own (`wallet.slow.svelte.test.ts`).
- **Two states**: `wallet` (connection) and `session` (signed-in address) are separate. Only the rules in [contracts/session.md](contracts/session.md) join them (research R8, R12).

---

## Phase 1: Setup

**Purpose**: A known-good baseline and the new dependencies, with nothing removed yet.

- [X] T001 Run `pnpm vitest --run --project client src/lib/components/SIWE.svelte.test.ts src/lib/components/PublishDialog.svelte.test.ts src/lib/components/dialogChrome.svelte.test.ts src/lib/components/Welcome.svelte.test.ts src/lib/components/SessionBoundary.svelte.test.ts 'src/routes/[...path]/page.svelte.test.ts'` and `pnpm vitest --run --project server src/lib/signin.test.ts`, then record the pass/skip counts in this line. Baseline 2026-12-20: client 316 passed, 8 skipped (6 files), with 2 unhandled Svelte `invariant_violation` ("Batch has scheduled effects") errors from 'src/routes/[...path]/page.svelte.test.ts' that predate this feature; server 8 passed (1 file).
- [X] T002 Measure the AppKit baseline per [quickstart.md](quickstart.md) §1. Run `pnpm site:build`. Under `.svelte-kit/output/client/_app/immutable/`, find the chunks that `SIWE.svelte`'s dynamic `import('#lib/appkit.js')` pulls in: those containing `@reown`, `@wagmi`, `wagmi` or `@walletconnect` code, found with `grep -l` over the chunk files. Sum them and record the total in KB, raw and gzip, in this line. Baseline 2026-12-20, from `.vite/manifest.json` (the `appkit` chunk and its imports): loaded on first use, 1,117.6 KB raw / 329.4 KB gzip (static imports); reachable in all, 3,329.2 KB / 940.5 KB gzip (138 chunks).
- [X] T003 Run `pnpm add mipd uqr @walletconnect/universal-provider` and check that `pnpm-lock.yaml` updates cleanly. Remove nothing yet (T052 does that).
- [X] T004 [P] In src/env.ts add `PUBLIC_WALLETCONNECT_PROJECT_ID: { schema: v.optional(v.string()), description: 'WalletConnect project id; phone-wallet pairing is offered only when set', public: true, static: true }`. Leave `PUBLIC_APPKIT_PROJECT_ID` until T052. In wrangler.jsonc add `"PUBLIC_WALLETCONNECT_PROJECT_ID"` with the value of `PUBLIC_APPKIT_PROJECT_ID`.

---

## Phase 2: Foundational (blocks all stories)

**Purpose**: The test wallet, the static wallet module (state, error classes, remembered id), and the error notes.

### Tests (write first, see them fail)

- [X] T005 [P] Create src/lib/wallet/fakeWallet.ts. It is test-only and never imported by app code. It exports `KEY_A` and `KEY_B` (two fixed private keys) and `fakeWallet({ key = KEY_A, rdns = 'test.fake', name = 'Fake Wallet', icon = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>', chainId = 1 })`, which returns:
  - `provider`, an EIP-1193 `{ request, on, removeListener }` answering:
    - `eth_accounts`: the current accounts, `[]` until connected.
    - `eth_requestAccounts`: connects and returns the accounts.
    - `eth_chainId`: the chain id as hex.
    - `personal_sign`: `account.signMessage({ message: { raw: params[0] } })`.
    - `eth_signTypedData_v4`: `JSON.parse(params[1])`, then `account.signTypedData`.
    - `wallet_revokePermissions`: disconnects, then emits `accountsChanged([])`.
    - Anything else throws `{ code: 4200 }`.
  - `requests`: a list of every method called, in order.
  - `rejectNext(code)`: the next request throws `Object.assign(new Error('rejected'), { code })`.
  - `hold()` / `release()`: the next request waits until `release()`.
  - `switchTo(key)`: changes the account and emits `accountsChanged([address])`.
  - `lock()`: accounts become `[]` and `accountsChanged([])` is emitted.
  - `connected`: a settable boolean for pre-connecting.
  - `address`: the current account, checksummed.
  - `announce()`: dispatches `eip6963:announceProvider` with `{ info: { uuid, name, icon, rdns }, provider }`, and again on every `eip6963:requestProvider`.
  - `remove()`: stops announcing.
- [X] T006 [P] Create src/lib/wallet/wallet.svelte.test.ts (browser project) with the foundational cases:
  - `wallet.connection`, `wallet.lost` and `wallet.picking` start `null`.
  - `remembered()`, `remember(id)` and `forget()` read, write and remove `localStorage['mimis.wallet']`.
  - `isPhone` is true for Android and iPhone user agents and false for desktop Chrome, using the stub, `vi.resetModules()` and re-import pattern from the Conventions.
  - `signMessage` and `signTypedData` throw `Error('No wallet is connected.')` when `connection` is `null`.
  - `NoWallet`, `AccountChanged` and `PhoneUnreachable` are each `instanceof Error`, with distinct `name`s.
- [X] T007 [P] In src/lib/signin.test.ts add:
  - `{ code: -32002 }`, given directly and as a `cause` two levels deep, gives "Finish or dismiss the request open in your wallet.".
  - `new NoWallet()` gives "Signing in needs a wallet: a browser extension or, where offered, a phone wallet app.".
  - `new PhoneUnreachable('…', { cause })` gives "Phone wallets can’t be reached right now.".
  - A 4001 nested under a -32002 gives the outermost match, -32002's note.
  - The existing 4001, generic and cyclic-cause cases are kept.

### Implementation

- [X] T008 Create src/lib/wallet/wallet.svelte.ts per [contracts/wallet.md](contracts/wallet.md), with only its static part:
  - Export `NoWallet`, `AccountChanged` and `PhoneUnreachable`, each `extends Error` with its `name` set. Add a why-comment on `PhoneUnreachable`: it is defined here so `signin.ts` can check it without loading the relay (research R7).
  - Add `const KEY = 'mimis.wallet'` with `remembered()`, `remember(id)` and `forget()`.
  - Export `isPhone = browser && (navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod/.test(navigator.userAgent))`.
  - The `wallet` object exposes `connection`, `lost` and `picking` as `$state` through getters.
  - `signMessage` and `signTypedData` throw when not connected.
  - `connect`, `restore` and `disconnect` throw `Error('Not implemented')` until the stories fill them in.
  - Use `browser` from `$app/env`.
- [X] T009 In src/lib/signin.ts extend `noteFor` with -32002, `NoWallet` and `PhoneUnreachable` (via `instanceof`, imported from `#lib/wallet/wallet.svelte.js`), walking the cause chain from the outermost error. Export the `NoWallet` note as `NO_WALLET` so Welcome can match it (T040). T007 passes.
- [X] T010 Run src/lib/wallet/wallet.svelte.test.ts (T006) and src/lib/signin.test.ts (T007). Both pass.

**Checkpoint**: The fake wallet and the static wallet module exist. Nothing in the app uses them yet.

---

## Phase 3: User Story 1, a visitor signs in with their browser wallet, quickly (Priority: P1) 🎯 MVP

**Goal**: Pressing sign in opens the site's picker at once and fills in the browser wallets (desktop), or asks the in-browser wallet directly (phone). Choosing one connects it, and the SIWE flow signs in through viem. A remembered, unlocked wallet with no session needs only the signature. Only the button loads up front.

**Independent Test**: With one fake wallet announced and no session, `open()` on SIWE shows the picker. Choosing the fake makes one `eth_requestAccounts` and one `personal_sign` request. `/api/auth/verify` gets a message whose signature `verifyMessage` accepts for that address, and `me` is set.

### Tests (write first, see them fail)

- [X] T011 [P] [US1] In src/lib/wallet/wallet.svelte.test.ts add `connect()` and `restore()` cases for browser wallets. Leave the mutable `env.PUBLIC_WALLETCONNECT_PROJECT_ID` unset here (Conventions). Phone cases use the stub, `vi.resetModules()` and re-import pattern. Wrap `#lib/wallet/browser.js` with `vi.mock(…, async (importOriginal) => …)` to count imports and to optionally delay it.
  - Picker contents:
    - On desktop, `connect()` sets `picking.choices` to `'loading'` synchronously, before browser.js resolves (research R13).
    - Two announced fakes (`io.a`, `io.b`) then give exactly those two choices, in announcement order, by name and icon, with no `'phone'`.
    - The same rdns announced twice is listed once.
    - With no announcement and `window.ethereum` set to a fake provider, there is one choice, `{ id: 'injected', name: 'Browser wallet' }`. With both present, only the announced wallet is listed.
  - Choosing:
    - `picking.choose('io.a')` resolves `connect()` with `{ id: 'io.a', address: <checksummed>, chainId: 1 }`.
    - It also sets `wallet.connection`, resets `lost` to `null`, clears `picking` and stores `'io.a'`. `requests` shows `eth_requestAccounts`, then `eth_chainId`.
    - On desktop with one browser wallet, the picker is still shown (FR-003).
    - `picking.close()` resolves `null`, with nothing stored and `connection` still `null`.
  - Phone (`isPhone` true):
    - With one browser wallet, `eth_requestAccounts` is called directly and `picking` is never set when browser.js loads within 200 ms.
    - With browser.js delayed 300 ms, `picking` shows `'loading'` and then closes itself once the single wallet is asked.
    - With two browser wallets, the picker is shown.
  - Signing: after connecting, `wallet.signMessage('hello')` returns a signature that `verifyMessage({ address, message: 'hello', signature })` accepts.
  - `restore()`:
    - With nothing remembered, it resolves `null` and browser.js is imported 0 times.
    - With `'test.fake'` remembered and the fake connected, it resolves the connection with no `eth_requestAccounts` in `requests`.
    - When the fake's `eth_accounts` returns `[]`, it resolves `null` without throwing.
    - When the remembered fake was `remove()`d, it resolves `null` without error.
    - Two concurrent calls share one promise: one import and one `eth_accounts`.
  - Lazy loading: browser.js is imported 0 times before `connect()` or a remembered `restore()`.
- [X] T012 [P] [US1] Create src/lib/wallet/session.svelte.test.ts (browser project) for the `resume`, `signIn` and `signOut` parts of [contracts/session.md](contracts/session.md).
  - Setup:
    - Mock `#lib/remotes/whoami.remote.js` and `#lib/remotes/logout.remote.js`.
    - Stub `fetch`: `/api/auth/nonce` gives `{ nonce: 'abcdefgh12345678' }`. `/api/auth/verify` parses the body, checks `verifyMessage({ address: parseSiweMessage(message).address, message, signature })`, and answers 200 or `401 statusText 'Bad signature'`.
    - Use the real wallet module, connected to `fakeWallet()` through `connect()`.
  - `resume()`:
    - It sets `me` from `whoami()` with no wallet connected, and resolves the same value.
    - Two concurrent calls make one `whoami` call.
    - `whoami` → `null` leaves `me` `null`.
  - `signIn()`:
    - It signs in as the fake: `me` is set, and the verify body's message has `domain === location.host`, `uri === location.origin`, `chainId === 1`, `statement === 'Sign in to Mïmis.'` and the nonce.
    - It makes exactly one `personal_sign` request.
    - Two concurrent calls make one `personal_sign` request.
    - It throws `Error('No wallet is connected.')` when not connected.
    - A 401 rejects with `Sign-in failed: “Bad signature”`, and `me` stays `null`.
    - A 4001 from the fake rejects with an error whose `noteFor` is "Sign-in was cancelled.".
  - `signOut()`: it calls `logout` once and sets `me` to `null`. It is a no-op, with no `logout`, when already signed out.
- [X] T013 [P] [US1] Create src/lib/components/WalletPicker.svelte.test.ts (browser project), driving `wallet.picking` through `connect()` with fakes.
  - While `choices === 'loading'`, a modal `<dialog>` is open showing "Looking for wallets…" and a spinner.
  - Then there is one button per choice, each with `<img src={icon} alt="">` and the name, and clicking one calls `choose`.
  - ✘ (`aria-label="Close dialog"`), Escape and a backdrop click each resolve `connect()` with `null`.
  - The dialog closes when `picking` becomes `null`.
  - The ✘ placement and button bar match spec 015. Check how src/lib/components/dialogChrome.svelte.test.ts enumerates dialogs: if it is table-driven, add `WalletPicker` to the table; otherwise copy its ✘-position assertion into this file.
- [X] T014 [P] [US1] Rewrite src/lib/components/SIWE.svelte.test.ts against the real `wallet` and `session` modules and `fakeWallet`.
  - Setup: remove the `#lib/appkit.js` and `@wagmi/core` mocks. Keep the `whoami`/`logout` mocks and use T012's `fetch` stub.
  - Rendering per [contracts/siwe-component.md](contracts/siwe-component.md):
    - Not connected and no session: one "Connect Wallet" button.
    - Connected with no session: `<span class="account">` reading `0x1234…abcd` (the first 6 and last 4 characters), plus "Sign In" and "Disconnect".
    - Connected with `me`: the span (with `title` = `me`) and "Disconnect".
    - No `appkit-button` element in any state.
    - `button={false}` renders nothing.
  - `open()`:
    - With nothing connected, it opens the picker. Choosing the fake signs in, and the bound `me` equals the fake's address.
    - With the fake remembered and connected but no session (`whoami` → `null`), mounting restores the wallet. `open()` then makes only a `personal_sign` request, with no `eth_requestAccounts` (US1 scenario 4).
    - If the picker is closed, `onclose` is called once.
  - The bound `walletConnected` follows `!!wallet.connection`.
- [X] T015 [P] [US1] Run src/lib/components/Welcome.svelte.test.ts and 'src/routes/[...path]/page.svelte.test.ts' unchanged. They use `SIWE.stub.svelte`. Record that they pass with no edits (FR-012).

### Implementation

- [X] T016 [US1] Create src/lib/wallet/browser.ts, the lazily imported layer.
  - `choices(): WalletChoice[]`: built from a module-level `mipd` `createStore()`. Map `getProviders()` to `{ id: info.rdns, name: info.name, icon: info.icon, provider }`, deduplicated by rdns. If that is empty and `window.ethereum` is defined, return `[{ id: 'injected', name: 'Browser wallet', icon: walletIcon, provider: window.ethereum }]`, with `walletIcon` imported from `#assets/wallet.svg`. Add src/assets/wallet.svg, a simple wallet outline drawn in the style of the existing src/assets/*.svg icons.
  - `open(choice, { prompt }): Promise<Connection | null>`: calls `eth_requestAccounts` when `prompt`, else `eth_accounts` (why-comment: it never prompts), and returns `null` on an empty list. It then reads `eth_chainId` and builds `createWalletClient({ account: getAddress(accounts[0]), chain: mainnet, transport: custom(provider) })`. The returned `Connection` keeps `provider` alongside `client`.
- [X] T017 [US1] In src/lib/wallet/wallet.svelte.ts implement the following. T011 passes.
  - `connect()`:
    - If `picking` is already set, return the pending promise.
    - On desktop, set `picking = { choices: 'loading', choose, close }` first. On a phone, set it only after a 200 ms timer, if browser.js hasn't arrived by then.
    - `await import('./browser.js')`. With no choices, throw `NoWallet`. On a phone with one choice, ask it directly and close any `picking`. Otherwise fill `picking.choices` and await the choice; `close` resolves `null`.
    - On a connection, set `connection`, set `lost = null`, and call `remember(id)`. Clear `picking` in a `finally`.
  - `restore()`: one shared promise. It resolves `null` when `!browser` or nothing is remembered. Otherwise it imports browser.js, finds the remembered id among `choices()`, and calls `open(choice, { prompt: false })`.
  - `signMessage(message)`: `connection.client.signMessage({ message })`.
- [X] T018 [US1] Create src/lib/wallet/session.svelte.ts per [contracts/session.md](contracts/session.md), without the joining rules (those come in US3, T034).
  - `me` is `$state`.
  - `resume()` is one shared promise around `whoami()`.
  - `signIn()` is one shared promise: nonce `fetch`, `createSiweMessage` from a dynamic `import('viem/siwe')`, `wallet.signMessage`, verify `fetch`, and a throw on non-OK with `Sign-in failed: “${statusText || 'Unknown error during SIWE verification.'}”`.
  - `signOut()` is `logout()`, then `me = null`.
  - T012 passes.
- [X] T019 [US1] Rewrite src/lib/components/SIWE.svelte as a view over `session` and `wallet` per [contracts/siwe-component.md](contracts/siwe-component.md). Keep its props and `export async function open()` exactly.
  - Remove all AppKit/wagmi code, `restore`, `siweSignIn`, `requested`, `signingIn` and `unsubscribes`.
  - On mount, call `void session.resume()` and `void wallet.restore()`.
  - Set `me` ← `session.me` and `walletConnected` ← `!!wallet.connection` with one-way `$effect`s. Never copy a parent-written `me` into `session` (contract § Behavior).
  - `open()`: if not connected, `await wallet.connect()`, calling `onclose()` and returning on `null`. Then `if(!session.me) await session.signIn()`. Wrap it in `try`/`catch(err)` → `onerror(noteFor(err))`.
  - Markup follows the rendering table, using a `short(address)` helper.
  - T014 passes.
- [X] T020 [US1] Create src/lib/components/WalletPicker.svelte. It is a `<dialog>` that calls `showModal()` when `wallet.picking` becomes non-null and `close()` when it becomes null; its `close`/`cancel` events call `picking.close()`.
  - Content: `<h2>Choose a wallet</h2>`. While `choices === 'loading'`, "Looking for wallets…" with `#assets/spinner.svg`; then one button per choice, with icon and name.
  - Chrome: a ✘ `aria-label="Close dialog"` button styled like the other dialogs (see src/lib/components/ConfigDialog.svelte).
  - Mount `<WalletPicker/>` once in src/routes/+layout.svelte inside `{#if browser}`.
  - T013 passes.
- [X] T021 [US1] Run src/lib/wallet/wallet.svelte.test.ts, src/lib/wallet/session.svelte.test.ts, src/lib/components/WalletPicker.svelte.test.ts, src/lib/components/SIWE.svelte.test.ts, src/lib/components/Welcome.svelte.test.ts and 'src/routes/[...path]/page.svelte.test.ts'. All pass.

**Checkpoint**: Browser-wallet sign-in works without AppKit. PublishDialog still uses wagmi until US2.

---

## Phase 4: User Story 2, a signed-in author publishes with the same wallet (Priority: P1)

**Goal**: The publish dialog signs through `wallet.signTypedData`, offers to connect when no wallet is connected, updates while open, and never submits a signature made for another account.

**Independent Test**: With the fake connected and signed in, publishing makes exactly one `eth_signTypedData_v4` request, and the submitted signature recovers to `me`. If the account switches while that request is held, the mismatch note shows and nothing is submitted.

### Tests (write first, see them fail)

- [X] T022 [P] [US2] In src/lib/wallet/wallet.svelte.test.ts add `signTypedData` cases, using `typedDataFor` from `#lib/updates.js` to build a real Update definition:
  - When connected, the signature recovers through `recoverTypedDataAddress` to the connected address.
  - `hold()`, then `switchTo(KEY_B)`, then `release()` throws `AccountChanged`.
  - When not connected, it throws.
- [X] T023 [P] [US2] Update src/lib/components/PublishDialog.svelte.test.ts.
  - Replace the `@wagmi/core` and `#lib/appkit.js` mocks with `vi.mock('#lib/wallet/wallet.svelte.js', async (importOriginal) => …)`. The mock keeps the real error classes and exposes a reactive stand-in, `let connection = $state<{ address: string } | null>(…)`, defined in this test file (allowed because it is a `.svelte.test.ts`). The stand-in's `wallet` has a `connection` getter, `signTypedData: vi.fn()` and `connect: vi.fn()`.
  - Rewrite every `getConnection`/`signTypedData` expectation against the stand-in.
  - Add these cases:
    - `signTypedData` rejecting with `AccountChanged` shows "Your wallet is connected as ⟨wallet⟩, but you’re signed in as ⟨me⟩.", submits nothing, and leaves the dialog usable.
    - With `connection` `null`, the output shows "Connect a wallet to publish." and a "Connect" button that calls `wallet.connect`.
    - With the dialog open and `connection` `null`, setting `connection` to `me`'s address enables Publish without reopening the dialog (C1).
- [X] T024 [P] [US2] Create src/lib/components/PublishDialog.wallet.svelte.test.ts for one end-to-end case with the real wallet module and `fakeWallet`. The submitted Update's signature recovers to `me` via `recoverTypedDataAddress(typedDataFor(…))`. Reuse PublishDialog.svelte.test.ts's remote mocks by moving them into a shared `src/lib/components/publishMocks.ts` if they are more than a few lines.
- [X] T025 [P] [US2] In src/lib/components/dialogChrome.svelte.test.ts, replace the `@wagmi/core` and `#lib/appkit.js` mocks with the wallet-module stand-in from T023, and check that its cases still pass.

### Implementation

- [X] T026 [US2] In src/lib/wallet/wallet.svelte.ts implement `signTypedData(typedData)`: call `connection.client.signTypedData(typedData)`, then `eth_accounts` on `connection.provider`. If the first account differs (case-insensitively) from the signer, throw `AccountChanged`. Add a why-comment: the account may switch while the wallet's prompt is open. T022 passes.
- [X] T027 [US2] In src/lib/components/PublishDialog.svelte:
  - Remove the `@wagmi/core` and `#lib/appkit.js` imports and `config()`.
  - Derive `walletAddress = $derived(wallet.connection?.address ?? null)`, renaming the local `wallet` so it doesn't shadow the import, and make `ready` depend on it.
  - Sign with `wallet.signTypedData({ ...typedData, message: { …, sequence: BigInt(…) } })`, and map `AccountChanged` to the mismatch note.
  - Keep the existing pre-sign comparison as a guard.
  - Add `<button type="button" onclick={() => wallet.connect()}>Connect</button>` after "Connect a wallet to publish.".
  - T023–T025 pass.
- [X] T028 [US2] Run src/lib/wallet/wallet.svelte.test.ts, src/lib/components/PublishDialog.svelte.test.ts, src/lib/components/PublishDialog.wallet.svelte.test.ts and src/lib/components/dialogChrome.svelte.test.ts. All pass. `grep -rn "@wagmi\|appkit" src --include=*.svelte --include=*.ts` now lists only src/lib/appkit.ts.

**Checkpoint**: Both P1 stories work, and nothing imports AppKit or wagmi any more.

---

## Phase 5: User Story 3, a returning visitor's session and wallet are picked up without prompts (Priority: P2)

**Goal**: The session alone signs a visitor in, whatever the wallet's state. The wallet reconnects silently when it can. Locking only disconnects the wallet. An account switch, Disconnect, or a connection on another account ends the session, once, app-wide.

**Independent Test**: With `whoami` returning A and the fake locked, mounting SIWE shows A signed in with "Connect Wallet" and "Disconnect", and no wallet prompt. Unlocked and remembered, it is connected too, with only `eth_accounts`/`eth_chainId` in `requests`. `switchTo(KEY_B)` calls `logout` once and shows "Sign In". Disconnect calls `wallet_revokePermissions` and `logout`, and clears the remembered id.

### Tests (write first, see them fail)

- [X] T029 [P] [US3] In src/lib/wallet/wallet.svelte.test.ts add listener and disconnect cases:
  - After connecting, `switchTo(KEY_B)` updates `wallet.connection.address` to B's, with a client signing as B.
  - `lock()` sets `connection = null` and `lost = 'locked'`, and keeps `localStorage['mimis.wallet']`.
  - A later `restore()` after unlocking reconnects silently.
  - `disconnect()` sends `wallet_revokePermissions` with `[{ eth_accounts: {} }]`, sets `connection = null` and `lost = 'ended'`, and forgets the id. The same happens when that request throws `{ code: 4200 }`.
  - Connecting a second wallet removes the first provider's listeners: a `switchTo` on the first no longer changes `connection`.
- [X] T030 [P] [US3] In src/lib/wallet/session.svelte.test.ts add a case for every row of contracts/session.md § Rules:
  - `me` = A and the connection switches to B: one `logout`, `me = null`, the connection is kept, and no `personal_sign`.
  - `me` = A and `connect()` yields B (connecting to publish): one `logout`, `me = null`.
  - `me` = A and `lost` becomes `'ended'`: one `logout`.
  - `me` = A and `lost` becomes `'locked'`: no `logout`, and `me` stays A.
  - `me` = A with no wallet ever connected: no `logout`.
  - `me` = A and the connection is A (any case): no `logout`.
  - Several changes in one tick still give exactly one `logout`.
- [X] T031 [P] [US3] In src/lib/components/SIWE.svelte.test.ts add these cases:
  - Two instances mounted (one with `button={false}`, as Welcome mounts it) make one `whoami` and agree on `me`. After `switchTo(KEY_B)` there is exactly one `logout`, and both show `me = null`.
  - `whoami` → A with the fake locked: A is signed in, rendering the short address, "Connect Wallet" and "Disconnect" (FR-009), with no wallet request beyond `eth_accounts`.
  - `whoami` → A with the remembered fake `remove()`d: A is signed in with no error.
  - `whoami` → A with the fake connected as A: A is signed in and connected, with no `personal_sign`.
  - `lock()` while signed in: still signed in, and "Connect Wallet" appears.
  - Clicking "Disconnect" while connected: `wallet_revokePermissions`, one `logout`, `me = null`, and the remembered id removed.
  - Clicking "Disconnect" with no wallet connected: one `logout` and `me = null`.
  - No session with the fake connected and remembered: "Sign In" is offered, with no `personal_sign` until it is clicked (US3 scenario 6).
  - After unmounting every instance, a `switchTo` still ends the session once. The rules are app-wide, so this checks the effect isn't tied to a component.

### Implementation

- [X] T032 [US3] In src/lib/wallet/browser.ts add `watch(provider, { accounts, locked }): () => void`. It attaches `accountsChanged`: an empty list calls `locked()`, otherwise `accounts(getAddress(list[0]))`. It returns a function that removes the listener.
- [X] T033 [US3] In src/lib/wallet/wallet.svelte.ts:
  - On every new connection, `watch` its provider, removing the previous watcher.
  - An account change rebuilds `connection` with the new address and client.
  - `locked` sets `connection = null` and `lost = 'locked'`, keeping the remembered id.
  - Implement `disconnect()`: `wallet_revokePermissions`, ignoring errors (why-comment: many wallets don't support it). Then remove the watcher, set `connection = null` and `lost = 'ended'`, and call `forget()`.
  - T029 passes.
- [X] T034 [US3] In src/lib/wallet/session.svelte.ts add the joining rules in one `$effect.root` created at module load when `browser`. When `me` is set and either `wallet.connection` has another address or `wallet.lost === 'ended'`, call `void signOut()`. `signOut` keeps an in-flight promise so overlapping triggers call `logout` once. Add a why-comment: these rules follow the account's state rather than dialog events, so silent reconnects and switches made in the wallet are both seen. T030 passes.
- [X] T035 [US3] In src/lib/components/SIWE.svelte:
  - Render the "Not connected / `me`" row (short `me`, "Connect Wallet", "Disconnect").
  - "Disconnect" awaits `wallet.disconnect()` when connected, else `session.signOut()`.
  - T031 passes.
- [X] T036 [US3] Run src/lib/wallet/wallet.svelte.test.ts, src/lib/wallet/session.svelte.test.ts and src/lib/components/SIWE.svelte.test.ts. All pass, including the US1 cases.

**Checkpoint**: Reloads are silent, sessions outlive locked wallets, and switches and disconnects end the session exactly once.

---

## Phase 6: User Story 4, a sign-in that doesn't finish leaves the visitor able to try again (Priority: P3)

**Goal**: Every way a sign-in can fail gives a plain note and allows a second attempt.

**Independent Test**: For each of: no wallet, picker closed, connection rejected, signature rejected, and request already pending. Start sign-in with real SIWE and the fake, check the note, then complete a second attempt.

### Tests (write first, see them fail)

- [X] T037 [P] [US4] In src/lib/components/SIWE.svelte.test.ts add these cases, each followed by a successful second `open()`:
  - No fake, no `window.ethereum` and no project id: `onerror` gets the `NO_WALLET` note.
  - Picker closed: `onclose` is called once and `onerror` is not.
  - `rejectNext(4001)` before `eth_requestAccounts`: "Sign-in was cancelled.".
  - `rejectNext(4001)` before `personal_sign`: "Sign-in was cancelled.", and the wallet stays connected.
  - `rejectNext(-32002)`: "Finish or dismiss the request open in your wallet.".
  - A second `open()` while the picker is open opens no second picker, and both calls resolve together.
- [X] T038 [P] [US4] In src/lib/components/Welcome.svelte.test.ts add these cases, using `SIWE.stub.svelte`'s `wallet.fail`:
  - With the `NO_WALLET` note, "a wallet" is a link to `https://ethereum.org/wallets/find-wallet/` with `target="_blank"` and `rel="noopener"`, and the status element's `textContent` equals `NO_WALLET` exactly.
  - Any other note is plain text.
  - After `wallet.close()`, the button is enabled and the note is empty. This case already exists; keep it.

### Implementation

- [X] T039 [US4] In src/lib/components/SIWE.svelte, add `let opening: Promise<void> | null = null` in a `<script module>` block, so every instance shares it. `open()` returns `opening` while it is set; otherwise it assigns `opening = (async () => { … })().finally(() => { opening = null })` around the existing body. A double press, or a press in Welcome and the menu, then runs one connect and one `signIn`. T037 passes.
- [X] T040 [US4] In src/lib/components/Welcome.svelte, render the note as `{#if note === NO_WALLET}Signing in needs <a href="https://ethereum.org/wallets/find-wallet/" target="_blank" rel="noopener">a wallet</a>: a browser extension or, where offered, a phone wallet app.{:else}{note}{/if}`. T038 checks that the rendered text equals `NO_WALLET` exactly, so the markup and the constant can't drift apart. T038 passes.
- [X] T041 [US4] Run src/lib/components/SIWE.svelte.test.ts and src/lib/components/Welcome.svelte.test.ts. Both pass.

**Checkpoint**: Every failure path gives a plain note and allows a retry.

---

## Phase 7: User Story 5, a visitor signs in with a wallet on their phone (Priority: P2)

**Goal**: "Phone wallet" pairs through the WalletConnect relay, loaded only when chosen and remembered from that moment. It shows a QR code on desktop and app links from the wallet registry on a phone. Once paired, it behaves like a browser wallet, and ending the pairing from the app signs the visitor out.

**Independent Test**: With `PUBLIC_WALLETCONNECT_PROJECT_ID` set and `#lib/wallet/phone.js` stubbed to emit a URI and then approve with a fake provider, choosing "Phone wallet" on desktop shows an SVG QR code, and approval signs in. On a phone, the picker lists the registry's apps with the right links.

### Tests (write first, see them fail)

- [X] T042 [P] [US5] Create src/lib/wallet/registry.test.ts (node project) against a recorded Explorer response in src/lib/wallet/explorer.fixture.json.
  - Recording: run `curl "https://explorer-api.walletconnect.com/v3/wallets?projectId=$PUBLIC_WALLETCONNECT_PROJECT_ID&entries=5&page=1&platforms=ios"` and trim it to 5 listings, at least one without `mobile.universal`. If the endpoint has moved, record from its replacement, and update [contracts/registry.md](contracts/registry.md) and research R5 first.
  - `walletApps(id, 'ios')` fetches exactly the contract URL.
  - It maps the listings in API order to `{ id, name, icon: …/v3/logo/md/{image_id}?projectId=…, link }`, preferring `universal`, and drops listings with neither link.
  - It throws on `{ listings: [] }` and on a 500.
  - It rejects with `TimeoutError` when `fetch` doesn't settle within 3 s (fake timers and an `AbortSignal`-aware stub).
  - `appLink` matches every row of the contract's table, and the URI is encoded once.
- [X] T043 [P] [US5] Create src/lib/wallet/wallet.phone.svelte.test.ts. This is a separate file so its `phone.js` and `registry.js` mocks don't touch the US1–US3 cases.
  - Setup:
    - Mock `#lib/wallet/phone.js` with the shared stand-in in src/lib/wallet/fakePhone.ts: `pair(projectId, onUri)`, which calls `onUri('wc:abc@2?relay-protocol=irn&symKey=00')` and resolves a `fakeWallet`'s provider after `approve()` or rejects after `fail()`; `resume(projectId)`, which resolves that provider or `null`; `end()`; and an import counter.
    - Mock `#lib/wallet/registry.js`.
    - `$app/env/public` mocked with the project id `'test'` for the file (Conventions). The no-project-id cases live in src/lib/wallet/wallet.svelte.test.ts, whose project id src/vitest.browser-setup.ts mocks as unset for every browser test.
  - Which choices appear:
    - On desktop, the choices end with `{ id: 'phone', name: 'Phone wallet' }`, even with a browser wallet, and phone.js is imported 0 times until `'phone'` is chosen.
    - Without the project id there is no `'phone'`. With no browser wallet either, `connect()` throws `NoWallet`.
    - On a phone with a browser wallet there is no `'phone'`. With none, `'phone'` is chosen directly.
  - Pairing:
    - Choosing `'phone'` stores `'phone'` at once, before approval (R14), and sets `picking.pairing.uri`. `approve()` then resolves `connect()` with `{ id: 'phone', … }`.
    - On a phone, `picking.pairing.apps` goes `'loading'` → `WalletApp[]`, or → `'failed'` when the registry rejects.
    - `close()` during pairing resolves `null`, calls `end()` and forgets `'phone'`.
    - `fail()` (relay unreachable) rejects with `PhoneUnreachable` and forgets `'phone'`.
  - Restore and disconnect:
    - `restore()` with `'phone'` remembered calls `resume` and connects silently. This covers approval made while the tab was unloaded.
    - When `resume` gives `null`, `restore()` resolves `null`, forgets `'phone'` and doesn't throw.
    - A `disconnect` event from the adapter (a `session_delete`) sets `connection = null` and `lost = 'ended'`, and forgets.
    - `disconnect()` calls `end()`.
- [X] T044 [P] [US5] In src/lib/components/WalletPicker.phone.svelte.test.ts (its own file, as its project id is set; see Conventions) add these cases:
  - With `picking.pairing.uri` set on desktop: an inline `<svg>` QR code inside `<figure aria-label="Pairing QR code">`. "Copy pairing link" calls a stubbed `navigator.clipboard.writeText(uri)`.
  - With `uri === null`: a spinner.
  - On a phone with two `apps`: two links whose `href === appLink(app, uri)`, each with icon and name, plus "Other wallet" (`href === uri`) and "Copy pairing link".
  - `apps === 'loading'`: the spinner plus the fallbacks. `'failed'`: only the fallbacks.
  - ✘ during pairing resolves `connect()` with `null`.
- [X] T045 [P] [US5] In src/lib/components/SIWE.phone.svelte.test.ts (its own file, as for T044) add a phone case with the phone.js stand-in. `open()` → choose `'phone'` → `approve()` signs in through the paired fake, and `me` is set. The adapter then emits `disconnect` (pairing ended in the app), which gives one `logout` and `me = null` (US5 scenario 6).

### Implementation

- [X] T046 [US5] Create src/lib/wallet/registry.ts per [contracts/registry.md](contracts/registry.md): `walletApps(projectId, platform, signal?)` using `AbortSignal.timeout(3000)`, combined with `signal` through `AbortSignal.any` when one is given, and `appLink(app, uri)`. Throw on an unexpected shape. T042 passes.
- [X] T047 [US5] Create src/lib/wallet/phone.ts (research R3).
  - A lazily created `UniversalProvider.init({ projectId, metadata: { name: 'Mïmis', description: 'A public, peer-to-peer file collaboration graph.', url: location.origin, icons: [new URL(logo, location.origin).href] } })`, with `logo` from `#assets/logo.svg`.
  - `pair(projectId, onUri)`: `display_uri` → `onUri`, then `connect({ optionalNamespaces: { eip155: { chains: ['eip155:1'], methods: ['personal_sign', 'eth_signTypedData_v4', 'eth_accounts', 'eth_chainId'], events: ['accountsChanged', 'chainChanged'] } } })`. Relay failures are wrapped as `new PhoneUnreachable('…', { cause })`, with the class imported from `./wallet.svelte.js`.
  - `resume(projectId)`: the adapter if `provider.session` exists, else `null`.
  - `end()`: `provider.disconnect()`, ignoring a missing session.
  - The adapter: `{ request: (args) => provider.request(args, 'eip155:1'), on, removeListener }`. It forwards `accountsChanged` and maps `session_delete`/`disconnect` to an emitted `disconnect`.
  - Add a why-comment on the import: not `@walletconnect/ethereum-provider`, which depends on `@reown/appkit`.
- [X] T048 [US5] In src/lib/wallet/wallet.svelte.ts add the `'phone'` choice per [data-model.md](data-model.md) WalletChoice.
  - Its icon is `#assets/phone.svg`; add src/assets/phone.svg in the style of the existing icons.
  - Offer it when `PUBLIC_WALLETCONNECT_PROJECT_ID` is set and (`!isPhone` or there are no browser wallets).
  - On choice:
    - `remember('phone')` and import `./phone.js`, plus `./registry.js` when `isPhone`.
    - Set `picking.pairing`. Fill `uri` from `onUri`, and `apps` from `walletApps(…, /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'ios' : 'android')`.
    - On approval, build the `Connection` through browser.js's `open(adapterChoice, { prompt: false })` and `watch` the adapter, with its `disconnect` mapped to `lost = 'ended'` and `forget()`.
    - On close or failure, call `end()` and `forget()`.
  - `restore()` with `'phone'` uses `resume`, forgetting on `null`. `disconnect()` calls `end()` for `'phone'`.
  - T043 and T045 pass.
- [X] T049 [US5] In src/lib/components/WalletPicker.svelte add the pairing view per [contracts/wallet.md](contracts/wallet.md) `Picking`.
  - Desktop: `{@html svg}`, where `svg = renderSVG(uri)` from a dynamically imported `uqr`, inside `<figure aria-label="Pairing QR code">`. Add a why-comment: the SVG is generated from our own pairing URI, not from visitor input.
  - Phone: the app links.
  - Both: "Other wallet" and "Copy pairing link", with the spinner shown while `uri` is `null` or `apps === 'loading'`.
  - T044 passes.
- [X] T050 [US5] Run src/lib/wallet/registry.test.ts, src/lib/wallet/wallet.svelte.test.ts, src/lib/wallet/wallet.phone.svelte.test.ts, src/lib/components/WalletPicker.svelte.test.ts and src/lib/components/SIWE.svelte.test.ts. All pass.
- [ ] T051 [US5] Manual: [quickstart.md](quickstart.md) §6, steps 1–7, with a real phone wallet. Record any Explorer endpoint or field changes in research R5, and the outcome in this line.

**Checkpoint**: Phone wallets pair on desktop and on phones. The relay and registry are contacted only after that choice or to restore a remembered pairing.

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T052 Remove AppKit from src/lib/appkit.ts, package.json, pnpm-workspace.yaml, src/env.ts, wrangler.jsonc and AGENTS.md:
  - Delete src/lib/appkit.ts.
  - Run `pnpm remove @reown/appkit @reown/appkit-adapter-wagmi @reown/appkit-wallet-button @wagmi/core wagmi`.
  - Drop `'@reown/appkit': true` from pnpm-workspace.yaml.
  - Remove `PUBLIC_APPKIT_PROJECT_ID` from src/env.ts and wrangler.jsonc.
  - In AGENTS.md, change the Ethereum line to "Via viem: EIP-6963 browser wallets & WalletConnect phone pairing (`src/lib/wallet/`) for SIWE & EIP-712 signing".
  - Check: `grep -rni "appkit\|wagmi\|@reown" --exclude-dir=node_modules --exclude-dir=specs --exclude-dir=.svelte-kit --exclude=pnpm-lock.yaml .` prints nothing. Done 2026-12-20: it prints only phone.ts's why-comment (T047) on avoiding `@walletconnect/ethereum-provider`; "wagmi" also left .vscode/settings.json's spelling list.
- [X] T053 [P] Measure the bundle after the change per [quickstart.md](quickstart.md) §1. Run `pnpm site:build` and take the size of the browser.js chunk plus its imports, excluding the phone.js, registry.js and uqr chunks. Compare it with T002 and record both in this line; it must be ≤10% (SC-001). Also confirm the entry chunk for `/` statically imports only wallet.svelte.ts and session.svelte.ts from src/lib/wallet/ (SC-006). Done 2026-12-20: browser.js and its imports come to 30.9 KB raw / 10.9 KB gzip (4 chunks), against 1,117.6 KB / 329.4 KB for AppKit: 2.8% raw, 3.3% gzip. Reaching it took a bare viem `createClient` with only `signMessage` and `signTypedData`; `createWalletClient` (every wallet action) gave 117.5 KB / 37.1 KB, 11%. Loaded only once a phone wallet is chosen: phone.js 514.9 KB / 159.5 KB gzip, uqr 10.4 KB / 3.9 KB. Of src/lib/wallet/, the entries statically import only wallet.svelte.ts and session.svelte.ts; WalletPicker now loads registry.js with the apps it links, which had made it static.
- [X] T054 [P] Network check per [quickstart.md](quickstart.md) §2. With `pnpm dev`, cleared site data, and `/` loaded, there must be no requests to `*.walletconnect.*`, `*.reown.com` or `*.web3modal.org`, and no browser.js or phone.js chunk. Record the result in this line (SC-003). Done 2026-12-20, scripted with Playwright's Chromium in a fresh context against `vite dev`: all 257 requests went to localhost; the only src/lib/wallet/ modules fetched were wallet.svelte.ts and session.svelte.ts.
- [X] T055 Run `pnpm run lint`, `pnpm run check` and `pnpm test`. All must pass; compare the counts with T001. Done 2026-12-20: tests 91 files, 1,748 passed, 8 skipped, none failed. `pnpm test` still exits 1 on the 2 unhandled Svelte `invariant_violation` errors from 'src/routes/[...path]/page.svelte.test.ts' recorded in T001, so `test:e2e` (no *.e2e files) isn't reached. `check`: 0 errors, the 2 old CSS warnings. `lint`: one error, in src/lib/gossip.ts:73 (unchanged since 3eff51d, outside this feature).
- [ ] T056 Manual: run [quickstart.md](quickstart.md) §3–§5 and §7 with the MetaMask extension and MetaMask mobile's in-app browser. Record the results in this line (SC-002, SC-004).
- [X] T057 [P] In specs/021-viem-wallet-connect/checklists/requirements.md, remove the stale note that phone pairing is dropped. User Story 2 scenario 2 was already reworded before implementation (analysis I4).

---

## Dependencies & Execution Order

- **Setup (T001–T004)**: T002 must run before T052 removes AppKit.
- **Foundational (T005–T010)**: blocks every story.
- **US1 (T011–T021)**: blocks the rest, since every later story extends `wallet.svelte.ts`, `session.svelte.ts`, `browser.ts`, `SIWE.svelte` or `WalletPicker.svelte`.
- **After US1**:
  - US2 (T022–T028), US3 (T029–T036) and US4 (T037–T041) may proceed in parallel. US2 and US3 both edit `wallet.svelte.ts` and its test, so merge with care.
  - US5 (T042–T051) needs US3's `watch` and `lost` (T032–T034).
- **Polish (T052–T057)**: T052 needs US2 done (nothing imports wagmi). T053 and T054 need T052.

```text
Setup → Foundational → US1 ─┬─ US2 ────────────┐
                            ├─ US3 ── US5 ─────┼─ Polish
                            └─ US4 ────────────┘
```

## Parallel Execution Examples

- **Foundational**: T005, T006 and T007 together (separate files).
- **US1 tests**: T011–T015 together. Then T016 → T017 → T018, then T019 ∥ T020.
- **US2 tests**: T022–T025 together, then T026 → T027.
- **US3 tests**: T029–T031 together, then T032 → T033 → T034 → T035.
- **US4 tests**: T037 and T038 together, then T039 ∥ T040.
- **US5 tests**: T042–T045 together. Then T046 ∥ T047, then T048 → T049.
- **Polish**: T053, T054 and T057 together, after T052.

## Implementation Strategy

1. **MVP: Setup + Foundational + US1 + US2.** Browser-wallet sign-in and publishing work without AppKit, and T052 can then run, delivering SC-001 and SC-003.
2. **US3 next, ideally shipped with the MVP.** AppKit already reconnects silently, so going without that would feel like a regression. Shipping without US3 is still safe: in US1 a locked wallet never signs anyone out.
3. **Then US4**, the failure notes.
4. **Then US5**, phone pairing. It is the largest story and depends on the live Explorer endpoint (T042, T051).
5. Each phase ends at a checkpoint where `pnpm test` passes.
