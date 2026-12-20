import { describe, expect, it, vi } from 'vitest'
import { error, isHttpError } from '@sveltejs/kit'
import { rethrow } from './errors.js'

const thrown = (name: string, err: unknown) => {
  try {
    rethrow(name, err)
  } catch(caught) {
    return caught
  }
  throw new Error('rethrow returned.')
}

describe('rethrow', () => {
  it('passes an HttpError on as it is', () => {
    const http = (() => {
      try {
        error(409, 'Taken.')
      } catch(err) {
        return err
      }
    })()
    expect(thrown('Stage', http)).toBe(http)
  })

  it('names the step & the message in a 500, logging the original', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err = new Error('boom')
    const out = thrown('Stage', err)
    expect(isHttpError(out) && out.status).toBe(500)
    expect(isHttpError(out) && out.body.message).toBe('Stage: "boom"')
    expect(log).toHaveBeenCalledWith({ Stage: err })
    log.mockRestore()
  })

  it('says why a fetch failed, from its causes', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:5001'), { code: 'ECONNREFUSED' })
    const err = new TypeError('fetch failed', { cause: new AggregateError([refused], 'all failed', { cause: refused }) })
    const out = thrown('Prepare Publish', err)
    expect(isHttpError(out) && out.body.message).toBe(
      'Prepare Publish: "fetch failed: all failed: connect ECONNREFUSED 127.0.0.1:5001"'
    )
    log.mockRestore()
  })

  it('stops at a cause that loops', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const err: Error = new Error('round')
    err.cause = err
    const out = thrown('Stage', err)
    expect(isHttpError(out) && out.body.message).toBe('Stage: "round"')
    log.mockRestore()
  })

  it('says something for a thrown non-Error', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const out = thrown('Stage', 'nope')
    expect(isHttpError(out) && out.body.message).toBe('Stage: "nope"')
    log.mockRestore()
  })
})
