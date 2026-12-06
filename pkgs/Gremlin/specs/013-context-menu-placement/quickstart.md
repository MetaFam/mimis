# Quickstart: Keep the Context Menu on Screen

## Automated checks

```sh
npx vitest run --project client src/lib/components/FileBrowser.svelte.test.ts -t "menu"
pnpm run lint && pnpm run check && pnpm test
```

Expected: the placement tests pass every row of [contracts/menu-placement.md](contracts/menu-placement.md), and the existing context-menu tests still pass.

## Manual validation (`pnpm dev`, signed in)

1. **Right edge** (Story 1): narrow the window until a tile sits at the right edge, then Ctrl+click it. Expect the menu’s right edge at the pointer, with “Edit /… in VS Code” and “Rename …” fully readable.
2. **Bottom edge** (Story 2): scroll so a tile sits at the bottom, then Ctrl+click it. Expect the menu to open upward, with “Delete …” visible.
3. **Corner**: Ctrl+click near the bottom-right corner. Expect the menu above and to the left.
4. **Room to spare** (SC-004): Ctrl+click a tile at the top-left. Expect the menu exactly as before.
5. **Long press**: in device emulation, long-press a right-edge tile. Expect the same as step 1.
6. **Two panes** (R4): turn on dual panes and open the menu in the right pane near its right edge. Expect it beside the pointer in that pane, not in the other pane.
7. **Tiny window** (FR-005): make the window just wider than the menu and open it in the middle. Expect it inside the window, against its left edge.
