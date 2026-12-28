import { describe, expect, it } from 'vitest'
import { completed, nameAt, pathOf, startsWith, textOf } from './typedPath.js'

describe('textOf()', () => {
  it.each([
    [[], true, '/'],
    [[], false, '/'],
    [['docs', 'notes'], true, '/docs/notes/'],
    [['docs', 'readme'], false, '/docs/readme'],
  ])('writes %j, a folder: %j, as %j', (path, folder, text) => {
    expect(textOf(path, folder)).toBe(text)
  })

  it('writes a folder unless told otherwise', () => {
    expect(textOf(['docs', 'notes'])).toBe('/docs/notes/')
  })
})

describe('pathOf()', () => {
  it.each([
    ['/docs/notes/', ['docs', 'notes']],
    ['docs//notes', ['docs', 'notes']],
    ['', []],
    ['///', []],
  ])('reads %j as %j', (text, path) => {
    expect(pathOf(text)).toEqual(path)
  })

  it.each([
    [['100%', 'a%41']], [['a?b#c&d', 'with space']], [['𝕏 é', '👩‍👩‍👧', 'Mïmis']], [[]],
  ])('reads back what textOf() writes for %j', (path) => {
    expect(pathOf(textOf(path, true))).toEqual(path)
    expect(pathOf(textOf(path, false))).toEqual(path)
  })
})

/** The text & cursor `marked` shows, with the cursor as a “‸”. */
const at = (marked: string) => ({ text: marked.replace('‸', ''), caret: marked.indexOf('‸') })

describe('nameAt()', () => {
  it.each([
    ['/docs/no‸', ['docs'], 'no', 'no'],
    ['/docs/‸', ['docs'], '', ''],
    ['/do‸cs/notes/', [], 'do', 'docs'],
    ['‸/docs', [], '', ''],
    ['do‸', [], 'do', 'do'],
    ['‸', [], '', ''],
    ['//docs//𝕏‸ é/x', ['docs'], '𝕏', '𝕏 é'],
  ])('finds the name in %j', (marked, folder, typed, whole) => {
    const { text, caret } = at(marked)
    const { start, end, ...found } = nameAt(text, caret)
    expect(found).toEqual({ folder, typed })
    expect(text.slice(start, end)).toBe(whole)
    expect(start + typed.length).toBe(caret)
  })
})

describe('startsWith()', () => {
  it.each([
    ['Notes', 'no', true],
    ['notes', 'NO', true],
    ['\u00e9t\u00e9', 'e\u0301', true],
    ['e\u0301te\u0301', '\u00e9', true],
    ['notes', '', true],
    ['notes', 'ote', false],
    ['no', 'notes', false],
  ])('%j with %j: %j', (name, typed, does) => {
    expect(startsWith(name, typed)).toBe(does)
  })
})

describe('completed()', () => {
  it.each([
    ['/docs/no‸', { name: 'Novels', folder: true }, '/docs/Novels/‸'],
    ['/docs/re‸', { name: 'readme', folder: false }, '/docs/readme‸'],
    ['/do‸/notes/', { name: 'docs', folder: true }, '/docs/‸notes/'],
    ['/d‸ox/notes/', { name: 'doc', folder: false }, '/doc‸/notes/'],
    ['/‸', { name: '$& $1', folder: true }, '/$& $1/‸'],
  ])('completes %j by %j', (marked, by, result) => {
    const { text, caret } = at(marked)
    expect(completed(text, nameAt(text, caret), by)).toEqual(at(result))
  })
})
