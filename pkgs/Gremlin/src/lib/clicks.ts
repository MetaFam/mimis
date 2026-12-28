/**
 * Turns a click into a local `path` update instead of a full navigation,
 * while leaving modified clicks (new tab, etc.) to the browser.
 */
export function navigateOnClick(
  { target, set, menu }: {
    target: Array<string>
    set: (path: Array<string>) => void
    /** Opened by a Ctrl+click in place of the browser’s new tab. */
    menu?: (evt: MouseEvent) => void
  }
) {
  return (evt: MouseEvent) => {
    if(evt.defaultPrevented) return
    if(evt.button !== 0) return
    if(evt.metaKey || evt.shiftKey || evt.altKey) return
    if(evt.ctrlKey) {
      if(!menu) return
      evt.preventDefault()
      evt.stopPropagation()
      menu(evt)
      return
    }
    evt.preventDefault()
    set(target)
  }
}

/**
 * Handlers opening an item’s menu on a Ctrl+contextmenu, which is how
 * macOS sends a Ctrl+click, or on a long press, since iOS Safari never
 * fires `contextmenu`.
 */
export function menuOn(open: (evt: MouseEvent) => void) {
  let timer: ReturnType<typeof setTimeout> | null = null
  const end = () => {
    if(timer != null) clearTimeout(timer)
    timer = null
  }
  return {
    oncontextmenu: (evt: MouseEvent) => {
      if(evt.ctrlKey) open(evt)
    },
    onpointerdown: (evt: PointerEvent) => {
      if(evt.pointerType === 'mouse') return
      timer = setTimeout(() => open(evt), 600)
    },
    onpointerup: end,
    onpointercancel: end,
  }
}

export function within(elem: HTMLElement, evt: MouseEvent) {
  const rect = elem.getBoundingClientRect()
  return (
    evt.clientX >= rect.left
    && evt.clientX <= rect.right
    && evt.clientY >= rect.top
    && evt.clientY <= rect.bottom
  )
}
