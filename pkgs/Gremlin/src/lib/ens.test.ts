import { describe, expect, it } from 'vitest'
import { partsOfName } from '#lib/ens.js'

describe('partsOfName', () => {
  it.each([
    ['vitalik.eth', { label: 'vitalik', rest: '.eth' }],
    ['pay.vitalik.eth', { label: 'pay', rest: '.vitalik.eth' }],
    ['eth', { label: 'eth', rest: '' }],
    ['.eth', { label: '.eth', rest: '' }],
  ])('splits %j into the label it may cut short & the rest', (name, parts) => {
    expect(partsOfName(name)).toEqual(parts)
  })
})
