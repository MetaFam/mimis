import { describe, expect, it } from 'vitest'
import { landsOn, placeFile, type Placement } from '#lib/drops.js'

describe('landsOn (FR-007)', () => {
  it.each<[string, string | null, boolean]>([
    ['png.png', 'prints', true],
    ['prints.jpg', 'prints', true],
    ['cover.jpg', 'prints', false],
    ['Prints.jpg', 'prints', false],
    ['my.photo.jpg', 'my.photo', true],
    ['my.photo.jpg', 'my', false],
    ['README', 'README', true],
    ['帽子 🎩.png', '帽子 🎩', true],
    ['x.png', null, false],
    ['png.png', null, true],
  ])('places %j dropped on %j onto its Spot: %s', (file, named, onto) => {
    expect(landsOn(file, named)).toBe(onto)
  })
})

describe('placeFile (FR-007)', () => {
  it.each<[Placement, string, string | null, boolean]>([
    ['nest', 'png.png', 'prints', false],
    ['nest', 'cover.jpg', 'prints', false],
    ['alternative', 'png.png', 'prints', true],
    ['alternative', 'cover.jpg', 'prints', true],
    ['entry', 'prints.jpg', 'prints', true],
    ['entry', 'png.png', 'prints', true],
    ['entry', 'cover.jpg', 'prints', false],
  ])('gives a %s drop of %j on %j onto & alternative of %s', (placement, file, named, both) => {
    expect(placeFile(placement, file, named)).toEqual({ onto: both, alternative: both })
  })
})
