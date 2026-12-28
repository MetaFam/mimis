<script lang="ts">
  import ChoicesTable from './ChoicesTable.svelte'
  import ConglomerationView from './ConglomerationView.svelte'
  import ContentView from './ContentView.svelte'
  import Elsewhere from './Elsewhere.svelte'
  import EntriesView from './EntriesView.svelte'
  import EntryMenu from './EntryMenu.svelte'
  import SearchResults from './SearchResults.svelte'
  import VersionsTable from './VersionsTable.svelte'
  import { dropGenerator } from '#lib/drops.js'
  import { addressOf } from '#lib/address.js'
  import type { Reference } from '#lib/links.js'
  import { listing, type Content, type Listing } from '#lib/remotes/listing.remote.js'
  import {
    published as readPublished, publishedVersions,
    type Conglomeration, type Entries, type Missing, type PublishedListing, type Refused,
  } from '#lib/remotes/published.remote.js'
  import { versions } from '#lib/remotes/versions.remote.js'
  import { partsOf } from '#lib/search.js'
  import settings, { type DetailsView } from '#lib/settings.svelte.js'
  import { entryTile, tilesOf, type MenuTarget, type Place, type Tile } from '#lib/tiles.js'
  import { CONTENTS, SPOTS, screenOf, type View } from '#lib/views.js'

  let {
    path = $bindable([]),
    query = $bindable(''),
    view = $bindable(SPOTS),
    me = null,
    published = null,
    onerror = () => {},
   }: {
    path: Array<string>
    query?: string
    view?: View
    /** The signed-in user’s address. */
    me?: string | null
    /** What’s shown is this author’s published tree, read-only. */
    published?: Reference | null
    onerror?: (msg: string) => void
  } = $props()

  // Files dropped anywhere on a page of Contents are alternatives. A
  // page of what a Spot CONTAINS takes them in as Spots named for them.
  const dropped = (
    dropGenerator({
      path: () => path,
      onerror: (msg) => onerror(msg),
      placement: async () => {
        const here = await listing({ path })
        // Nothing nests in a folder whose entries are computed.
        return screenOf(here, view).screen === 'A' && !here.script ? 'nest' : 'alternative'
      },
    })
  )
  /** A published tree takes no drops & gives no drags. */
  const dropSource = (node: HTMLElement) => (published ? undefined : dropped.source(node))
  const dropTarget = (node: HTMLElement) => (published ? undefined : dropped.target(node))

  /** The listing at this path, or what’s published there. */
  const listed = (): Promise<Listing | PublishedListing | Missing | Refused | Conglomeration | Entries> => (
    published ? readPublished({ ...published, path }) : listing({ path })
  )

  /** Where `next` is shown, at this path. */
  const hrefTo = (next: View) => addressOf(path, next, published)

  /** Whether the Content has a version `cid`, which the listing can’t say. */
  const hasVersion = async ({ uuid }: Content, cid: string) => (
    (
      published
        ? await publishedVersions({ ...published, device: published.device, path, content: uuid })
        : await versions({ path, content: uuid })
    ).some((version) => version.cid === cid)
  )

  function layout(next: DetailsView) {
    settings.detailsView = next
    settings.save('detailsView')
  }

  /** Going to another Spot starts on what it CONTAINS, or its Contents if a leaf. */
  function go(next: Array<string>, nextView = SPOTS) {
    path = next
    view = nextView
  }

  let menu = $state<ReturnType<typeof EntryMenu>>()
  const openMenu = (evt: MouseEvent, entry: MenuTarget) => menu?.open(evt, entry)

  const place: Place = $derived({ path, published, go, openMenu })
</script>

<nav
  class="details"
  use:dropTarget
  oncontextmenu={(evt) => {
    if(evt.ctrlKey && !published) openMenu(evt, { target: path })
  }}
>
  {#if partsOf(query).length > 0}
    <SearchResults bind:path={() => path, go} bind:query/>
  {:else}
    {@const result = await listed()}
    {#if 'missing' in result || 'refused' in result}
      {@render missing(result)}
    {:else if 'entries' in result}
      {@render viewButtons()}
      {@render entries(result.entries.map((entry) => entryTile(entry, place)))}
    {:else if 'conglomeration' in result && result.script}
      <!-- A script computes the same entries in every device’s tree, so they’re shown as a listing’s are. -->
      {@render viewButtons()}
      {@render entries(result.children.map(({ name, by }) => entryTile({ name, by }, place)))}
      <Elsewhere mounts={result.mounts} unresolved={result.unresolved}/>
    {:else if 'conglomeration' in result}
      <ConglomerationView {path} {published} {result}/>
    {:else}
      {@const { contents } = result}
      {@const shown = screenOf(result, view)}
      {@render viewButtons()}
      {#if shown.screen === 'E'}
        {@const { uuid } = shown.content}
        <VersionsTable
          {path}
          {published}
          content={shown.content}
          href={({ cid }) => hrefTo({ screen: 'content', content: uuid, version: cid })}
          open={({ cid }) => view = { screen: 'content', content: uuid, version: cid }}
          {onerror}
        />
      {:else if shown.screen === 'C'}
        {@render contentsTable(contents, shown.gone)}
      {:else if shown.screen === 'B' || shown.screen === 'D'}
        {@const version = shown.screen === 'D' ? shown.version : undefined}
        {@const back = version ? { screen: 'versions', content: shown.content.uuid } as const : CONTENTS}
        {@const older = version != null && version !== shown.content.cid}
        {#if older && !(await hasVersion(shown.content, version))}
          {@render contentsTable(contents, version)}
        {:else}
          <div class="content" data-screen={shown.screen}>
            {#if older}
              <p class="older">An older version</p>
            {/if}
            <ContentView
              content={shown.content}
              {version}
              name={path.at(-1) ?? ''}
              {path}
              {published}
              href={hrefTo(back)}
              open={() => view = back}
              menu={published ? undefined : (evt) => (
                openMenu(evt, { target: path, contents: true, content: shown.content })
              )}
              drag={dropSource}
            />
          </div>
        {/if}
      {:else}
        {@render entries(tilesOf(result, place))}
        {#if 'head' in result}
          <Elsewhere mounts={result.mounts} unresolved={result.unresolved}/>
        {/if}
      {/if}
    {/if}
  {/if}
  {#snippet missing(result: Missing | Refused)}
    <p role="status" class="missing">
      {#if 'refused' in result}
        {result.refused}
      {:else if result.missing === 'author'}
        Nothing has been published by this address.
      {:else if result.missing === 'updates'}
        Nothing has been published from this device.
      {:else if result.missing === 'path'}
        “{path.join('/')}” isn’t in this author’s published files.
        <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- addressOf() resolves it. -->
        <a href={addressOf(result.nearest, SPOTS, published)}>Go to “/{result.nearest.join('/')}”.</a>
      {:else if result.missing === 'spot'}
        That place isn’t in this author’s published files.
      {/if}
    </p>
  {/snippet}
  {#snippet viewButtons()}
    <div class="views" role="group" aria-label="View as">
      <button
        title="Icons"
        aria-pressed={settings.detailsView !== 'table'}
        onclick={() => layout('icons')}
      >▦</button>
      <button
        title="Table"
        aria-pressed={settings.detailsView === 'table'}
        onclick={() => layout('table')}
      >☰</button>
    </div>
  {/snippet}
  {#snippet entries(tiles: Array<Tile>)}
    <EntriesView {tiles} source={dropSource} {onerror}/>
  {/snippet}
  {#snippet contentsTable(contents: Array<Content>, gone?: string)}
    <div class="table" data-screen="C">
      {#if gone}
        <p role="status" class="gone">
          “{gone}” is no longer here, so these are all the Contents.
        </p>
      {/if}
      <ChoicesTable
        {path}
        {contents}
        {published}
        href={({ uuid }) => hrefTo({ screen: 'content', content: uuid })}
        open={({ uuid }) => view = { screen: 'content', content: uuid }}
        menu={published ? undefined : (evt, content) => openMenu(evt, { target: path, content })}
        {onerror}
      />
    </div>
  {/snippet}
  {#if !published}
    <EntryMenu bind:this={menu} {path} {me} {go} {onerror}/>
  {/if}
</nav>

<style>
  .details {
    position: relative;
    display: flex;
    flex-grow: 1;
    color: contrast-color(var(--display-color, #222));
    background-color: var(--display-color, #2223);
    border: 2px dashed #9994;

    /* The entries’ table is EntriesView’s. */
    & > :global(.table) {
      display: flex;
      flex-direction: column;
      width: 100%;
      padding-top: 2em;
    }
  }

  .missing {
    padding: 0.5em 1em;

    & a {
      color: inherit;

      &:hover {
        color: color-mix(in oklab, currentColor 75%, coral 25%);
      }
    }
  }

  .content {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    width: 100%;
  }

  .gone {
    margin: 0.5em;
    font-style: italic;
  }

  .older {
    font-size: 0.85em;
    padding: 0.1em 0.5em;
    border: 1px dashed currentColor;
    border-radius: 0.25em;
  }

  .views {
    position: absolute;
    top: 0.25em;
    right: 0.25em;
    display: flex;
    gap: 0.25em;
    z-index: 1;

    & button {
      font-size: 1em;
      padding: 0 0.4em;
      border: 1px solid #9996;
      border-radius: 0.25em;
      background: none;
      color: inherit;
      cursor: pointer;

      &[aria-pressed="true"] {
        background-color: #9996;
      }
    }
  }
</style>
