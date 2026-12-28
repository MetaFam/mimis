<!--
  @component
  An image a document refers to by its place in the same tree, or a link there if there’s no image.
-->
<script lang="ts">
  import { addressOf } from '#lib/address.js'
  import { toHTTP } from '#lib/gateway.js'
  import type { Reference } from '#lib/links.js'
  import { listing } from '#lib/remotes/listing.remote.js'
  import { published as readPublished } from '#lib/remotes/published.remote.js'
  import { SPOTS } from '#lib/views.js'

  let { path, published = null, alt, title, linked = false }: {
    path: Array<string>
    published?: Reference | null
    alt: string
    title?: string
    /** Whether it’s already in a link, which can’t hold another. */
    linked?: boolean
  } = $props()

  async function find(at: Array<string>, reference: Reference | null) {
    const found = await (reference ? readPublished({ ...reference, path: at }) : listing({ path: at }))
    if(!('contents' in found)) return null
    return found.contents.find(({ type }) => type.startsWith('image/')) ?? null
  }
  const finding = $derived(find(path, published))
</script>

{#snippet instead()}
  {#if linked}
    {alt || path.at(-1)}
  {:else}
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- addressOf() resolves it. -->
    <a href={addressOf(path, SPOTS, published)} {title}>{alt || path.at(-1)}</a>
  {/if}
{/snippet}

{#await finding}
  {alt}
{:then image}
  {#if image}
    <img src={toHTTP({ cid: image.cid })} {alt} {title} loading="lazy"/>
  {:else}
    {@render instead()}
  {/if}
{:catch}
  {@render instead()}
{/await}

<style>
  img {
    max-width: 100%;
  }
</style>
