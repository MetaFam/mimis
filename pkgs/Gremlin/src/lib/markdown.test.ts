import { describe, expect, it } from 'vitest'
import { destinationOf, parse } from './markdown.js'

const AUTHOR = `0x${'ab'.repeat(20)}`

describe('destinationOf()', () => {
  const from = ['Books', 'Guide', 'README']

  it.each([
    ['notes.md', ['Books', 'Guide', 'notes']],
    ['./notes.md#part', ['Books', 'Guide', 'notes']],
    ['../Other/a%20b.pdf', ['Books', 'Other', 'a b']],
    ['v1.2/', ['Books', 'Guide', 'v1.2']],
    ['/Movies/Alien.mp4', ['Movies', 'Alien']],
    ['../../../../up', ['up']],
    ['.gitignore', ['Books', 'Guide', '.gitignore']],
    ['50%.md', ['Books', 'Guide', '50%']],
  ])('leads “%s” to a place in the tree', (href, path) => {
    expect(destinationOf(href, from)).toEqual({ to: 'path', path })
  })

  it.each([
    ['https://a.example/b.md', { to: 'web', href: 'https://a.example/b.md' }],
    ['//a.example', { to: 'web', href: 'https://a.example' }],
    ['mailto:a@b.example', { to: 'web', href: 'mailto:a@b.example' }],
    ['ipfs://bafyX/a/b.png', { to: 'ipfs', cid: 'bafyX/a/b.png' }],
    ['#My-Part', { to: 'heading', id: 'doc-my-part' }],
    [`mïmis://${AUTHOR}/a/b`, { to: 'published', link: { author: AUTHOR, path: ['a', 'b'] } }],
  ])('leads “%s” out of the tree', (href, destination) => {
    expect(destinationOf(href, from)).toEqual(destination)
  })

  it.each([
    'javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'vbscript:x', 'file:///etc/passwd', '',
  ])('leads “%s” nowhere', (href) => {
    expect(destinationOf(href, from)).toBeNull()
  })

  it('takes a scheme a browser would mend for a name', () => {
    expect(destinationOf('java\tscript:alert(1)', ['a'])).toMatchObject({ to: 'path' })
  })
})

describe('parse()', () => {
  it('gives each heading its own id, as GitHub does', () => {
    const { ids } = parse('# The *First* Part!\n\n## The First Part\n\n> # Où & quoi')
    expect([...ids.values()]).toEqual(['doc-the-first-part', 'doc-the-first-part-1', 'doc-où--quoi'])
  })
})
