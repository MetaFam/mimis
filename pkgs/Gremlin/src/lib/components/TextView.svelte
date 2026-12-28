<!--
  @component
  A text file’s contents, read from the IPFS gateway, with Markdown laid out unless its source is asked for.
-->
<script lang="ts">
  import { getAbortSignal } from 'svelte'
  import MarkdownView from './MarkdownView.svelte'
  import { messageOf } from '#lib/errors.js'
  import type { Reference } from '#lib/links.js'
  import { readText, TEXT_LIMIT } from '#lib/readText.js'
  import settings from '#lib/settings.svelte.js'
  import { metricize } from '#lib/size.js'

  let { src, markdown = false, path, published = null }: {
    src: string
    markdown?: boolean
    path: Array<string>
    published?: Reference | null
  } = $props()

  let source = $state(false)

  const reading = $derived(readText(src, {
    signal: AbortSignal.any([getAbortSignal(), AbortSignal.timeout(Number(settings.ipfsTimeout))]),
  }))
</script>

{#snippet plain(text: string)}
  <pre>{text}</pre>
{/snippet}

<div class="document">
  {#await reading}
    <p role="status">Loading…</p>
  {:then { text, truncated }}
    {#if markdown}
      <button aria-pressed={source} onclick={() => source = !source}>Source</button>
    {/if}
    {#if truncated}
      <p role="status">Only the first {metricize(TEXT_LIMIT)} is shown.</p>
    {/if}
    {#if markdown && !source}
      <svelte:boundary>
        <MarkdownView {text} {path} {published}/>
        {#snippet failed()}
          <p role="status">This couldn’t be laid out, so here’s its source.</p>
          {@render plain(text)}
        {/snippet}
      </svelte:boundary>
    {:else}
      {@render plain(text)}
    {/if}
  {:catch err}
    <p role="alert">Couldn’t read this file: {messageOf(err)}</p>
  {/await}
</div>

<style>
  .document {
    width: min(90%, 50em);
    max-height: 80dvh;
    /* Clear of the buttons choosing the folder’s layout. */
    margin-block-start: 2em;
    overflow: auto;
    padding: 1em 1.5em;
    text-align: start;
    color: light-dark(#111, #EEE);
    background-color: light-dark(#FFFE, #111E);
    border: 1px solid #9996;
  }

  pre {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    tab-size: 2;
  }

  button {
    float: inline-end;
    font: inherit;
    font-size: 0.75em;
    color: inherit;
    background: none;
    border: 1px solid #9996;
    border-radius: 0.25em;
    cursor: pointer;

    &[aria-pressed="true"] {
      background-color: #9996;
    }
  }
</style>
