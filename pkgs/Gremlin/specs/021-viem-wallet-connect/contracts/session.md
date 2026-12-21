# Contract: `#lib/wallet/session.svelte.js`

This is the single, app-wide signed-in state (research R12). It is static and small: it imports `#lib/remotes/whoami.remote.js`, `#lib/remotes/logout.remote.js` and `wallet`, and imports `viem/siwe` lazily inside `signIn`.

```ts
export const session: {
  /** The signed-in address, from the server session alone. `null` when signed out. */
  readonly me: `0x${string}` | null

  /**
   * Takes up the server session: `whoami()` once per page load (a
   * shared promise), whatever the wallet's state (FR-006). Resolves `me`.
   */
  resume(): Promise<`0x${string}` | null>

  /**
   * Signs in as `wallet.connection.address`: POST /api/auth/nonce →
   * `createSiweMessage({ domain: location.host, address, statement:
   * 'Sign in to Mïmis.', uri: location.origin, version: '1', chainId,
   * nonce })` → `wallet.signMessage` → POST /api/auth/verify. Throws when
   * not connected, on the wallet's rejection, or on a non-OK verify
   * (an `Error` with the error body’s `message`, else the status text, else “The server answered ⟨status⟩.”; a non-OK nonce throws the same way, before asking for a signature). Concurrent calls share one promise.
   */
  signIn(): Promise<`0x${string}`>

  /** `logout()`, then `me = null`. A no-op when already signed out. */
  signOut(): Promise<void>
}
```

## Rules

These are applied by one `$effect.root`, created on first import in the browser ([data-model.md](../data-model.md) § Session).

| When | Then |
| --- | --- |
| `me` is set and `wallet.connection` has an address other than `me` (case-insensitive) | `signOut()`. The wallet stays connected, so "Sign In" is offered for its account and no signature is requested until it is pressed (FR-007) |
| `me` is set and `wallet.lost` becomes `'ended'` (the Disconnect button, or a pairing ended from the phone app) | `signOut()` (FR-008). Only the change counts: a session taken up later, while `lost` is still `'ended'`, is kept |
| `wallet.lost === 'locked'`, or no wallet connected | nothing: `me` is kept (FR-008, clarification Q4) |
| `wallet.connection` matches `me` | nothing |

## Guarantees

- `whoami` is called at most once per page load by `resume()`, and `logout` at most once per sign-out, however many `SIWE` instances are mounted.
- `me` never holds an address the server didn't vouch for: it is set only from `whoami()` or a 200 from `/api/auth/verify`.
- On the server, `me` is `null` and every method resolves or returns without a request.
