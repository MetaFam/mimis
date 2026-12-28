import { goto } from '$app/navigation'
import { resolve } from '$app/paths'
import type { Placement } from '#lib/drops.js'
import { toHTTP } from '#lib/gateway.js'
import Folder from '#assets/folder.svg?url'
import People from '#assets/users.svg?url'
import { addressOf } from '#lib/address.js'
import { iconFor, type KnownTypes } from '#lib/icons.js'
import { publishedOf, type Reference } from '#lib/links.js'
import { shortened } from '#lib/names.js'
import type { Child, Content, Listing } from '#lib/remotes/listing.remote.js'
import type { Entry, PublishedListing } from '#lib/remotes/published.remote.js'
import { BEST, SPOTS, type View } from '#lib/views.js'

type Id = Child['ids'][number]

/**
 * What an item’s menu acts on: the Spot at `target`, its link from the
 * folder shown, whether to offer its Contents, & the Content whose
 * versions it offers.
 */
export interface MenuTarget {
  target: Array<string>
  /** `moved`: the user’s mount behind it, if its link has moved. */
  link?: { name: string, id: Id, from: Id, moved?: string }
  contents?: boolean
  content?: Content
}

/** The folder whose entries are shown, & what they do there. */
export interface Place {
  path: Array<string>
  published: Reference | null
  go: (path: Array<string>, view?: View) => void
  openMenu: (evt: MouseEvent, entry: MenuTarget) => void
}

/** An entry of a folder, as either layout shows it. */
export interface Tile {
  key: string
  name: string
  /** The name in full, or what stands for it. */
  label: string
  at: Array<string>
  href: string
  go: (path: Array<string>) => void
  /** Its preview, or an icon. */
  src: string | null
  /** Whether `src` has to be fetched, & so has a placeholder. */
  remote: boolean
  fallback?: string
  alt: string
  type?: string
  size: number | null
  choices: number
  childCount?: number | null
  /** The listed Spot’s own Contents, rather than something in it. */
  own?: boolean
  moved?: string
  menu?: (evt: MouseEvent) => void
  /** What dragging it moves: a Spot, or a Content, from `from`. */
  drag?: { kind: 'spot' | 'content', id: Id, from: Id }
  /** How it takes what’s dropped on it, if it does. */
  drop?: { named: string | null, placement: () => Placement, moves?: boolean }
}

/** How an entry shows its best Content: its preview, or its type’s icon. */
function faceOf(contents: Array<Content>, name: string) {
  const best = contents.at(0)
  const { icon, glyph, displayable } = iconFor(best?.type as KnownTypes)
  const inline = displayable === true && best != null
  return {
    type: best?.type,
    src: inline ? (icon ?? toHTTP({ cid: best.cid })) : icon,
    remote: inline && icon == null,
    alt: inline ? name : glyph,
    size: best?.size ?? null,
    choices: contents.length,
  }
}

function tileFor(
  { name, ids: [id], parents: [from], contents, moved, childCount, script }: Child,
  { path, published, go, openMenu }: Place,
): Tile {
  const at = [...path, name]
  const [best] = contents
  return {
    ...faceOf(contents, name),
    ...(script && !best ? { src: People, remote: false } : {}),
    key: name,
    name,
    label: name,
    at,
    href: addressOf(at, SPOTS, published),
    go,
    childCount: script ? null : childCount,
    moved,
    ...(published ? {} : {
      menu: (evt) => openMenu(evt, {
        target: at, link: { name, id, from, moved }, contents: best != null, content: best,
      }),
      drag: { kind: 'spot', id, from },
      // Nothing nests in a folder whose entries are computed.
      drop: { named: name, placement: () => script ? 'alternative' : 'entry' },
    }),
  }
}

/**
 * The listed Spot’s own Contents, as an entry before its children,
 * dragged as its best Content, if that’s in the user’s `own` Spot.
 */
function ownTile(
  { contents, own }: Pick<Listing, 'contents' | 'own'>,
  { path, published, go, openMenu }: Place,
): Tile {
  const [best] = contents
  return {
    ...faceOf(contents, '⨷'),
    // Children are keyed by name, & one may be named ⨷, but none ''.
    key: '',
    own: true,
    name: '⨷',
    label: 'Its own Contents',
    at: path,
    href: addressOf(path, BEST, published),
    go: () => go(path, BEST),
    ...(published ? {} : {
      menu: (evt) => openMenu(evt, { target: path, contents: true, content: best }),
      ...(best.spot === own ? { drag: { kind: 'content', id: best.id, from: best.spot } } : {}),
      drop: { named: path.at(-1) ?? null, placement: () => 'entry', moves: false },
    }),
  }
}

/** Where the picture of whoever `at`, after a script’s name, leads to is served. */
const pictureURL = (at: Array<string>) => (
  resolve('/api/picture/[...path]', { path: at.map(encodeURIComponent).join('/') })
)

/** The tree an entry named by the site’s query for it, as a users list names a device, leads to. */
function treeOf(name: string) {
  if(!name.startsWith('?')) return null
  const tree = publishedOf(new URLSearchParams(name))
  return tree && tree !== 'malformed' && tree.author ? tree : null
}

/** An entry a script computes: inert, & opened by its name, or at the root of the tree it names. */
export function entryTile(
  { name, contents, by }: Entry & { by?: string }, { path, published, go }: Place,
): Tile {
  const at = [...path, name]
  const tree = treeOf(name)
  const href = tree ? addressOf([], SPOTS, tree) : addressOf(at, SPOTS, published)
  return {
    ...faceOf(contents ?? [], name),
    ...(contents ? {} : { src: pictureURL(by ? [by, name] : at), remote: true }),
    key: name,
    name: shortened(name),
    label: name,
    at,
    href,
    go: tree ? () => goto(resolve(href)) : go,
    alt: name,
    // Only computed entries fall back, so a file’s broken picture still looks broken.
    fallback: Folder,
  }
}

/** A listing’s entries: its own Contents, if it has children too, & then them. */
export const tilesOf = (here: Listing | PublishedListing, place: Place) => [
  ...(here.children.length > 0 && here.contents.length > 0 ? [ownTile(here, place)] : []),
  ...here.children.map((child) => (
    child.by ? entryTile({ name: child.name, by: child.by }, place) : tileFor(child, place)
  )),
]
