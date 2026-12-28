import Placeholder from '#assets/image.svg?url'
import Broken from '#assets/image.broken.svg?url'

const decoded = new Set<string>()
const starters = new WeakMap<Element, () => void>()
let observer: IntersectionObserver | undefined

const nearing = () => (
  observer ??= new IntersectionObserver(
    (entries) => {
      for(const { target, isIntersecting } of entries) {
        if(!isIntersecting) continue
        observer!.unobserve(target)
        starters.get(target)?.()
        starters.delete(target)
      }
    },
    // Chromium’s own lazy-loading distance on a fast connection.
    { rootMargin: '1250px' },
  )
)

export const placeheld = (
  src: string,
  { fallback, remote = true }: { fallback?: string, remote?: boolean } = {},
) => (img: HTMLImageElement) => {
  img.dataset.src = src
  if(!remote) {
    img.src = src
    delete img.dataset.image
    return
  }
  let live = true
  const show = (url: string, state: string) => {
    if(!live) return
    img.src = url
    img.dataset.image = state
  }
  const loaded = () => {
    decoded.add(src)
    show(src, 'loaded')
  }
  const broken = () => show(Broken, 'broken')
  const failed = () => {
    if(!live) return
    if(!fallback) return broken()
    // Fallbacks are bundled, so they’re shown as they are, & listened to once so none can loop.
    img.addEventListener('error', broken, { once: true })
    show(fallback, 'fallback')
  }
  if(decoded.has(src)) return loaded()
  show(Placeholder, 'loading')
  const start = () => {
    // Loaded apart from the shown image, which would draw it partly as it arrives.
    const probe = new Image()
    probe.src = src
    if(probe.complete && probe.naturalWidth > 0) return loaded()
    probe.decode().then(loaded, failed)
  }
  if(img.loading === 'lazy') {
    starters.set(img, start)
    nearing().observe(img)
  } else {
    start()
  }
  return () => {
    live = false
    observer?.unobserve(img)
    starters.delete(img)
    img.removeEventListener('error', broken)
  }
}
