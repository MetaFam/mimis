/** `path` as its breadcrumbs read, ending in a “/” as a folder does, unless `folder` is false. */
export const textOf = (path: Array<string>, folder = true) => (
  `/${path.join('/')}${folder && path.length > 0 ? '/' : ''}`
)

export const pathOf = (text: string) => text.split('/').filter(Boolean)

export interface TypedName {
  /** The path before the name. */
  folder: Array<string>
  /** The part of the name before the cursor. */
  typed: string
  /** Where the whole name starts & ends in the text. */
  start: number
  end: number
}

/** The name the cursor at `caret` is in. */
export function nameAt(text: string, caret: number): TypedName {
  const start = text.slice(0, caret).lastIndexOf('/') + 1
  const next = text.indexOf('/', caret)
  return {
    folder: pathOf(text.slice(0, start)),
    typed: text.slice(start, caret),
    start,
    end: next < 0 ? text.length : next,
  }
}

// Letters with marks may be composed or not, by where a name came from.
const folded = (text: string) => text.normalize('NFC').toLowerCase()

export const startsWith = (name: string, typed: string) => folded(name).startsWith(folded(typed))

/** `text` with the name from `start` to `end` replaced by `name`, & where the cursor then goes. */
export function completed(
  text: string,
  { start, end }: Pick<TypedName, 'start' | 'end'>,
  { name, folder }: { name: string, folder: boolean },
) {
  const before = `${text.slice(0, start)}${name}${folder ? '/' : ''}`
  const after = text.slice(end)
  return {
    text: `${before}${folder && after.startsWith('/') ? after.slice(1) : after}`,
    caret: before.length,
  }
}
