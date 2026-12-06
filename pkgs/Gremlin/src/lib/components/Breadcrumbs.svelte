<script lang="ts">
  import { resolve } from '$app/paths'
  import RenameDialog from './RenameDialog.svelte'
  import { listing, type Listing } from '#lib/remotes/listing.remote.js'
  import { published as readPublished } from '#lib/remotes/published.remote.js'
  import type { Reference } from '#lib/links.js'
  import { dropGenerator, navigateOnClick, toHTTP } from '#lib'
  import { iconFor, type KnownTypes } from '#lib/icons.js'
  import { shortened } from '#lib/names.js'
  import {
    CONTENTS, SPOTS, queryOf, screenOf, type View,
  } from '#lib/views.js'
  import root from '#assets/root.svg'

  let {
    path = $bindable([]),
    view = $bindable(SPOTS),
    address = null,
    published = null,
    onerror = () => {},
  }: {
    path: string[]
    view?: View
    address: string | null
    /** The crumbs of this author’s published tree, read-only. */
    published?: Reference | null
    onerror?: (msg: string) => void
  } = $props()
  let selected = $state<number | null>(null)
  /** The crumbs, the root’s & those after it, up to the one renamed. */
  let renaming = $state<Array<string> | null>(null)
  /** A thumbnail of the best Content, if it shows, or its type’s icon. */
  const iconOf = ({ type, cid }: Listing['contents'][number]) => {
    const { icon, glyph, displayable } = iconFor(type as KnownTypes)
    return displayable ? [toHTTP({ cid }), glyph] : [icon, glyph]
  }

  /** What the last crumb holds, if it’s there to hold anything. */
  const hereAt = async (path: Array<string>) => {
    if(!published) return listing({ path })
    const result = await readPublished({ ...published, path })
    return 'missing' in result || 'entries' in result || 'refused' in result ? null : result
  }
  const inert = () => {}

  const theContents = (count: number, name: string) => (
    `${count === 1 ? 'the Content' : `the ${count} Contents`} of “${name}”`
  )
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Crumbs’ hrefs are resolved, with the published reference’s query after them. -->

<ol>
  {#each { length: path.length + 1 }, idx}
    {@const toHere = path.slice(0, idx)}
    {@const whole = `${toHere.join('/')}${idx > 0 ? '/' : ''}`}
    {@const { source, target } = published ? { source: inert, target: inert } : dropGenerator({ path: () => toHere, onerror })}
    {@const decoded = decodeURI(toHere.at(-1) ?? '¡ℍ𝕖𝕣𝕖!' as 'Here')}
    {@const last = idx === path.length}
    {@const here = last ? await hereAt(path) : null}
    {@const inContents = here != null && screenOf(here, view).screen !== 'A'}
    <li
      class:expanded={selected === idx}
      class:contents={inContents}
      aria-current={last ? 'page' : undefined}
      use:target
      use:source
    >
      <button onclick={() => {
        selected = selected === idx ? null : idx
      }}>⇨</button>
      <a
        href={`${resolve(whole)}${queryOf(SPOTS, published ?? undefined)}`}
        title={idx === 0 ? (published?.author ?? address ?? '𝙍𝙤𝙤𝙩') : decoded}
        onclick={navigateOnClick(
          {
            target: toHere,
            set: (next) => {
              path = next
              view = SPOTS
            },
          }
        )}
      >
        {#if idx === 0}
          <img
            src={root}
            alt="🪾"
          />
        {:else}
          <span
            draggable={published ? undefined : 'true'}
            use:source
          >{shortened(decoded)}{inContents ? '' : '/'}</span>
        {/if}
      </a>
      {#if here && here.contents.length > 0}
        {@render facet(here, decoded, inContents)}
      {/if}
      {#if idx > 0 && address && !published}
        <button
          class="rename"
          title="Rename “{decoded}”"
          onclick={() => renaming = toHere}
        >✎</button>
      {/if}
    </li>
  {/each}
</ol>
{#if renaming}
  <RenameDialog
    path={renaming.slice(0, -1)}
    name={renaming.at(-1)!}
    {onerror}
    onclose={() => renaming = null}
  />
{/if}

{#snippet facet(
  { contents, children }: Pick<Listing, 'contents' | 'children'>, name: string, inContents: boolean
)}
  {@const [icon, glyph] = iconOf(contents[0])}
  {@const count = contents.length}
  {@const these = theContents(count, name)}
  {#if children.length === 0}
    <span class="facet" title="Showing {these}">
      <img src={icon} alt={glyph}/>{#if count > 1}{count}{/if}
    </span>
  {:else}
    <button
      class="facet"
      aria-pressed={inContents}
      title={inContents ? `Showing ${these}; contain` : `Show ${these}`}
      onclick={() => view = inContents ? SPOTS : CONTENTS}
    >
      <img src={icon} alt={glyph}/>{#if count > 1}{count}{/if}
    </button>
  {/if}
{/snippet}

<style>
  ol {
    gap: 0.75em;

    &, & li {
      margin: 0;
      padding: 0.1em;
    }

    &, li {
      display: flex;
      list-style: none;
      align-items: center;
    }

    img {
      display: inline-block;
      width: auto;
      height: 1.5em;
    }

    button.rename {
      opacity: 0;
      margin-inline: 0.5ch 0;

      li:hover &, &:focus-visible {
        opacity: 1;
      }
    }

    li.contents {
      outline: 2px solid currentColor;
      outline-offset: 0.1em;
      border-radius: 0.25em;
    }

    .facet {
      display: inline-flex;
      align-items: center;
      gap: 0.25ch;
      margin-inline: 0.5ch 0;
      padding: 0 0.3em;
      border: 1px dashed currentColor;
      border-radius: 0.25em;
      background: transparent;
      color: inherit;
      font-size: 0.8em;

      &[aria-pressed="true"], .contents > & {
        border-style: solid;
        background: color-mix(in oklab, currentColor 20%, transparent);
      }

      img {
        height: 1.25em;
      }
    }

    button:not(.rename, .facet) {
      margin-inline-end: 0.5ch;
      transition: rotate 0.2s ease-in-out;

      .expanded & {
        rotate: 90deg;
      }
    }
  }

  :global(.dragover.cp > a::after) {
    content: ' +';
  }

  :global(.dragover.mv > a::after) {
    content: ' ⬇️';
  }
</style>