import { describe, expect, it } from 'vitest'
import { metricize } from '#lib/size.js'

describe('metricize', () => {
  it.each([
    [0, '0B'],
    [512, '512B'],
    [1024, '1KiB'],
    [1536, '1.5KiB'],
    [1234567, '1.177MiB'],
    [3 * 1024 ** 5, '3PiB'],
  ])('gives %i bytes as %s', (bytes, shown) => {
    expect(metricize(bytes)).toBe(shown)
  })

  it('rounds to the precision asked for', () => {
    expect(metricize(1234567, { precision: 1 })).toBe('1.2MiB')
  })
})
