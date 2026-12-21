# Contract: `#lib/wallet/wallet.svelte.js`

This is the single, app-wide wallet state, which replaces `#lib/appkit.js` and `@wagmi/core`. The module itself is static and tiny. Its heavier parts load lazily (research R7).

```ts
export const wallet: {
  /** `null` when no wallet shares an account with the site. */
  readonly connection: Connection | null
  /** Why the last connection went away; reset on each new connection (research R8). */
  readonly lost: 'locked' | 'ended' | null
  /** The picker's open request, rendered by `WalletPicker.svelte`. */
  readonly picking: Picking | null

  /**
   * Opens the picker (or, with one choice on a phone, skips it) & asks the
   * chosen wallet for an account. Resolves `null` when the visitor closes
   * the picker or pairing view. Throws `NoWallet` with no choice to offer,
   * & the wallet's error on rejection (4001) or a pending request (-32002).
   */
  connect(): Promise<Connection | null>

  /**
   * Silently reconnects the remembered wallet, if any: `eth_accounts` for a
   * browser wallet, the stored session for a pairing. Never prompts. Safe
   * to call more than once; concurrent calls share one promise.
   */
  restore(): Promise<Connection | null>

  /** Revokes where supported, ends a pairing, & forgets the wallet. */
  disconnect(): Promise<void>

  /** Throws when not connected. */
  signMessage(message: string): Promise<Hex>
  /** Throws when not connected. Same arguments as viem's `signTypedData` without `account`. */
  signTypedData(typedData: TypedDataDefinition): Promise<Hex>
}

export class NoWallet extends Error {}
export class AccountChanged extends Error {}
/** Thrown by `phone.ts`; defined here so static code can check it without loading the relay (research R7). */
export class PhoneUnreachable extends Error {}
```

## Guarantees

- **One state for every instance.** The welcome view, the page menu and the publish dialog read the same `connection`. Provider listeners are attached once per provider, not once per component.
- **Reactive.** `connection` is `$state`, so `$derived`/`$effect` readers update when the wallet reports `accountsChanged`, `chainChanged`, `disconnect` or `session_delete`.
- **Signing.** `signMessage` and `signTypedData` use the provider of the current `connection`. `signTypedData` re-reads `eth_accounts` before returning. If the account changed while the signature was pending, it throws `AccountChanged` rather than return a signature for another account (spec edge case).
- **Loading.** Nothing beyond this module is imported until `connect()` runs, or `restore()` runs with a remembered id. `'phone'` imports `phone.ts` and `uqr`. Phone links also import `registry.ts`.
- **Loss reasons.** An empty `accountsChanged` sets `connection = null` and `lost = 'locked'`, and keeps the remembered id. `session_delete` and `disconnect()` set `lost = 'ended'` and forget it.
- **Pairing in progress.** `'phone'` is remembered when chosen and forgotten if the pairing is closed, rejected or unreachable, or if `restore()` finds no session (research R14).
- **Opening at once.** On a desktop, `connect()` sets `picking` with `choices: 'loading'` before importing `browser.js`. On a phone, `picking` is set only if that import takes more than 200 ms (research R13).
- **Server-side rendering.** `connection` and `picking` are `null`, and every method other than `restore` (which resolves `null`) throws.

## `Picking`

`WalletPicker.svelte` renders `Picking` as a `<dialog>` in the root `+layout.svelte`, in the style of spec 015.

```ts
type Picking = {
  choices: WalletChoice[] | 'loading'
  /** Set once "Phone wallet" is chosen. */
  pairing?: {
    uri: string | null          // the QR code / app links wait for it
    apps?: WalletApp[] | 'loading' | 'failed'  // phone only
  }
  choose(id: WalletChoice['id']): void
  close(): void                 // ✘, Escape, or backdrop
}
```

The picker shows "Looking for wallets…" with a spinner while `choices === 'loading'`, then each choice's icon and name as a button.

- **"Phone wallet" on a desktop** shows the pairing URI as an inline SVG QR code, plus "Copy pairing link".
- **"Phone wallet" on a phone** lists `apps` as links. "Other wallet" (the `wc:` URI) and "Copy pairing link" are always offered. While `apps === 'loading'` the links are shown with a spinner, and after 3 s (`'failed'`) only the fallbacks remain.
- **Closing** at any step resolves `connect()` with `null`.
