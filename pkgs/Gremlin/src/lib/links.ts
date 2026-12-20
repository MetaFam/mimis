import { SYSTEM } from '#lib/names.js'
import { SPOTS, queryOf, type View } from '#lib/views.js'

/** A Mïmis link: a path in what `author` published, from `device` or every one. */
export interface Link {
  author: string
  device?: string
  path: Array<string>
}
export type Published = Omit<Link, 'path'>
/** A published tree: an author’s, or, with no author, one the path itself leads into. */
export type Reference = Published | { author?: undefined, device?: string }

const ADDRESS = /^0x[0-9a-f]{40}$/i
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Parsed by hand: the URL parser refuses a scheme that isn’t ASCII, as
// `mïmis` isn’t.
const LINK = new RegExp(
  `^(?:mïmis|mimis|web\\+mimis)://(${ADDRESS.source.slice(1, -1)})`
  + `(?:@(${UUID.source.slice(1, -1)}))?(/.*)?$`,
  'iu',
)

export function parseLink(text: string): Link | null {
  const [, author, device, rest = ''] = text.normalize('NFC').match(LINK) ?? []
  if(!author) return null
  try {
    return {
      author: author.toLowerCase(),
      ...(device ? { device: device.toLowerCase() } : {}),
      path: rest.split('/').filter(Boolean).map(decodeURIComponent),
    }
  } catch {
    return null
  }
}

const SAFE = /[\w\-.~!$&'()*+,;=:@]/u
const escaped = (segment: string) => (
  [...segment].map((char) => (
    SAFE.test(char) || char.codePointAt(0)! > 0x7f ? char : encodeURIComponent(char)
  )).join('')
)
const trailing = (path: Array<string>) => (path.length > 0 ? '/' : '')

export function formatLink({ author, device, path }: Link) {
  return (
    `mïmis://${author.toLowerCase()}${device ? `@${device.toLowerCase()}` : ''}`
    + `/${path.map(escaped).join('/')}${trailing(path)}`
  )
}

export function siteURL({ author, device, path }: Link, view: View = SPOTS) {
  return (
    `/${path.map(encodeURIComponent).join('/')}${trailing(path)}`
    + queryOf(view, {
      author: author.toLowerCase(), ...(device ? { device: device.toLowerCase() } : {}),
    })
  )
}

/**
 * The published reference in a site URL’s query, or under `/Mïmis/`
 * without an author: `null` for the visitor’s own tree, &
 * `'malformed'` for one that can’t be read. A device alone is of
 * whoever a users list on the path leads to, so it needs both.
 */
export function publishedOf(
  params: Pick<URLSearchParams, 'get' | 'has'>, path: Array<string> = [],
): Reference | 'malformed' | null {
  const author = params.get('author')
  const device = params.get('device')
  const system = author == null && path[0]?.normalize('NFC') === SYSTEM
  if(author == null && device == null && !system) return null
  const led = author == null && device != null && path.length > 1
  if(!system && !led && (author == null || !ADDRESS.test(author))) return 'malformed'
  if(device != null && !UUID.test(device)) return 'malformed'
  return {
    ...(author == null ? {} : { author: author.toLowerCase() }),
    ...(device == null ? {} : { device: device.toLowerCase() }),
  }
}
