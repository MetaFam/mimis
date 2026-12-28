import { describe, expect, it } from 'vitest'
import { stampOf } from './stamp.js'

describe('stampOf()', () => {
  it.each([
    [new Date(2026, 0, 2, 3, 4, 5), '2026/01/02@03:04:05'],
    [new Date(2026, 11, 28, 23, 59, 0), '2026/12/28@23:59:00'],
  ])('writes %s in local time as %s', (date, stamp) => {
    expect(stampOf(date.toISOString())).toBe(stamp)
  })
})
