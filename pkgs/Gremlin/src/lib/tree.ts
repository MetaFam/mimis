import type { Node, DirNode } from '../types'

type MaybePromise<T> = T | Promise<T>

/** `R` is what `descendingTo` makes of each node. */
export interface WalkOut<R = unknown> {
  descendingTo: R | undefined
  descendingFrom: unknown
  ascendingFrom: unknown
  ascendingTo: unknown
  walk: WalkOut<R> | null
}

type AtNode<T, R> = {
  root: T
  walker: Walker<T, R>
  out: WalkOut<R>
}
type BetweenNodes<T, R> = {
  from: T
  to: T
  walker: Walker<T, R>
  out: WalkOut<R>
}

export interface Walker<T, R = unknown> {
  descendingTo?: (at: AtNode<T, R>) => MaybePromise<R | undefined>
  descendingFrom?: (between: BetweenNodes<T, R>) => unknown
  ascendingTo?: (between: BetweenNodes<T, R>) => unknown
  ascendingFrom?: (at: AtNode<T, R>) => unknown
  count?: number
}

// Leaves carry no `children` at all, so `T` can’t be constrained to
// `{ children?: Array<T> }` without TypeScript rejecting them.
const childrenOf = <T>(node: T) => (
  (node as { children?: Array<T> }).children
)

export async function walk<T extends object, R = unknown>(
  { tree, walker }: { tree: T, walker: Walker<T, R> }
) {
  const out: WalkOut<R> = {
    descendingTo: undefined,
    descendingFrom: null,
    ascendingFrom: null,
    ascendingTo: null,
    walk: null,
  }

  out.descendingTo = await walker.descendingTo?.({ root: tree, walker, out })
  for(const child of childrenOf(tree) ?? []) {
    out.descendingFrom = await walker.descendingFrom?.(
      { from: tree, to: child, walker, out }
    )

    out.walk = await walk({ tree: child, walker })

    out.ascendingTo = await walker.ascendingTo?.(
      { to: tree, from: child, walker, out }
    )
  }
  out.ascendingFrom = await walker.ascendingFrom?.({ root: tree, walker, out })

  return out
}

export function filter<T extends object>(
  { tree, fn }: { tree: T, fn: (node: T) => boolean }
): T {
  const children = childrenOf(tree)
  if(children == null) return tree
  return {
    ...tree,
    children: (
      children
      .filter(fn)
      .map((child) => filter({ tree: child, fn }))
    ),
  }
}

export function isDirNode(node?: Node | null): node is DirNode {
  if(node == null) return false
  return node.type === 'directory'
}

/** Add a `selected = true` attribute to every node in a tree. */
export function selectAll(roots: Array<Node> | Node) {
  const select = (node: Node) => {
    node.selected = true
    for(const child of (node as DirNode).children ?? []) {
      select(child)
    }
    return node
  }
  if(Array.isArray(roots)) {
    return roots.map((root) => select(root))
  }
  return select(roots)
}

export function expandLevels(
  { tree, levels }: { tree: Node, levels: number }
) {
  const expand = (node: Node, level: number) => {
    if(level > 0) {
      node.expanded = true
      for(const child of (node as DirNode).children ?? []) {
        expand(child, level - 1)
      }
    }
  }
  expand(tree, levels)
}
