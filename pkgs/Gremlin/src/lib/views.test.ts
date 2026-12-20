import { describe, expect, it } from 'vitest'
import type { Child, Content } from '#lib/remotes/listing.remote.js'
import { SPOTS, queryOf, screenOf, viewOf, type View } from './views.js'

const content = (uuid: string): Content => ({
  id: uuid, uuid, cid: `bafy${uuid}`, type: 'image/png', size: 1, spot: 1, versions: 1,
})
const child = (name: string): Child => ({
  name, ids: [2], parents: [1], contents: [], container: true, childCount: 1,
})
const params = (query: string) => new URLSearchParams(query)

describe('viewOf & queryOf (FR-015)', () => {
  it.each<[View, string]>([
    [SPOTS, ''],
    [{ screen: 'contents' }, '?contents'],
    [{ screen: 'content', content: 'u1' }, '?content=u1'],
    [{ screen: 'content', content: 'u1', version: 'bafyV' }, '?content=u1&version=bafyV'],
    [{ screen: 'versions', content: 'u1' }, '?versions=u1'],
    [{ screen: 'best' }, '?best'],
  ])('writes %j as %j & reads it back', (view, query) => {
    expect(queryOf(view)).toBe(query)
    expect(viewOf(params(query))).toEqual(view)
  })

  it.each(['a&b=c', 'two words', '帽子 🎩', '50%'])(
    'keeps the value %j through the round trip',
    (value) => {
      const view: View = { screen: 'content', content: value, version: value }
      expect(viewOf(params(queryOf(view)))).toEqual(view)
    },
  )

  const author = '0x00000000000000000000000000000000000000a1'
  const device = '0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b'
  it.each<[View, string]>([
    [SPOTS, ''],
    [{ screen: 'contents' }, '&contents'],
    [{ screen: 'content', content: 'u1', version: 'bafyV' }, '&content=u1&version=bafyV'],
    [{ screen: 'versions', content: 'u1' }, '&versions=u1'],
    [{ screen: 'best' }, '&best'],
  ])('writes the published reference first, then %j’s own parameters', (view, rest) => {
    expect(queryOf(view, { author, device })).toBe(`?author=${author}&device=${device}${rest}`)
    expect(queryOf(view, { author })).toBe(`?author=${author}${rest}`)
    expect(viewOf(params(queryOf(view, { author, device })))).toEqual(view)
  })

  it('writes no author for a reference without one (017)', () => {
    expect(queryOf(SPOTS, { device: 'd' })).toBe('?device=d')
    expect(queryOf(SPOTS, {})).toBe('')
    expect(queryOf({ screen: 'contents' }, {})).toBe('?contents')
  })

  it('prefers versions, then content, then contents', () => {
    expect(viewOf(params('?versions=a&content=b&contents')))
    .toEqual({ screen: 'versions', content: 'a' })
    expect(viewOf(params('?content=b&contents'))).toEqual({ screen: 'content', content: 'b' })
  })

  it('prefers contents, then content, to best', () => {
    expect(viewOf(params('?contents&best'))).toEqual({ screen: 'contents' })
    expect(viewOf(params('?content=u&best'))).toEqual({ screen: 'content', content: 'u' })
    expect(viewOf(params('?best'))).toEqual({ screen: 'best' })
  })

  it('ignores a version without a content', () => {
    expect(viewOf(params('?version=x'))).toEqual(SPOTS)
  })

  it.each(['', '?', '?unknown=1', '?content=', '?versions='])(
    'reads %j as the Spots',
    (query) => {
      expect(viewOf(params(query))).toEqual(SPOTS)
    },
  )
})

describe('screenOf (R2)', () => {
  const [first, second] = [content('c1'), content('c2')]
  const leaf = { contents: [first, second], children: [] }
  const folder = { contents: [], children: [child('docs')] }
  const both = { contents: [first], children: [child('docs')] }
  const empty = { contents: [], children: [] }

  it('shows a Spot with children as A', () => {
    expect(screenOf(folder, SPOTS)).toEqual({ screen: 'A' })
  })

  it('shows an empty Spot as A', () => {
    expect(screenOf(empty, SPOTS)).toEqual({ screen: 'A' })
  })

  it('shows a Spot with children & Contents as A', () => {
    expect(screenOf(both, SPOTS)).toEqual({ screen: 'A' })
  })

  it('shows a leaf as B, its best Content', () => {
    expect(screenOf(leaf, SPOTS)).toEqual({ screen: 'B', content: first })
  })

  it.each([['a Spot with children', both], ['a leaf', leaf]])(
    'shows the best of %s as B, when asked for it',
    (_, listed) => {
      expect(screenOf(listed, { screen: 'best' })).toEqual({ screen: 'B', content: first })
    },
  )

  it.each([['a Spot with children', folder], ['an empty Spot', empty]])(
    'shows %s with no Contents as A, though asked for its best',
    (_, listed) => {
      expect(screenOf(listed, { screen: 'best' })).toEqual({ screen: 'A' })
    },
  )

  it.each([['a leaf', leaf], ['a Spot with children', both]])(
    'shows the Contents of %s as C',
    (_, listed) => {
      expect(screenOf(listed, { screen: 'contents' })).toEqual({ screen: 'C' })
    },
  )

  it('shows a listed Content as D, with the version asked for', () => {
    expect(screenOf(leaf, { screen: 'content', content: 'c2' }))
    .toEqual({ screen: 'D', content: second })
    expect(screenOf(leaf, { screen: 'content', content: 'c2', version: 'bafyOld' }))
    .toEqual({ screen: 'D', content: second, version: 'bafyOld' })
  })

  it('shows a listed Content’s versions as E', () => {
    expect(screenOf(both, { screen: 'versions', content: 'c1' }))
    .toEqual({ screen: 'E', content: first })
  })

  it.each<View>([
    { screen: 'content', content: 'gone' },
    { screen: 'content', content: 'gone', version: 'bafyOld' },
    { screen: 'versions', content: 'gone' },
  ])('falls back to C, saying what’s gone, for %j (FR-016)', (view) => {
    expect(screenOf(leaf, view)).toEqual({ screen: 'C', gone: 'gone' })
  })
})
