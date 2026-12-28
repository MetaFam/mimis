<script lang="ts">
  import type { Action } from 'svelte/action'
  import type { Content } from '#lib/remotes/listing.remote.js'
  import { menuOn, navigateOnClick } from '#lib/clicks.js'
  import { toHTTP } from '#lib/gateway.js'
  import { iconFor, type KnownTypes } from '#lib/icons.js'
  import { metricize } from '#lib/size.js'
  import { placeheld } from '#lib/placeheld.js'

  let {
    content,
    version,
    name,
    href,
    open,
    menu,
    drag = () => {},
  }: {
    content: Content
    /** The cid of the version to show, rather than the current one. */
    version?: string
    name: string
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
  const { icon, glyph, displayable = false } = $derived(
    iconFor(content.type as KnownTypes)
  )

</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Its hrefs arrive resolved, with the view’s query after them, or are IPFS gateway URLs. -->

{#snippet details()}
  <span class="type">{content.type}</span>
  <span class="size">{metricize(content.size, { precision: 1 })}</span>
{/snippet}

<figure id="media" {...(menu ? menuOn(menu) : {})}>
  {#if content.type.startsWith('image/')}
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
  {:else if content.type.startsWith('video/')}
    <!-- svelte-ignore a11y_media_has_caption -->
    <video {src} controls></video>
    <!-- The video’s own clicks drive its controls, so its caption is the link. -->
    <figcaption><a {href} {onclick}>{name}</a> {@render details()}</figcaption>
  {:else if displayable}
    <object data={src} title={name} type={content.type} width="100%" height="80dvh">
      <p>Cannot display this content. <a {href} {onclick}>Open it in a new tab.</a></p>
    </object>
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
    border: 3px double var(--border-color, light-dark(#3333, #CCC3));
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
