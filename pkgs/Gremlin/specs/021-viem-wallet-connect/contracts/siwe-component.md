# Contract: `SIWE.svelte` and the views that use it

## Props and exports: unchanged (FR-012)

```ts
{
  walletConnected?: boolean          // $bindable, now = !!wallet.connection
  me?: string | null                 // $bindable, the signed-in address
  button?: boolean                   // render its own controls (default true)
  onerror?: (message: string) => void
  onclose?: () => void
}
export function open(): Promise<void>
```

`SIWE.stub.svelte`, `Welcome.svelte` and `[...path]/+page.svelte` keep their current use of the component.

## Behavior

`SIWE.svelte` is a view over `session` ([session.md](session.md)) and `wallet` ([wallet.md](wallet.md)). It holds no session logic of its own, so any number of instances agree.

| When | Then |
| --- | --- |
| Mount (browser) | `void session.resume()` and `void wallet.restore()`. Both are shared promises, so a second instance adds no requests |
| `me` (bindable) | Follows `session.me` one way, through an `$effect`. A value the parent writes is never copied into `session`, which takes `me` only from `whoami()` or a verified sign-in |
| `walletConnected` (bindable) | Mirrors `!!wallet.connection` |
| `open()` while not connected | `await wallet.connect()`. On `null`, call `onclose()`. On a connection, `session.signIn()` if `session.me` is still `null` (a matching session may have been taken up) |
| `open()` while connected without `me` | `session.signIn()`, with no connection request (US1 scenario 4) |
| Disconnect clicked | `await wallet.disconnect()`; the session rule then signs out. If no wallet is connected, `session.signOut()` directly |
| Any throw from connect or sign-in | `onerror(noteFor(err))` |

## Rendering when `button` is true

| Wallet | Session | Markup |
| --- | --- | --- |
| Not connected | none | `<button>Connect Wallet</button>`, which runs `open()` |
| Not connected | `me` | `<span class="account" title={me}>0x1234…abcd</span>`, `<button>Connect Wallet</button>` and `<button>Disconnect</button>` (FR-009) |
| Connected | none | `<span class="account" title={address}>0x1234…abcd</span>`, `<button>Sign In</button>` and `<button>Disconnect</button>` |
| Connected | `me` | `<span class="account" title={me}>0x1234…abcd</span>` and `<button>Disconnect</button>` |

`<appkit-button>` is removed. The shortened address is the first 6 and last 4 characters, joined by `…`.

## `noteFor(err, failed = 'Sign-in failed')` in `#lib/signin.ts`

The first link of the cause chain, from the outside in, that matches a row gives the note. ⟨said⟩ is the innermost reason at or below that link: an `HttpError`’s `body.message`, viem’s `shortMessage`, an `Error`’s `message`, or a thrown string. When there is none, the note ends at its first sentence.

| Cause in the chain | Note |
| --- | --- |
| `code === 4001`, signing in | "Sign-in was cancelled. Your wallet said: “⟨said⟩”" |
| `code === 4001`, otherwise | "⟨failed⟩. Your wallet said: “⟨said⟩”", or "⟨failed⟩: your wallet refused." |
| `code === -32002` | "Finish or dismiss the request open in your wallet. Your wallet said: “⟨said⟩”" |
| `NoWallet` | "Signing in needs a wallet: a browser extension or, where offered, a phone wallet app." |
| `PhoneUnreachable` | "Phone wallets can’t be reached right now: “⟨said⟩”" |
| otherwise | "⟨failed⟩: “⟨said⟩”", or "⟨failed⟩. Please try again." |

SIWE passes every failure to `onerror`: `open()` as "Sign-in failed", Disconnect as "Disconnecting failed", and, on mount, `session.resume()` as "Checking your session failed" and `wallet.restore()` as "Reconnecting your wallet failed". A failure on mount reaches every instance through the shared promise, so only the first instance to see that error object reports it. The page menu’s SIWE sends its notes to the page’s error dialog.

In `Welcome.svelte`, the `NoWallet` note is rendered with "a wallet" linking to `https://ethereum.org/wallets/find-wallet/` (US4 scenario 1).

## `PublishDialog.svelte`

- `walletAddress = wallet.connection?.address ?? null` replaces `getConnection(config()).address`. `ready` derives from it and `me`, so it updates while the dialog is open.
- `wallet.signTypedData(...)` replaces `signTypedData(config(), ...)`.
- The mismatch note ("Your wallet is connected as ⟨wallet⟩, but you’re signed in as ⟨me⟩.") is shown when `signTypedData` throws `AccountChanged`, i.e. the account switched while the signature was pending. A switch before publishing ends the session (session rule, FR-007), so the page shows signed out instead.
- When no wallet is connected, "Connect a wallet to publish." gains a "Connect" button that runs `wallet.connect()` (US2 scenario 3); a failure replaces the note with `noteFor(err, 'Connecting failed')`. Connecting a different account ends the session (spec edge case).
