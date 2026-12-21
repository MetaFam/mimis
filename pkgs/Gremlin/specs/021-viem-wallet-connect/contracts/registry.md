# Contract: `#lib/wallet/registry.js`

```ts
/**
 * Phone wallet apps for the visitor's platform, from WalletConnect's
 * Explorer. Rejects after 3 s or on any non-OK response.
 */
export function walletApps(
  projectId: string,
  platform: 'ios' | 'android',
  signal?: AbortSignal,
): Promise<WalletApp[]>

/** The link that opens `app` with the pairing `uri`. */
export function appLink(app: WalletApp, uri: string): string
```

## Request

`GET https://explorer-api.walletconnect.com/v3/wallets?projectId={projectId}&entries=40&page=1&platforms={platform}`

The request is made only after "Phone wallet" is chosen on a phone (FR-011). It is never made on a desktop or on page load.

## Response subset read

```jsonc
{
  "listings": {
    "<id>": {
      "id": "…",
      "name": "MetaMask",
      "image_id": "…",
      "mobile": { "native": "metamask://", "universal": "https://metamask.app.link" }
    }
  }
}
```

- `listings` must be an object; any other shape throws (Principle II, unexpected shapes throw).
- A listing with neither `mobile.universal` nor `mobile.native` is dropped. That is legitimate variance, not an error.
- Listings keep the order the API gives.

## `appLink`

The link is normalized to end in `/`, adding `//` after a bare scheme. Then `wc?uri=` and the URI-encoded pairing URI are appended.

| `app.link` | Result |
| --- | --- |
| `https://metamask.app.link` | `https://metamask.app.link/wc?uri=<encoded>` |
| `https://rnbwapp.com/` | `https://rnbwapp.com/wc?uri=<encoded>` |
| `metamask://` | `metamask://wc?uri=<encoded>` |
| `trust:` | `trust://wc?uri=<encoded>` |

## Fallbacks (always shown in the pairing view on a phone)

- **Other wallet**: the raw `wc:` URI as an `<a href>`.
- **Copy pairing link**: `navigator.clipboard.writeText(uri)`.
