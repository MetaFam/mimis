import type { Content, Listing } from '#lib/remotes/listing.remote.js'

/** What a pane was asked to show at its path. */
export type View = (
  | { screen: 'spots' }
  | { screen: 'contents' }
  | { screen: 'content', content: string, version?: string }
  | { screen: 'versions', content: string }
  | { screen: 'best' }
)

/** What a pane shows, once its listing is known. */
export type Screen = (
  | { screen: 'A' }
  | { screen: 'B', content: Content }
  | { screen: 'C', gone?: string }
  | { screen: 'D', content: Content, version?: string }
  | { screen: 'E', content: Content }
)

export const SPOTS: View = Object.freeze({ screen: 'spots' })
export const CONTENTS: View = Object.freeze({ screen: 'contents' })
export const BEST: View = Object.freeze({ screen: 'best' })

export function viewOf(params: Pick<URLSearchParams, 'get' | 'has'>): View {
  const versions = params.get('versions')
  if(versions) return { screen: 'versions', content: versions }
  const content = params.get('content')
  if(content) {
    const version = params.get('version')
    return { screen: 'content', content, ...(version ? { version } : {}) }
  }
  if(params.has('contents')) return { screen: 'contents' }
  if(params.has('best')) return { screen: 'best' }
  return SPOTS
}

const paramsOf = (view: View): Array<[string, string]> => {
  switch(view.screen) {
    case 'spots': return []
    case 'contents': return [['contents', '']]
    case 'best': return [['best', '']]
    case 'versions': return [['versions', view.content]]
    case 'content': return [
      ['content', view.content], ...(view.version ? [['version', view.version] as [string, string]] : []),
    ]
  }
}

/**
 * `view` as a query, after the published reference, if there is one.
 * A flag, such as `contents`, is written bare.
 */
export function queryOf(view: View, published?: { author?: string, device?: string }) {
  const params: Array<[string, string]> = [
    ...(published?.author ? [['author', published.author] as [string, string]] : []),
    ...(published?.device ? [['device', published.device] as [string, string]] : []),
    ...paramsOf(view),
  ]
  if(params.length === 0) return ''
  return `?${params.map(([key, value]) => (
    value === '' ? key : new URLSearchParams([[key, value]]).toString()
  )).join('&')}`
}

/**
 * A Spot that CONTAINS others, or holds nothing, shows them (A); one
 * holding only Contents shows its best (B), as does any asked for its
 * best. A Content the listing doesn’t hold falls back to the Contents (C).
 */
export function screenOf(
  { contents, children }: Pick<Listing, 'contents' | 'children'>,
  view: View,
): Screen {
  switch(view.screen) {
    case 'spots': return (
      (children.length === 0 && contents.length > 0)
      ? { screen: 'B', content: contents[0] }
      : { screen: 'A' }
    )
    case 'contents': return { screen: 'C' }
    case 'best': return (
      contents.length > 0 ? { screen: 'B', content: contents[0] } : { screen: 'A' }
    )
    case 'content':
    case 'versions': {
      const content = contents.find(({ uuid }) => uuid === view.content)
      if(!content) return { screen: 'C', gone: view.content }
      if(view.screen === 'versions') return { screen: 'E', content }
      return { screen: 'D', content, ...(view.version ? { version: view.version } : {}) }
    }
  }
}

/** Whether a Content of this type displays in the page as itself. */
export function listable(type?: string | null) {
  return Boolean(
    type?.startsWith('image/')
    || type?.startsWith('video/')
  )
}
