import { describe, expect, it } from 'vitest'
import { viewerFor } from './viewers.js'

describe('viewerFor()', () => {
  it.each([
    ['image/svg+xml', 'image'],
    ['video/mp4', 'video'],
    ['audio/mpeg', 'audio'],
    ['application/pdf', 'pdf'],
    ['text/markdown', 'markdown'],
    ['text/markdown; charset=utf-8', 'markdown'],
    ['application/octet-stream;extension=markdown', 'markdown'],
    ['text/plain', 'text'],
    ['application/json', 'text'],
    ['application/ld+json', 'text'],
    ['application/javascript', 'text'],
    ['application/octet-stream;extension=py', 'text'],
  ])('shows “%s” as %s', (type, viewer) => {
    expect(viewerFor(type)).toBe(viewer)
  })

  it('shows HTML as its source, never as a page', () => {
    expect(viewerFor('text/html')).toBe('text')
  })

  it.each([
    'application/zip', 'application/octet-stream', 'application/octet-stream;extension=exe',
  ])('has nothing for “%s”', (type) => {
    expect(viewerFor(type)).toBeNull()
  })
})
