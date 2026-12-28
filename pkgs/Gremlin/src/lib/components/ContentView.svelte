<script lang="ts">
  import type { Action } from 'svelte/action'
  import TextView from './TextView.svelte'
  import type { Content } from '#lib/remotes/listing.remote.js'
  import { menuOn, navigateOnClick } from '#lib/clicks.js'
  import { toHTTP } from '#lib/gateway.js'
  import { iconFor, type KnownTypes } from '#lib/icons.js'
  import type { Reference } from '#lib/links.js'
  import { metricize } from '#lib/size.js'
  import { placeheld } from '#lib/placeheld.js'
  import { viewerFor } from '#lib/viewers.js'

  let {
    content,
    version,
    name,
    path,
    published = null,
    href,
    open,
    menu,
    drag = () => {},
  }: {
    content: Content
    /** The cid of the version to show, rather than the current one. */
    version?: string
    name: string
    /** Where it is, which a document’s links are relative to. */
    path: Array<string>
    /** Whose published tree it’s in, if one. */
    published?: Reference | null
    /** Where clicking the Content goes. */
    href: string
    open: () => void
    /** Opens the Content’s menu. */
    menu?: (evt: MouseEvent) => void
    /** Makes the image a drag source. */
    drag?: Action<HTMLElement>
  } = $props()

  const src = $derived(toHTTP({ cid: version ?? content.cid }))
  const onclick = $derived(
    navigateOnClick({ target: [], set: open, ...(menu ? { menu } : {}) })
  )
  const { icon, glyph } = $derived(iconFor(content.type as KnownTypes))
  const viewer = $derived(viewerFor(content.type))
  // Only its caption opens a text’s menu, so a long press on the text can select it.
  const textual = $derived(viewer === 'markdown' || viewer === 'text')
  const opening = $derived(menu ? menuOn(menu) : {})
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Its hrefs arrive resolved, with the view’s query after them, or are IPFS gateway URLs. -->

{#snippet details()}
  <span class="type">{content.type}</span>
  <span class="size">{metricize(content.size, { precision: 1 })}</span>
{/snippet}

<figure id="media" {...(textual ? {} : opening)}>
  {#snippet caption()}
    <!-- What’s above has its own clicks, so its caption is the link. -->
    <figcaption {...(textual ? opening : {})}>
      <a {href} {onclick}>{name}</a> {@render details()}
      <a href={src} rel="external" target="_blank">Open</a>
    </figcaption>
  {/snippet}

  {#if viewer === 'image'}
    <a {href} {onclick}>
      <img
        {@attach placeheld(src)}
        alt={name}
        draggable="true"
        use:drag
        data-kind="content"
        data-id={content.id}
        data-from={content.spot}
      />
    </a>
    <figcaption>{name} {@render details()}</figcaption>
  {:else if viewer === 'video'}
    <!-- svelte-ignore a11y_media_has_caption -->
    <video {src} controls></video>
    {@render caption()}
  {:else if viewer === 'audio'}
    <audio {src} controls></audio>
    {@render caption()}
  {:else if viewer === 'pdf'}
    <object data={src} title={name} type="application/pdf">
      <p>This browser can’t show PDFs here.</p>
    </object>
    {@render caption()}
  {:else if textual}
    <TextView {src} markdown={viewer === 'markdown'} {path} {published}/>
    {@render caption()}
  {:else}
    <a class="icon" {href} {onclick}><img src={icon} alt={glyph}/></a>
    <figcaption>
      {name} {@render details()}
      <a href={src} rel="external" target="_blank">Open</a>
    </figcaption>
  {/if}
</figure>

<style>
  figure {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    gap: 0.5em;
    margin: auto;
  }

  img, video, object {
    display: block;
    max-width: 90%;
    height: 80dvh;
  }

  object {
    width: 90%;
    border: 3px double var(--border-color, light-dark(#3333, #CCC3));
  }

  audio {
    width: min(90%, 40em);
  }

  .icon img {
    width: 8em;
  }

  figcaption {
    display: flex;
    gap: 0.75em;
    align-items: baseline;
  }

  .type, .size {
    font-size: 0.75em;
    opacity: 0.75;
  }
</style>
