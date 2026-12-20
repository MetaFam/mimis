import { describe, expect, it } from 'vitest'
import { formatLink, parseLink, publishedOf, siteURL } from './links.js'

const author = `0x${'a11'.repeat(13)}a`
const Author = `0x${'A11a11'.repeat(6)}a11A`
const device = '019a2b3c-4d5e-7f60-8a7b-9c0d1e2f3a4b'

describe('parseLink', () => {
  it.each([
    'mïmis', 'mimis', 'web+mimis', 'MIMIS', 'Web+Mimis', 'mïmis',
  ])('reads the %s scheme', (scheme) => {
    expect(parseLink(`${scheme}://${author}@${device}/test/path/`))
    .toEqual({ author, device, path: ['test', 'path'] })
  })

  it('lowercases a mixed-case author & device', () => {
    expect(parseLink(`mïmis://${Author}@${device.toUpperCase()}/a/`))
    .toEqual({ author: Author.toLowerCase(), device, path: ['a'] })
  })

  it.each([
    [`mïmis://${author}@${device}/a/b`, ['a', 'b']],
    [`mïmis://${author}@${device}/a/b/`, ['a', 'b']],
    [`mïmis://${author}@${device}/`, []],
    [`mïmis://${author}@${device}`, []],
    [`mïmis://${author}@${device}/a//b/`, ['a', 'b']],
    [`mïmis://${author}@${device}/ünï/帽子 🎩/`, ['ünï', '帽子 🎩']],
    [`mïmis://${author}@${device}/a%20b.txt`, ['a b.txt']],
    [`mïmis://${author}@${device}/50%25/`, ['50%']],
  ])('reads the path of %s', (link, path) => {
    expect(parseLink(link)?.path).toEqual(path)
  })

  it('reads a link with no device, for a conglomeration (FR-020)', () => {
    expect(parseLink(`mïmis://${author}/docs/`)).toEqual({ author, path: ['docs'] })
    expect(parseLink(`mimis://${author}`)).toEqual({ author, path: [] })
  })

  it.each([
    ['another scheme', `http://${author}@${device}/a/`],
    ['IPFS', `ipfs://${author}@${device}/a/`],
    ['no author', `mïmis://@${device}/a/`],
    ['an @ with no device', `mïmis://${author}@/a/`],
    ['a 39-digit author', `mïmis://${author.slice(0, -1)}@${device}/a/`],
    ['a device that isn’t a UUID', `mïmis://${author}@laptop-1/a/`],
    ['nothing', ''],
    ['surrounding text', `see mimis://${author}@${device}/a/`],
    ['whitespace in the authority', `mïmis://${author} @${device}/a/`],
    ['a broken escape', `mïmis://${author}@${device}/%E0%A4%A/`],
  ])('refuses %s', (_, link) => {
    expect(parseLink(link)).toBeNull()
  })
})

describe('formatLink', () => {
  it('writes the mïmis scheme, a lowercase author, & a trailing slash', () => {
    expect(formatLink({ author: Author, device, path: ['test', 'path'] }))
    .toBe(`mïmis://${Author.toLowerCase()}@${device}/test/path/`)
  })

  it('writes the root & a link with no device', () => {
    expect(formatLink({ author, device, path: [] })).toBe(`mïmis://${author}@${device}/`)
    expect(formatLink({ author, path: ['docs'] })).toBe(`mïmis://${author}/docs/`)
  })

  it.each([
    [['a b.txt']],
    [['50%', 'x?y#z']],
    [['ünï', '帽子 🎩']],
    [['a/b']],
  ])('round-trips %j through parseLink', (path) => {
    const link = { author, device, path }
    expect(parseLink(formatLink(link))).toEqual(link)
  })

  it('leaves non-ASCII segments as they are', () => {
    expect(formatLink({ author, device, path: ['ünï'] })).toBe(`mïmis://${author}@${device}/ünï/`)
  })
})

describe('siteURL', () => {
  it('puts the path in the URL & the author & device in its query', () => {
    expect(siteURL({ author: Author, device, path: ['test', 'path'] }))
    .toBe(`/test/path/?author=${author}&device=${device}`)
  })

  it('writes the root & a link with no device', () => {
    expect(siteURL({ author, device, path: [] })).toBe(`/?author=${author}&device=${device}`)
    expect(siteURL({ author, path: ['test', 'path'] })).toBe(`/test/path/?author=${author}`)
  })

  it('percent-encodes each segment', () => {
    expect(siteURL({ author, device, path: ['ünï', 'a b.txt'] }))
    .toBe(`/%C3%BCn%C3%AF/a%20b.txt/?author=${author}&device=${device}`)
  })

  it('appends a view’s parameters after the author & device', () => {
    expect(siteURL({ author, device, path: ['a'] }, { screen: 'content', content: 'u1' }))
    .toBe(`/a/?author=${author}&device=${device}&content=u1`)
  })
})

describe('publishedOf', () => {
  const of = (query: string) => publishedOf(new URLSearchParams(query))

  it('is null without an author or device: the visitor’s own tree', () => {
    expect(of('')).toBeNull()
    expect(of('content=u1')).toBeNull()
  })

  it('gives both, lowercased', () => {
    expect(of(`author=${Author}&device=${device.toUpperCase()}`))
    .toEqual({ author, device })
  })

  it('gives the author alone, for a conglomeration (FR-020)', () => {
    expect(of(`author=${author}`)).toEqual({ author })
  })

  it.each([
    ['a device without an author', `device=${device}`],
    ['an invalid author', `author=0x12&device=${device}`],
    ['an invalid device', `author=${author}&device=laptop-1`],
    ['an empty device', `author=${author}&device=`],
  ])('is malformed for %s', (_, query) => {
    expect(of(query)).toBe('malformed')
  })
})

describe('publishedOf with a path (017)', () => {
  const of = (query: string, path: Array<string>) => publishedOf(new URLSearchParams(query), path)

  it('is an author-less reference under /Mïmis/', () => {
    expect(of('', ['Mïmis', 'users'])).toEqual({})
    expect(of('', ['Mïmis'])).toEqual({})
  })

  it('compares the system folder’s name in NFC', () => {
    expect(of('', ['Mïmis'])).toEqual({})
  })

  it('keeps a device under /Mïmis/, lowercased', () => {
    expect(of(`device=${device.toUpperCase()}`, ['Mïmis'])).toEqual({ device })
  })

  it('is malformed for a bad device under /Mïmis/', () => {
    expect(of('device=bad', ['Mïmis'])).toBe('malformed')
  })

  it('is malformed for a device alone elsewhere, as before', () => {
    expect(of(`device=${device}`, ['docs'])).toBe('malformed')
  })

  it('reads a device alone below a folder, which may be a users list', () => {
    expect(of(`device=${device}`, ['users', '0xabc'])).toEqual({ device })
    expect(of('device=bad', ['users', '0xabc'])).toBe('malformed')
  })

  it('reads an author as before, even under /Mïmis/', () => {
    expect(of(`author=${author}`, ['Mïmis'])).toEqual({ author })
  })

  it('is null for the visitor’s own tree elsewhere', () => {
    expect(of('', ['docs'])).toBeNull()
  })
})
