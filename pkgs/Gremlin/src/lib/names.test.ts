import { describe, expect, it } from 'vitest'
import { isHttpError } from '@sveltejs/kit'
import { nameProblem, reservedAt, shortened, validName } from '#lib/names.js'

describe('validName (FR-007)', () => {
  it.each([
    ['hats', 'hats'],
    ['  hats  ', 'hats'],
    ['Hat', 'Hat'],
    ['chapeau ☂', 'chapeau ☂'],
    ['été', 'été'],
    ['a?b', 'a?b'],
    ['a#b', 'a#b'],
    ['50%', '50%'],
    ['two words', 'two words'],
    ['帽子 🎩', '帽子 🎩'],
  ])('accepts %j as %j', (name, trimmed) => {
    expect(validName(name)).toBe(trimmed)
    expect(nameProblem(name)).toBeNull()
  })

  it.each([
    ['', '“” isn’t a name: it’s empty.'],
    ['   ', '“   ” isn’t a name: it’s empty.'],
    ['.', '“.” isn’t a name: it’s reserved.'],
    ['..', '“..” isn’t a name: it’s reserved.'],
    [' .. ', '“ .. ” isn’t a name: it’s reserved.'],
    ['a/b', '“a/b” isn’t a name: it contains “/”.'],
  ])('refuses %j with its reason', (name, reason) => {
    expect(nameProblem(name)).toBe(reason)
    try {
      validName(name)
      expect.unreachable()
    } catch(err) {
      expect(isHttpError(err)).toBe(true)
      expect(err).toMatchObject({ status: 400, body: { message: reason } })
    }
  })
})

describe('reservedAt (017 FR-001)', () => {
  it.each([['Mïmis'], [' Mïmis '], ['Mïmis'.normalize('NFD')]])('refuses %j at the root', (name) => {
    try {
      reservedAt([], name)
      expect.unreachable()
    } catch(err) {
      expect(isHttpError(err)).toBe(true)
      expect(err).toMatchObject({ status: 409, body: { message: '“Mïmis” at the root is the system’s folder.' } })
    }
  })

  it.each([
    [['docs'], 'Mïmis'],
    [[], 'mïmis'],
    [[], 'Mimis'],
  ])('allows %j / %j', (parent, name) => {
    expect(() => reservedAt(parent, name)).not.toThrow()
  })
})

describe('shortened', () => {
  const address = '0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed'

  it('keeps an address’s first & last four digits around an ellipsis', () => {
    expect(shortened(address)).toBe('0x5aAe…eAed')
    expect(shortened(address.toLowerCase())).toBe('0x5aae…eaed')
  })

  it.each([
    ['a name', 'notes'],
    ['an empty name', ''],
    ['an address a digit short', address.slice(0, -1)],
    ['an address a digit long', `${address}0`],
    ['forty hex digits without `0x`', address.slice(2)],
    ['`0x` & forty letters that aren’t hex', `0x${'g'.repeat(40)}`],
  ])('leaves %s as it is', (_, name) => {
    expect(shortened(name)).toBe(name)
  })
})
