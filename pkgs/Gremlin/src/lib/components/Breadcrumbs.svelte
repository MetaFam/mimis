<script lang="ts">
  import { resolve } from '$app/paths'
  import { getAddress } from 'viem'
  import { listing, type Listing } from '#lib/remotes/listing.remote.js'
  import { published as readPublished } from '#lib/remotes/published.remote.js'
  import { hrefOf, type Reference } from '#lib/links.js'
  import { navigateOnClick } from '#lib/clicks.js'
  import { dropGenerator } from '#lib/drops.js'
  import { toHTTP } from '#lib/gateway.js'
  import { iconFor, type KnownTypes } from '#lib/icons.js'
  import { USERS, shortened } from '#lib/names.js'
  import {
    CONTENTS, SPOTS, queryOf, screenOf, type View,
  } from '#lib/views.js'
  import root from '#assets/root.svg'
  import { placeheld } from '#lib/placeheld.js'
  import { textOf } from '#lib/typedPath.js'
  import PathInput from './PathInput.svelte'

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
  /** What the path’s input starts with, while it’s in place of the crumbs: until the pane next moves, at most. */
  let editing = $derived.by<string | null>(() => {
    void path
    return null
  })
  /** A thumbnail of the best Content, if it shows, or its type’s icon. */
  const iconOf = ({ type, cid }: Listing['contents'][number]) => {
    const { icon, glyph, displayable } = iconFor(type as KnownTypes)
    return displayable ? [toHTTP({ cid }), glyph] : [icon, glyph]
  }

  /** What `path` holds in a published tree, if it’s there to hold anything. */
  const publishedAt = async (reference: Reference, path: Array<string>) => {
    const result = await readPublished({ ...reference, path })
    return 'missing' in result || 'entries' in result || 'refused' in result ? null : result
  }
  /**
   * What the last crumb holds, if it’s there to hold anything. A listing
   * is handed back as the query it is, not from an `async` function, so
   * awaiting it is followed as it refreshes.
   */
  const hereAt = (path: Array<string>) => (
    published ? publishedAt(published, path) : listing({ path })
  )
  const inert = () => {}

  /** Whose tree is shown, when it’s an author’s by the address’s query, not the user’s own. */
  const foreign = $derived(published?.author ?? null)
  const whose = $derived(
    foreign && `${foreign}${published?.device ? ` on ${published.device}` : ''}`
  )

  /**
   * The picture at the root of the user’s own tree, if its best Content
   * is one. Read as it stands, not awaited, so the crumbs never wait on it.
   */
  const ownPicture = $derived.by(() => {
    if(!address) return null
    const [best] = listing({ path: [] }).current?.contents ?? []
    return best && /^image\//.test(best.type) ? toHTTP({ cid: best.cid }) : null
  })
  /** Where the picture at the root of what `foreign` published is served, as a users list asks for it. */
  const foreignPicture = $derived(foreign && resolve('/api/picture/[...path]', {
    path: `${USERS}/${encodeURIComponent(`?${new URLSearchParams({
      author: foreign, ...(published?.device ? { device: published.device } : {}),
    })}`)}`,
  }))
  const theContents = (count: number, name: string) => (
    `${count === 1 ? 'the Content' : `the ${count} Contents`} of “${name}”`
  )
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Crumbs’ hrefs are resolved, with the published reference’s query after them. -->

{#if editing != null}
  <PathInput
    text={editing}
    {published}
    go={(next) => {
      path = next
      view = SPOTS
    }}
    close={() => editing = null}
  />
{:else}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
  <ol
    onclick={(evt) => {
      if(evt.target !== evt.currentTarget) return
      editing = textOf(path, !evt.currentTarget.querySelector('li.contents'))
    }}
  >
    {#if foreign}
      <!--
        The user’s own root, the way back out of another’s tree: a plain
        link, as it leaves the published reference behind.
      -->
      <li class="own">
        <a href={resolve('')} title={address ? `Your root: ${address}` : 'Your root'}>
          <img
            {@attach placeheld(ownPicture ?? root, { remote: ownPicture != null, fallback: root })}
            class:picture={ownPicture}
            alt="🪾"
          />
        </a>
      </li>
    {/if}
    {#each { length: path.length + 1 }, idx}
      {@const toHere = path.slice(0, idx)}
      {@const { source, target } = published ? { source: inert, target: inert } : dropGenerator({ path: () => toHere, onerror })}
      {@const name = toHere.at(-1) ?? '¡ℍ𝕖𝕣𝕖!' as 'Here'}
      {@const last = idx === path.length}
      <!-- Each crumb’s own: shared, one that’s going would read what the next page holds. -->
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
          href={`${resolve(hrefOf(toHere))}${queryOf(SPOTS, published ?? undefined)}`}
          title={idx === 0 ? (whose ?? address ?? '𝙍𝙤𝙤𝙩') : name}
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
            {@const picture = foreign ? foreignPicture : ownPicture}
            <img
              {@attach placeheld(picture ?? root, { remote: picture != null, fallback: root })}
              class:picture
              alt="🪾"
            />
            {#if foreign}
              <!-- Whose root it is, so it’s told from the user’s own. -->
              <span class="author">{shortened(getAddress(foreign.toLowerCase()))}</span>
            {/if}
          {:else}
            <span
              draggable={published ? undefined : 'true'}
              use:source
            >{shortened(name)}{inContents ? '' : '/'}</span>
          {/if}
        </a>
        {#if here && here.contents.length > 0}
          {@render facet(here, name, inContents)}
        {/if}
      </li>
    {/each}
  </ol>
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
    cursor: text;

    & li {
      cursor: auto;
    }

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

    img.picture:not([data-image="fallback"]) {
      width: 1.5em;
      object-fit: cover;
      border-radius: 50%;
    }

    li.own {
      border-inline-end: 1px dashed currentColor;
      padding-inline-end: 0.75em;
    }

    a:has(.author) {
      display: inline-flex;
      align-items: center;
      gap: 0.25ch;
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

    button:not(.facet) {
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