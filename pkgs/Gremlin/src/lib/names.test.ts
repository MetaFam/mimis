import { describe, expect, it } from 'vitest'
import { isHttpError } from '@sveltejs/kit'
import { nameProblem, shortened, validName } from '#lib/names.js'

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

describe('“Mïmis” (2026-12-20)', () => {
  it('is a name like any other, at the root too', () => {
    expect(nameProblem('Mïmis')).toBeNull()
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

  describe('of a users list’s name', () => {
    const device = '12345678-9abc-def0-1234-56789abcd789'

    it('puts the checksummed address over the device, each around an ellipsis', () => {
      expect(shortened(`?author=${address.toLowerCase()}&device=${device}`)).toBe('0x5aAe…eAed\n12345…-…789')
    })

    it('is only the address without a device', () => {
      expect(shortened(`?author=${address.toLowerCase()}`)).toBe('0x5aAe…eAed')
    })

    it.each([
      ['no author', `?device=${device}`],
      ['an author who isn’t an address', `?author=notes&device=${device}`],
      ['a device that isn’t a UUID', `?author=${address}&device=phone`],
    ])('leaves one with %s as it is', (_, name) => {
      expect(shortened(name)).toBe(name)
    })
  })
})
