# Data Model: Image Load Placeholders

Nothing is stored in the graph, on IPFS or on the server. The model is per-image state in the browser, plus one session-wide set.

## Image load state

This is held on each placeheld `<img>` as `data-image`, and it is tied to the source in `data-src`.

| State | `src` shown | Entered when |
| --- | --- | --- |
| `loading` | `image.svg` | the attachment runs for a source not yet decoded this session |
| `loaded` | the source | the probe's `decode()` resolves, or the source is already decoded (R3) |
| `fallback` | the fallback | the probe fails and a fallback was given |
| `broken` | `image.broken.svg` | the probe fails with no fallback, or the fallback fails |

```mermaid
stateDiagram-v2
  [*] --> loaded: decoded this session / complete at once
  [*] --> loading
  loading --> loaded: decode() resolves
  loading --> fallback: decode() rejects, fallback given
  loading --> broken: decode() rejects, no fallback
  fallback --> broken: fallback errors (once)
```

**Rules**:

- A new source or a removed element tears the attachment down. After teardown, a pending probe's outcome changes nothing, and the next source starts over at the top of the diagram (FR-005).
- `loaded` and `broken` are terminal. `fallback` can move only to `broken`, and only once (R5).
- With `remote: false`, the attachment sets `src` and `data-src` and removes `data-image`: bundled icons have no load state (FR-007).

## Decoded sources

A module-level `Set<string>` of the sources whose probe resolved during this page's life. It only grows, and it is cleared by a reload. It decides the `[*] → loaded` path (R3).

## Image site options

What each call site passes (contracts/placeheld.md):

| Option | Type | Default | Meaning |
| --- | --- | --- | --- |
| `fallback` | `string` | none | a bundled picture to try before the broken-image picture |
| `remote` | `boolean` | `true` | `false` for a bundled source: show it as is |
