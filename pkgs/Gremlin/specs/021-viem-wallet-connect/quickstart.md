# Quickstart: Validating the Lightweight Wallet Connection

## 0. Setup

- Rename the deployment's `PUBLIC_APPKIT_PROJECT_ID` to `PUBLIC_WALLETCONNECT_PROJECT_ID` (research R10). Leave it unset to check that the site works without phone pairing.
- `pnpm install` once `@reown/*`, `wagmi` and `@wagmi/core` are removed and `@walletconnect/universal-provider`, `mipd` and `uqr` are added.
- `pnpm run lint && pnpm run check && pnpm test` must pass.

## 1. Bundle weight (SC-001, SC-006)

1. Before the change, on `master`, run `pnpm site:build`. Sum the sizes of the client chunks under `.svelte-kit/output/client/_app/immutable/` that are reachable from `appkit.ts`; the `vite build` output lists chunk sizes, and the chunks whose names contain `appkit`, `wagmi`, `w3m` or `walletconnect` are the bulk. Record the total.
2. After the change, run the same build and record the size of the `browser` chunk (wallet core) and its imports, excluding the `phone`, `registry` and `uqr` chunks.
3. **Expect**: the size after is at most 10% of the size before.

## 2. No third-party requests on load (SC-003, US1 scenario 5, US5 scenario 8)

1. Clear site data and open `/` with DevTools → Network.
2. **Expect**: no requests to `*.walletconnect.com`, `*.walletconnect.org`, `*.reown.com` or `*.web3modal.org`, and no `browser`/`phone` chunk fetched.

## 3. Browser wallet sign-in (US1)

1. On a desktop with one extension (e.g. MetaMask), press "Sign in with a wallet".
2. **Expect**: the picker lists the extension and, if the project id is set, "Phone wallet", within 0.2 s (SC-002).
3. Choose the extension, approve the connection, and sign.
4. **Expect**: the file browser appears, and the menu shows `0x1234…abcd` and Disconnect.
5. Repeat inside the MetaMask mobile app's browser. **Expect**: no picker; the connection request opens directly.

## 4. Reload, locking and account changes (US3)

1. Reload. **Expect**: signed in, with no wallet prompt (SC-004).
2. Lock the extension while the page is open. **Expect**: still signed in. The menu shows `0x1234…abcd`, "Connect Wallet" and Disconnect.
3. Reload with the extension still locked. **Expect**: still signed in and your own tree shown, with no error or prompt (SC-004).
4. Unlock the extension. **Expect**: the wallet shows as connected again without a prompt (on the next reload, or at once if the wallet reports `accountsChanged`).
5. Switch accounts in the extension. **Expect**: signed out, with "Sign In" offered for the new account and no signature request until it is pressed.
6. Press Disconnect. **Expect**: signed out, "Connect Wallet" shown, and `localStorage['mimis.wallet']` is gone.
7. With two tabs, or Welcome and the page menu both mounted, watch DevTools → Network on reload. **Expect**: one `whoami` request; after a switch, one `logout`.

## 5. Publishing (US2)

1. Stage a change, open Publish, and publish. **Expect**: one typed-data request, then the Update is published.
2. Open Publish, start publishing, then switch accounts in the wallet before approving, and approve. **Expect**: the mismatch note, and nothing is submitted.
3. Lock the wallet, then open Publish. **Expect**: "Connect a wallet to publish." with a Connect button. Connecting the same account enables Publish without closing the dialog.

## 6. Phone pairing (US5): needs the project id

1. On a desktop with no extension, choose "Phone wallet". **Expect**: a QR code. Scan it with a phone wallet, approve, and sign. **Expect**: signed in in under 30 s (SC-007).
2. Reload. **Expect**: still connected, with no new QR code.
3. Publish. **Expect**: the signature request arrives in the phone app.
4. End the session from the phone app. **Expect**: signed out on the site.
5. On a phone's ordinary browser, choose "Phone wallet". **Expect**: a list of wallet apps by name and icon. Tap yours, approve in the app, sign, and return. **Expect**: signed in.
6. Block `explorer-api.walletconnect.com` (DevTools → Network request blocking) and retry. **Expect**: after ≤3 s only "Other wallet" and "Copy pairing link" remain.
7. **Check during implementation**: R5's Explorer endpoint and field names against a live response.

## 7. Failures (US4)

| Do | Expect |
| --- | --- |
| No extension and no project id, then sign in | The no-wallet note, linking to ethereum.org's wallet finder |
| Close the picker | The waiting state ends and Sign in works again |
| Reject the connection or the signature | "Sign-in was cancelled. Your wallet said: “User rejected the request.”" |
| Press sign in again while MetaMask's request is open | "Finish or dismiss the request open in your wallet." with MetaMask's words |
| Sign in with Frame before approving the site | "Sign-in was cancelled. Your wallet said: “Permission denied, approve localhost:5173 in Frame to continue”" |

## 8. Automated

`pnpm test:unit -- --run src/lib/wallet src/lib/components/SIWE.svelte.test.ts src/lib/components/PublishDialog.svelte.test.ts src/lib/signin.test.ts` covers the fake-wallet scenarios above (research R11).
