# Contract: Item Menu Placement

For a menu opened at window point `(x, y)`, with the menu `w` wide and `h` tall and the window `W` × `H`, the menu’s box (`getBoundingClientRect()`) is:

| Condition | Placement | left | top |
| --- | --- | --- | --- |
| `x + w ≤ W` and `y + h ≤ H` | below-right | `x` | `y` |
| `x + w > W`, `x − w ≥ 0`, `y + h ≤ H` | below-left | `x − w` | `y` |
| `x + w ≤ W`, `y + h > H`, `y − h ≥ 0` | above-right | `x` | `y − h` |
| `x + w > W`, `x − w ≥ 0`, `y + h > H`, `y − h ≥ 0` | above-left | `x − w` | `y − h` |
| doesn’t fit on either side horizontally | entries wrap to the room beside the point | `x` | as above for `y` |
| doesn’t fit on either side vertically (`h ≤ H`) | pinned block | as above for `x` | `0` |

Tolerance: ±2 px (SC-002).

## Invariants

- In every row, `0 ≤ left`, `left + w ≤ W`, `0 ≤ top` and `top + h ≤ H` (SC-001).
- The menu is open (`:popover-open`) as soon as `openMenu()` returns, already in its final place (SC-003).
- Each FileBrowser’s menu is anchored only to its own point, even with two panes open (R4).
- Without anchor-positioning support, `left = x` and `top = y` (FR-008).

## Openers covered (FR-007)

Ctrl+click and long press, on a tile, a table row, `⨷`, the listing’s background, and a Content in the Contents table. All of them reach `openMenu(evt, …)`.
