<script lang="ts">
  import { untrack } from 'svelte'
  import Breadcrumbs from './Breadcrumbs.svelte'
  import FileBrowser from './FileBrowser.svelte'
  import { listing } from '#lib/remotes/listing.remote.js'
  import relocations, { follow } from '#lib/relocations.svelte.js'
  import { SPOTS, type View } from '#lib/views.js'
  import type { Reference } from '#lib/links.js'

  let {
    path = $bindable([]),
    query = $bindable(''),
    view = $bindable(SPOTS),
    me = null,
    published = null,
    hidden = false,
    onerror = () => {},
  }: {
    path?: Array<string>
    query?: string
    view?: View
    me?: string | null
    /** Show this author’s published tree, read-only. */
    published?: Reference | null
    hidden?: boolean
    onerror?: (msg: string) => void
  } = $props()

  /** The tree given, or the published one the path leads into through a users list. */
  const reference = $derived<Reference | null>(
    published ?? (path.length > 0 && (await listing({ path })).walks ? {} : null)
  )

  // Only what’s renamed or moved after this pane opens moves it.
  let seen = relocations.latest
  $effect(() => {
    const { latest } = relocations
    if(!latest || latest === seen) return
    seen = latest
    path = follow(untrack(() => path), latest)
  })
</script>

<section id="browse" {hidden}>
  <!-- Remade for another kind of tree, since a published one takes no drops. -->
  {#key reference == null}
    <nav id="crumbs">
      <Breadcrumbs bind:path bind:view address={me} published={reference} {onerror}/>
    </nav>
    <section id="files">
      <FileBrowser bind:path bind:query bind:view {me} published={reference} {onerror}/>
    </section>
  {/key}
</section>

<style>
  #browse, #files {
    display: flex;
    flex-grow: 1;
  }

  #browse {
    flex-direction: column;

    &[hidden] {
      display: none;
    }
  }

  #crumbs {
    border: 2px dashed #999;
  }
</style>