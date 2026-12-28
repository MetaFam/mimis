import { Marked, type MarkedToken, type Token, type Tokens } from 'marked'
import { parseLink, type Link } from '#lib/links.js'
import { splitName } from '#lib/mimetypes.js'

/** Where a Markdown link leads. */
export type Destination = (
  | { to: 'web', href: string }
  | { to: 'ipfs', cid: string }
  | { to: 'heading', id: string }
  | { to: 'published', link: Link }
  | { to: 'path', path: Array<string> }
)

const marked = new Marked({ gfm: true })

// Prefixed, so a heading can’t take an id the site uses.
const idFor = (slug: string) => `doc-${slug}`

/** An entity, such as `&copy;`. */
const ENTITY = /&(#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi

/** A heading’s anchor, as GitHub makes them. */
const slugOf = (text: string) => (
  text.replace(ENTITY, '').trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '').replaceAll(' ', '-')
)

const plainOf = (tokens: Array<Token>): string => (
  tokens.map((token) => {
    if(token.type === 'html') return ''
    return 'tokens' in token && token.tokens ? plainOf(token.tokens) : ('text' in token ? token.text : '')
  }).join('')
)

/** `text`’s tokens, & the id of each of its headings. */
export function parse(text: string) {
  const tokens = marked.lexer(text)
  const ids = new Map<Token, string>()
  const taken = new Set<string>()
  marked.walkTokens(tokens, (token) => {
    if(token.type !== 'heading') return
    const slug = slugOf(plainOf((token as Tokens.Heading).tokens))
    let unique = slug
    for(let count = 1; taken.has(unique); count++) unique = `${slug}-${count}`
    taken.add(unique)
    ids.set(token, idFor(unique))
  })
  return { tokens: tokens as Array<MarkedToken>, ids }
}

function decoded(text: string) {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Where `href` leads from the file at `path`, or `null` if nowhere a
 * link may go, such as `javascript:`. A file is at a Spot named without
 * its extension, so a link to `notes.md` leads to `notes`.
 */
export function destinationOf(href: string, path: Array<string>): Destination | null {
  href = href.trim()
  if(href.startsWith('#')) return { to: 'heading', id: idFor(decoded(href.slice(1)).toLowerCase()) }
  if(href.startsWith('//')) return { to: 'web', href: `https:${href}` }
  if(/^(https?|mailto):/i.test(href)) return { to: 'web', href }
  const cid = href.match(/^ipfs:\/\/([^?#]+)/i)?.[1]
  if(cid) return { to: 'ipfs', cid }
  const link = parseLink(href)
  if(link) return { to: 'published', link }
  if(/^[\p{L}][\p{L}\d+.-]*:/u.test(href)) return null

  const [file] = href.split(/[?#]/)
  if(!file) return null
  const found = file.startsWith('/') ? [] : path.slice(0, -1)
  const names = file.split('/')
  for(const [index, name] of names.entries()) {
    if(name === '' || name === '.') continue
    if(name === '..') {
      found.pop()
    } else {
      const whole = decoded(name)
      found.push(index === names.length - 1 ? splitName(whole).title! : whole)
    }
  }
  return { to: 'path', path: found }
}

/** `text` with entities such as `&copy;` as the characters they stand for. */
export function unescaped(text: string) {
  return text.replace(ENTITY, (entity) => {
    const area = document.createElement('textarea')
    area.innerHTML = entity
    return area.value
  })
}

/** What raw HTML in a document says, since its elements are never made. */
export function textIn(html: string) {
  // A parsed document is inert: nothing in it runs or loads.
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  for(const element of body.querySelectorAll('script, style, template')) element.remove()
  return body.textContent.trim()
}
