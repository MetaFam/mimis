<!--
  @component
  A Markdown document. It’s made of elements chosen here, never of HTML from the document, as anyone may have written it.
-->
<script lang="ts">
  import type { MarkedToken, Token, Tokens } from 'marked'
  import LinkedImage from './LinkedImage.svelte'
  import { addressOf } from '#lib/address.js'
  import { toHTTP } from '#lib/gateway.js'
  import type { Reference } from '#lib/links.js'
  import { destinationOf, parse, textIn, unescaped } from '#lib/markdown.js'
  import { SPOTS } from '#lib/views.js'

  let { text, path, published = null }: {
    text: string
    /** Where the document is, which its links are relative to. */
    path: Array<string>
    published?: Reference | null
  } = $props()

  const { tokens, ids } = $derived(parse(text))

  function attributesOf(href: string) {
    const destination = destinationOf(unescaped(href), path)
    switch(destination?.to) {
      case undefined: return null
      case 'heading': return { href: `#${destination.id}` }
      case 'path': return { href: addressOf(destination.path, SPOTS, published) }
      case 'published': {
        const { path: at, ...reference } = destination.link
        return { href: addressOf(at, SPOTS, reference) }
      }
      case 'ipfs': return { href: toHTTP({ cid: destination.cid }), target: '_blank', rel: 'external noreferrer' }
      case 'web': return { href: destination.href, target: '_blank', rel: 'external noreferrer' }
    }
  }
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- addressOf() resolves the site’s own, & the rest are headings or elsewhere. -->

{#snippet picture({ href, text: alt, title }: Tokens.Image, linked: boolean)}
  {@const destination = destinationOf(unescaped(href), path)}
  {@const says = unescaped(alt)}
  {#if destination?.to === 'path'}
    <LinkedImage path={destination.path} {published} alt={says} title={title ?? undefined} {linked}/>
  {:else if destination?.to === 'ipfs'}
    <img src={toHTTP({ cid: destination.cid })} alt={says} title={title ?? undefined} loading="lazy"/>
  {:else if destination?.to === 'web' && !linked}
    <!-- Loading it would tell its host who’s reading. -->
    <a {...attributesOf(href)} title="An image from elsewhere">🖼️ {says || destination.href}</a>
  {:else}
    {says}
  {/if}
{/snippet}

{#snippet inline(parts: Array<Token>, linked = false)}
  {#each parts as Array<MarkedToken> as token, index (index)}
    {#if token.type === 'strong'}
      <strong>{@render inline(token.tokens, linked)}</strong>
    {:else if token.type === 'em'}
      <em>{@render inline(token.tokens, linked)}</em>
    {:else if token.type === 'del'}
      <del>{@render inline(token.tokens, linked)}</del>
    {:else if token.type === 'codespan'}
      <code>{token.text}</code>
    {:else if token.type === 'br'}
      <br/>
    {:else if token.type === 'checkbox'}
      <input type="checkbox" checked={token.checked} disabled/>
    {:else if token.type === 'image'}
      {@render picture(token, linked)}
    {:else if token.type === 'link'}
      {@const attributes = linked ? null : attributesOf(token.href)}
      {#if attributes}
        <a {...attributes} title={token.title}>{@render inline(token.tokens, true)}</a>
      {:else}
        {@render inline(token.tokens, linked)}
      {/if}
    {:else if token.type === 'html'}
      <!-- Tags are dropped, & what’s between them kept. -->
      {#if /^<br\b/i.test(token.text)}<br/>{/if}
    {:else if token.type === 'escape'}
      {token.text}
    {:else if token.type === 'text' && token.tokens}
      {@render inline(token.tokens, linked)}
    {:else if 'text' in token}
      {unescaped(token.text)}
    {/if}
  {/each}
{/snippet}

{#snippet cell({ tokens: parts, align, header }: Tokens.TableCell)}
  <svelte:element this={header ? 'th' : 'td'} style:text-align={align}>{@render inline(parts)}</svelte:element>
{/snippet}

{#snippet blocks(parts: Array<Token>)}
  {#each parts as Array<MarkedToken> as token, index (index)}
    {#if token.type === 'heading'}
      <svelte:element this={`h${token.depth}`} id={ids.get(token)}>{@render inline(token.tokens)}</svelte:element>
    {:else if token.type === 'paragraph'}
      <p>{@render inline(token.tokens)}</p>
    {:else if token.type === 'code'}
      <pre><code>{token.text}</code></pre>
    {:else if token.type === 'blockquote'}
      <blockquote>{@render blocks(token.tokens)}</blockquote>
    {:else if token.type === 'list'}
      <svelte:element this={token.ordered ? 'ol' : 'ul'} start={token.ordered ? Number(token.start) : undefined}>
        {#each token.items as item, at (at)}
          <li class:task={item.task}>{@render blocks(item.tokens)}</li>
        {/each}
      </svelte:element>
    {:else if token.type === 'table'}
      <div class="wide">
        <table>
          <thead>
            <tr>{#each token.header as head, at (at)}{@render cell(head)}{/each}</tr>
          </thead>
          <tbody>
            {#each token.rows as row, at (at)}
              <tr>{#each row as data, column (column)}{@render cell(data)}{/each}</tr>
            {/each}
          </tbody>
        </table>
      </div>
    {:else if token.type === 'hr'}
      <hr/>
    {:else if token.type === 'html'}
      {@const says = textIn(token.text)}
      {#if says}<p>{says}</p>{/if}
    {:else if token.type !== 'space' && token.type !== 'def'}
      {@render inline([token])}
    {/if}
  {/each}
{/snippet}

<article>{@render blocks(tokens)}</article>

<style>
  article {
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  article > :global(:first-child) {
    margin-block-start: 0;
  }

  a {
    color: inherit;

    &:hover {
      color: color-mix(in oklab, currentColor 75%, coral 25%);
    }
  }

  img {
    max-width: 100%;
  }

  pre, .wide {
    overflow-x: auto;
  }

  pre {
    padding: 0.75em 1em;
    overflow-wrap: normal;
  }

  pre, code {
    background-color: #9993;
    border-radius: 0.25em;
  }

  code {
    padding: 0.1em 0.3em;
  }

  pre code {
    padding: 0;
    background: none;
  }

  blockquote {
    margin-inline: 0;
    padding-inline-start: 1em;
    border-inline-start: 0.25em solid #9996;
  }

  table {
    border-collapse: collapse;
  }

  th, td {
    padding: 0.25em 0.5em;
    border: 1px solid #9996;
  }

  .task {
    list-style: none;
  }
</style>
