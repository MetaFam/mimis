import { isHttpError } from '@sveltejs/kit'
import settings from '#lib/settings.svelte.js'

export type Outcome = 'waiting' | 'uploading' | 'added' | 'failed'

/** One file of a drop, & how its upload went. */
export class UploadItem {
  outcome = $state<Outcome>('waiting')
  reason = $state<string>()

  constructor(readonly path: string) {}

  /** Runs `work` as this item’s upload, recording rather than throwing its failure. */
  async run(work: () => Promise<unknown>) {
    this.outcome = 'uploading'
    try {
      await work()
      this.outcome = 'added'
    } catch(err) {
      this.reason = failureOf(err)
      this.outcome = 'failed'
    }
  }
}

/** Files & folders released from the file system onto one target. */
export class Drop {
  items = $state<Array<UploadItem>>([])
  reading = $state(true)
  state = $state<'uploading' | 'finished' | 'stopped'>('uploading')

  constructor(readonly destination: Array<string>) {}

  found(path: string) {
    const item = new UploadItem(path)
    this.items.push(item)
    return item
  }

  settle() {
    this.state = uploads.stopping ? 'stopped' : 'finished'
    if(!active()) uploads.open = true
  }
}

const uploads = $state<{
  drops: Array<Drop>
  stopping: boolean
  open: boolean
}>({ drops: [], stopping: false, open: false })
export default uploads

export function active() {
  return uploads.drops.some(({ state }) => state === 'uploading')
}

/** Starts reporting a drop onto `destination`, in a new session if none is active. */
export function begin(destination: Array<string>) {
  if(!active()) Object.assign(uploads, { drops: [], stopping: false })
  const drop = new Drop(destination)
  uploads.drops.push(drop)
  uploads.open = true
  return drop
}

/** Lets no further file of the session start. */
export function stop() {
  uploads.stopping = true
}

/** Hides the window, & forgets the session if nothing is still uploading. */
export function dismiss() {
  uploads.open = false
  if(!active()) Object.assign(uploads, { drops: [], stopping: false })
}

export function failureOf(err: unknown) {
  if(isHttpError(err)) return err.body.message
  if(err instanceof TypeError && err.message === 'Failed to fetch') {
    return `Unable to connect to IPFS daemon @ ${settings.ipfsAPI}.`
  }
  if(err instanceof Error) return err.message
  return String(err)
}
