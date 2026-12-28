/** How a Content’s page shows it, or `null` if it can only be opened elsewhere. */
export type Viewer = 'image' | 'video' | 'audio' | 'pdf' | 'markdown' | 'text'

// Text that isn’t typed as `text/…`. HTML is, & is shown as its source,
// since an author’s page could otherwise run in the reader’s browser.
const TEXTUAL = (
  /^application\/(.+\+)?(json|xml|yaml|toml|sql|(x-)?(javascript|typescript|sh|yaml|toml|tex|subrip|httpd-php))$/
)
/** Extensions of text whose type wasn’t known when it was added. */
const EXTENSIONS = new Set((
  'bash bib c cfg conf cpp cs csv diff ex go graphql h hs ini java js jsx kt less lock log lua mjs org patch php '
  + 'pl py r rb rs rst scss sh sql srt svelte swift tex toml tsv tsx vtt vue xml yaml yml zig zsh'
).split(' '))
const MARKDOWN = new Set(['md', 'markdown', 'mdown', 'mkd'])

export function viewerFor(type: string): Viewer | null {
  const [base] = type.toLowerCase().split(';').map((part) => part.trim())
  const extension = type.toLowerCase().match(/;\s*extension=([^;]+)/)?.[1]
  if(base.startsWith('image/')) return 'image'
  if(base.startsWith('video/')) return 'video'
  if(base.startsWith('audio/')) return 'audio'
  if(base === 'application/pdf') return 'pdf'
  if(/^text\/(x-)?markdown$/.test(base) || (extension && MARKDOWN.has(extension))) return 'markdown'
  if(base.startsWith('text/') || TEXTUAL.test(base) || (extension && EXTENSIONS.has(extension))) return 'text'
  return null
}
