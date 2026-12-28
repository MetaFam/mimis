import Folder from '#assets/folder.svg?url'
import PDF from '#assets/pdf.svg?url'
import JavaScript from '#assets/javascript.svg?url'
import HTML from '#assets/html.svg?url'
import JSON from '#assets/json.svg?url'
import CSS from '#assets/css.svg?url'
import Markdown from '#assets/markdown.svg?url'
import Unknown from '#assets/unknown.svg?url'

export type KnownTypes = keyof typeof icons

export const icons = {
  'image/(png|jpeg|gif|webp|svg)': (
    { icon: null, glyph: '🖼️', displayable: true }
  ),
  'video/(mp4|webm|ogg)': (
    { icon: null, glyph: '🎞️', displayable: true }
  ),
  'application/pdf': { icon: PDF, glyph: '🗐' },
  '(application|text)/(java|type)script': (
    { icon: JavaScript, glyph: '䷢', displayable: true }
  ),
  // Will attempt to render.
  'text/html': { icon: HTML, glyph: '🌏', displayable: false },
  '(text|application)/json': (
    { icon: JSON, glyph: '✣', displayable: true }
  ),
  'text/css': { icon: CSS, glyph: '🖌️', displayable: true },
  '(text|application)/(x-)?markdown': (
    { icon: Markdown, glyph: '📝', displayable: true }
  )
} as const

export function iconFor(type?: KnownTypes): {
  icon: string | null, glyph: string, displayable?: boolean
} {
  if(!type) return { icon: Folder, glyph: '📁' }
  let icon = icons[type]
  if(!icon) {
    for(const [desc, val] of Object.entries(icons)) {
      if(new RegExp(desc).test(type)) {
        icon = val
        break
      }
    }
  }
  return icon ?? { icon: Unknown, glyph: '❔' }
}

export default icons