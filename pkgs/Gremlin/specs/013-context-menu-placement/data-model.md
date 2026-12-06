# Data Model: Keep the Context Menu on Screen

No stored data, graph, or server changes. The only state is in the page:

| State | Where | Set by | Meaning |
| --- | --- | --- | --- |
| Menu point | the anchor element’s inline `left`/`top` (px) | `openMenu()`, from the pointer event’s `clientX`/`clientY` | where the menu was asked for, relative to the window |
| Anchor name | `--menu-at-<id>` from `$props.id()` | render | ties one FileBrowser’s menu to its own anchor (R4) |
| Placement | chosen by the browser among the placements in [contracts/menu-placement.md](contracts/menu-placement.md) | layout, on every open and resize | which side of the point the menu sits on |

## Placement selection

```text
open at (x, y)
  └─ below-right fits?        → below-right        (FR-001)
     └─ below-left fits?      → left of the point  (FR-002)
        └─ above-right fits?  → above the point    (FR-003)
           └─ above-left fits?→ above-left         (FR-004)
              └─ pinned to the window’s top (FR-005); horizontally, entries wrap instead
```

The browser runs this on every open and resize (FR-006). Without anchor positioning, the menu point is written to the menu itself and the menu opens below-right, as today (FR-008).
