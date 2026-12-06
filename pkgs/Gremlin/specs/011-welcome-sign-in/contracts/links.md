# Contract: Mïmis Links & Site URLs

## Grammar

```text
link      = scheme "://" author [ "@" device ] path   ; no device: a conglomeration (FR-020)
scheme    = "mïmis" | "mimis" | "web+mimis"        ; case-insensitive, NFC-normalized
author    = "0x" 40HEXDIG                          ; any case, stored lowercase
device    = 8HEXDIG "-" 4HEXDIG "-" 4HEXDIG "-" 4HEXDIG "-" 12HEXDIG   ; an Update’s device must match, lowercase
path      = *( "/" segment ) [ "/" ]
segment   = 1*( unreserved | pct-encoded | sub-delims | ":" | "@" | non-ASCII )
```

The `web+mimis` handler receives the link URL-encoded as `%s`, so it is decoded once before parsing.

## Conversions

| Mïmis link | Site URL |
| ---------- | -------- |
| `mïmis://0xA11…@001…/test/path/` | `/test/path/?author=0xa11…&device=001…` |
| `mimis://0xa11…@001…/` | `/?author=0xa11…&device=001…` |
| `mïmis://0xA11…/test/path/` | `/test/path/?author=0xa11…` |
| `web+mimis://0xa11…@001…/docs/a%20b.txt` | `/docs/a%20b.txt?author=0xa11…&device=001…` |
| `mïmis://0xa11…@001…/ünï/` | `/%C3%BCn%C3%AF/?author=0xa11…&device=001…` |

- The author is lowercased in the site URL.
- `formatLink()` always writes `mïmis://`, with the author lowercased & the path segments percent-encoded only where the grammar requires.
- The view’s parameters (`content`, `version`, `versions`, `contents`, `best`) follow `author` & `device` in the site URL & aren’t part of the Mïmis link.

## Reading a site URL

| `author` | `device` | Meaning |
| -------- | -------- | ------- |
| absent | absent | the visitor’s own tree (needs a session) |
| valid | valid | a published link (no session needed); a device that isn’t the author’s gives a conglomeration |
| valid | absent | a conglomeration across the author’s devices (no session needed) |
| any other combination | | “This link is incomplete or malformed.” |

## Rejected (`parseLink` → `null`)

- an unknown scheme, e.g. `http://…` or `ipfs://…`
- a missing author, or an `@` with no device after it
- an author that isn’t 40 hex digits
- a device that isn’t a UUID
- text with whitespace around or inside the authority
