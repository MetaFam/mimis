import { describe, expect, it } from 'vitest'
import { error } from '@sveltejs/kit'
import { messageOf } from './errors.js'

const http = () => {
  try {
    error(409, 'Taken.')
  } catch(err) {
    return err
  }
}

describe('messageOf()', () => {
  it.each([
    ['an HttpError', http(), 'Taken.'],
    ['an Error', new Error('boom'), 'boom'],
    ['an App.Error, as a boundary catches', { status: 500, message: 'boom' }, 'boom'],
    ['a string', 'nope', 'nope'],
    ['nothing', undefined, 'undefined'],
    ['null', null, 'null'],
  ])('gives the message of %s', (_, err, message) => {
    expect(messageOf(err)).toBe(message)
  })
})
