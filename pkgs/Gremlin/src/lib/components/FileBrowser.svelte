<script lang="ts">
  import { isHttpError } from '@sveltejs/kit'
  import { resolve } from '$app/paths'
  import ChoicesTable from './ChoicesTable.svelte'
  import ContentView from './ContentView.svelte'
  import VersionsTable from './VersionsTable.svelte'
  import NoticesDialog from './NoticesDialog.svelte'
  import RenameDialog from './RenameDialog.svelte'
  import SearchResults from './SearchResults.svelte'
  import { deleteSpot } from '#lib/remotes/deleteSpot.remote.js'
  import {
    listing, type Child, type Content,
  } from '#lib/remotes/listing.remote.js'
  import { versions } from '#lib/remotes/versions.remote.js'
  import { dropGenerator, menuOn, navigateOnClick, toHTTP } from '#lib'
  import settings, { type DetailsView } from '#lib/settings.svelte.js'
  import { sizeOf } from '#lib/size.js'
  import { partsOf } from '#lib/search.js'
  import { iconFor, type KnownTypes } from '#lib/icons.js'
  import {
    BEST, CONTENTS, SPOTS, queryOf, screenOf, type View,
  } from '#lib/views.js'

  let {
    path = $bindable([]),
    query = $bindable(''),
    view = $bindable(SPOTS),
    me = null,
    onerror = () => {},
    log = () => {},
   }: {
    path: Array<string>
    query?: string
    view?: View
    /** The signed-in user’s address. */
    me?: string | null
    onerror?: (msg: string) => void
    log?: (msg: unknown) => void
  } = $props()

  // Files dropped anywhere on a page of Contents are alternatives. A
  // page of what a Spot CONTAINS takes them in as Spots named for them.
  const { source: dropSource, target: dropTarget } = (
    dropGenerator({
      path: () => path,
      log,
      placement: async () => {
        const here = await listing({ path })
        return screenOf(here, view).screen === 'A' ? 'nest' : 'alternative'
      },
    })
  )

  /** Where `next` is shown, at this path. */
  const addressOf = (next: View) => (
    `${resolve(path.length > 0 ? `${path.join('/')}/` : '')}${queryOf(next)}`
  )

  /** Whether the Content has a version `cid`, which the listing can’t say. */
  const hasVersion = async ({ uuid }: Content, cid: string) => (
    (await versions({ path, content: uuid })).some((version) => version.cid === cid)
  )

  function layout(next: DetailsView) {
    settings.detailsView = next
    settings.save('detailsView')
  }

  type Id = Child['ids'][number]
  /** `moved`: the user’s mount behind it, if its link has moved. */
  type Tile = { name: string, id: Id, from: Id, moved?: string }
  /**
   * What an item’s menu acts on: the Spot at `target`, its tile, whether
   * to offer its Contents, & the Content whose versions it offers.
   */
  type MenuTarget = {
    target: Array<string>
    tile?: Tile
    contents?: boolean
    content?: Content
  }

  let contextMenu = $state<HTMLElement>()
  let context = $state<MenuTarget>({ target: [] })
  const contextPath = $derived(context.target)
  const contextTile = $derived(context.tile ?? null)
  let renaming = $state<string | null>(null)
  let resolving = $state<string | null>(null)

  function openMenu(evt: MouseEvent, entry: MenuTarget) {
    evt.preventDefault()
    evt.stopPropagation()
    context = entry
    if(!contextMenu) return
    contextMenu.style.left = `${evt.clientX}px`
    contextMenu.style.top = `${evt.clientY}px`
    contextMenu.showPopover()
  }

  const menuFor = (entry: MenuTarget) => (evt: MouseEvent) => openMenu(evt, entry)

  function openContents() {
    contextMenu?.hidePopover()
    path = context.target
    view = CONTENTS
  }

  function openVersions() {
    contextMenu?.hidePopover()
    const { target, content } = context
    if(!content) return
    path = target
    view = { screen: 'versions', content: content.uuid }
  }

  /**
   * The code rides in the folder URI’s query because that is the
   * only part of the URL a web extension can read; it is spent
   * for a token & dropped the moment the editor starts.
   */
  async function editInVSCode() {
    const editor = settings.editorURL.replace(/\/+$/, '')
    // Claimed while the click is still live, so fetching the code
    // below doesn’t cost us the popup.
    const opened = window.open('', '_blank')
    contextMenu?.hidePopover()

    let code: string | null = null
    try {
      const res = await fetch('/api/auth/code')
      if(res.ok) ({ code } = await res.json() as { code: string })
    } catch { /* unpaired: “Mïmis: Set Token” still works */ }

    const folder = (
      `mimis:/${contextPath.join('/')}${
        code == null ? '' : `?code=${encodeURIComponent(code)}`
      }`
    )
    const url = `${editor}/?folder=${encodeURIComponent(folder)}`
    if(opened) {
      opened.location.href = url
    } else {
      window.open(url, '_blank')
    }
  }

  /** Takes the menu’s tile out of this folder, once confirmed. */
  async function deleteTile() {
    contextMenu?.hidePopover()
    if(!contextTile) return
    const { name, id, from } = contextTile
    if(!confirm(`Delete “${name}” from /${path.join('/')}?`)) return
    try {
      await deleteSpot({ what: Number(id), from: Number(from), name })
      listing({ path }).refresh()
    } catch(err) {
      if(!onerror) throw err
      onerror(isHttpError(err) ? err.body.message : (err as Error).message)
    }
  }

  function renameTile() {
    contextMenu?.hidePopover()
    renaming = contextTile?.name ?? null
  }

  function resolveMove() {
    contextMenu?.hidePopover()
    resolving = contextTile?.moved ?? null
  }

  /** Going to another Spot starts on what it CONTAINS, or its Contents if a leaf. */
  function enter(next: Array<string>) {
    path = next
    view = SPOTS
  }

  /** How an entry shows its best Content: its preview, or its type’s icon. */
  function faceOf(contents: Array<Content>, name: string) {
    const best = contents.at(0)
    const type = best?.type as KnownTypes
    const { icon, glyph, displayable } = iconFor(type)
    const inline = displayable && best != null
    return {
      best,
      type,
      src: inline ? (icon ?? toHTTP({ cid: best.cid })) : icon,
      alt: inline ? name : glyph,
      size: best?.size ?? null,
      choices: contents.length,
    }
  }

  const OWN = 'Its own Contents'

  function tileFor(
    { name, ids: [id], parents: [from], contents, moved, childCount }: Child
  ) {
    const { best, ...face } = faceOf(contents, name)
    const editable = {
      target: [...path, name],
      tile: { name, id, from, ...(moved ? { moved } : {}) },
      contents: best != null,
      ...(best ? { content: best } : {}),
    }
    return {
      ...face,
      key: name,
      own: false,
      name,
      label: name,
      at: [...path, name],
      href: resolve([...path, name].join('/')) as string,
      go: enter,
      menu: menuFor(editable) as ((evt: MouseEvent) => void) | undefined,
      drag: { id, from } as { id: Id, from: Id } | null,
      childCount: childCount as number | null,
      moved,
      named: name as string | null,
      moves: true,
    }
  }

  /** The listed Spot’s own Contents, as an entry before its children. */
  function ownTile(contents: Array<Content>): ReturnType<typeof tileFor> {
    const { best, ...face } = faceOf(contents, '⨷')
    return {
      ...face,
      // Children are keyed by name, & one may be named ⨷, but none ''.
      key: '',
      own: true,
      name: '⨷',
      label: OWN,
      at: path,
      href: addressOf(BEST),
      go: () => view = BEST,
      menu: menuFor({ target: path, contents: true, content: best }),
      drag: null,
      childCount: null,
      moved: undefined,
      named: path.at(-1) ?? null,
      moves: false,
    }
  }

  /** Makes an entry a drag source, if it’s a Spot. */
  const dragAs = (node: HTMLElement, drag: { id: Id, from: Id } | null) => (
    drag ? dropSource(node) : undefined
  )
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Entries’ hrefs are resolved in tileFor() & addressOf(). -->

<nav
  class="details"
  use:dropTarget
  oncontextmenu={(evt) => {
    if(evt.ctrlKey) openMenu(evt, { target: path })
  }}
>
  {#if partsOf(query).length > 0}
    <SearchResults bind:path={() => path, enter} bind:query/>
  {:else}
    {@const here = await listing({ path })}
    {@const { contents } = here}
    {@const tiles = [
      ...(here.children.length > 0 && contents.length > 0 ? [ownTile(contents)] : []),
      ...here.children.map(tileFor),
    ]}
    {@const shown = screenOf(here, view)}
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
    {#if shown.screen === 'E'}
      {@const { uuid } = shown.content}
      <VersionsTable
        {path}
        content={shown.content}
        href={({ cid }) => addressOf({ screen: 'content', content: uuid, version: cid })}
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
            href={addressOf(back)}
            open={() => view = back}
            menu={menuFor({ target: path, contents: true, content: shown.content })}
            drag={dropSource}
          />
        </div>
      {/if}
    {:else if settings.detailsView === 'table'}
      <div class="table" data-screen="A">
        {#if tiles.length > 0}
          <table class="entries">
            <thead>
              <tr>
                <th scope="col"><span class="hidden">Icon</span></th>
                <th scope="col">Name</th>
                <th scope="col">Type</th>
                <th class="count" scope="col">Choices</th>
                <th class="count" scope="col">Children</th>
                <th class="count" scope="col">Size</th>
              </tr>
            </thead>
            <tbody>
              {#each tiles as {
                key, own, name, label, at, href, go, menu, drag, choices, childCount, size,
                src, alt, type, moved, named, moves,
              } (key)}
                {@const { target } = dropGenerator({
                  path: () => at,
                  log,
                  placement: () => 'entry',
                  named,
                  ...(moves ? {} : { moves }),
                })}
                <tr
                  class:own
                  class:moved
                  use:target
                  use:dragAs={drag}
                  draggable={drag ? 'true' : undefined}
                  data-kind={drag ? 'spot' : undefined}
                  data-id={drag?.id}
                  data-from={drag?.from}
                  {...(menu ? menuOn(menu) : {})}
                >
                  <td class="icon">
                    {#if src}
                      <img {src} {alt} draggable="false"/>
                    {:else}
                      <span aria-hidden="true">{alt}</span>
                    {/if}
                  </td>
                  <td>
                    <a
                      {href}
                      title={label}
                      aria-label={own ? label : undefined}
                      onclick={navigateOnClick({ target: at, set: go, ...(menu ? { menu } : {}) })}
                    >{name}</a>{#if moved}<b
                      class="moved-badge"
                      title="Moved by its owner"
                    >⚠</b>{/if}</td>
                  <td class="type">{type ?? 'folder'}</td>
                  <td class="count">{choices}</td>
                  <td class="count">{childCount ?? ''}</td>
                  <td class="count">{size == null ? '' : sizeOf(size)}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        {/if}
      </div>
    {:else}
      <ul data-screen="A">
        {#each tiles as {
          key, own, name, label, at, href, go, menu, drag, choices, src, alt, moved, named, moves,
        } (key)}
          {@const { target } = dropGenerator({
            path: () => at,
            log,
            placement: () => 'entry',
            named,
            ...(moves ? {} : { moves }),
          })}
          <li
            class:own
            class:moved
            use:target
            {...(menu ? menuOn(menu) : {})}
          >
            <a
              {href}
              title={label}
              aria-label={own ? label : undefined}
              onclick={navigateOnClick({ target: at, set: go, ...(menu ? { menu } : {}) })}
            >
              <img
                {src}
                {alt}
                use:dragAs={drag}
                data-kind={drag ? 'spot' : undefined}
                data-id={drag?.id}
                data-from={drag?.from}
                draggable={drag ? 'true' : 'false'}
              />
              <span class="resource">{name}</span>
              {#if choices > 1}
                <b class="choices" title="{choices} choices">{choices}</b>
              {/if}
              {#if moved}
                <b class="moved-badge" title="Moved by its owner">⚠</b>
              {/if}
            </a>
          </li>
        {/each}
      </ul>
    {/if}
  {/if}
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
        href={({ uuid }) => addressOf({ screen: 'content', content: uuid })}
        open={({ uuid }) => view = { screen: 'content', content: uuid }}
        menu={(evt, content) => openMenu(evt, { target: path, content })}
        {onerror}
      />
    </div>
  {/snippet}
  <menu class="context" popover bind:this={contextMenu}>
    <li><button onclick={editInVSCode}>
      Edit /{contextPath.join('/')} in VS Code
    </button></li>
    {#if context.contents}
      <li><button onclick={openContents}>Contents</button></li>
    {/if}
    {#if context.content}
      <li><button onclick={openVersions}>Versions</button></li>
    {/if}
    {#if contextTile && me}
      <li><button onclick={renameTile}>
        Rename “{contextTile.name}”…
      </button></li>
    {/if}
    {#if contextTile?.moved && me}
      <li><button onclick={resolveMove}>Resolve move…</button></li>
    {/if}
    {#if contextTile}
      <li><button onclick={deleteTile}>
        Delete “{contextTile.name}”
      </button></li>
    {/if}
  </menu>
  {#if resolving != null}
    <NoticesDialog
      focus={resolving}
      {onerror}
      onclose={() => resolving = null}
    />
  {/if}
  {#if renaming != null}
    <RenameDialog
      {path}
      name={renaming}
      {onerror}
      onclose={() => renaming = null}
    />
  {/if}
</nav>

<style>
  .details {
    position: relative;
    display: flex;
    flex-grow: 1;
    background-color: var(--display-color, #2223);
    border: 2px dashed #9994;

    &, & a {
      color: contrast-color(var(--display-color, #222));
    }
    a.selected {
      background: radial-gradient(
        circle at 50% 50%,
        color-mix(
          in oklab,
          contrast-color(var(--display-color, #222)) 75%,
          cyan 25%
        ) 0%,
        transparent 100%
      );
    }
    a:hover {
      color: color-mix(
        in oklab,
        contrast-color(var(--display-color, #222)) 75%,
        coral 25%
      );
    }

    & > ul {
      display: flex;
      justify-content: space-around;
      flex-wrap: wrap;
      gap: 1em;
      padding: 0;
      list-style: none;
      align-items: start;

      & a {
        display: flex;
        flex-direction: column;
        text-decoration: none;
        align-items: center;
        height: 100%;
        place-content: space-evenly;
        max-width: calc(var(--zoom, 1) * 15em);

        &:hover {
          color: lch(
            from LinkText calc(l + 10) calc(c - 10) calc(h + 180)
          );
        }

        & img {
          width: calc(var(--zoom, 1) * 15em);
          max-width: 100%;
          height: calc(var(--zoom, 1) * 10em);
          object-fit: contain;
        }

        & span {
          display: -webkit-box;
          -webkit-box-orient: vertical;
          line-clamp: 2;
          overflow: hidden;
        }

        & .choices {
          font-size: 0.75em;
          padding: 0 0.5em;
          border: 1px solid currentColor;
          border-radius: 1em;
        }
      }
    }

    .moved-badge {
      color: goldenrod;
      cursor: help;
    }

    .moved > a, tr.moved {
      outline: 1px dashed goldenrod;
    }

    & > .content {
      display: flex;
      flex-direction: column;
      justify-content: center;
      align-items: center;
      width: 100%;
    }

    & .gone {
      margin: 0.5em;
      font-style: italic;
    }

    & .older {
      font-size: 0.85em;
      padding: 0.1em 0.5em;
      border: 1px dashed currentColor;
      border-radius: 0.25em;
    }

    & .views {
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

    & > .table {
      display: flex;
      flex-direction: column;
      width: 100%;
      padding-top: 2em;
    }

    & table.entries {
      width: 100%;
      border-collapse: collapse;

      & th, & td {
        padding: 0.25em 0.5em;
        text-align: start;
        border-bottom: 1px solid #9994;
      }

      & :is(th, td):nth-of-type(4) {
        width: 6ch;
      }
      & :is(th, td):nth-of-type(5) {
        width: 8ch;
      }
      & :is(th, td):nth-of-type(6) {
        width: 11ch;
      }

      & .icon {
        width: 2em;
        text-align: center;

        & img {
          height: 2em;
          width: 2em;
          object-fit: contain;
        }
      }

      & .count {
        text-align: end;
        font-variant-numeric: tabular-nums;
      }
    }

    & .hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    & menu.context {
      position: fixed;
      inset: auto;
      margin: 0;
      padding: 0.25rem;
      list-style: none;
      border: 1px solid #9994;
      border-radius: 0.25rem;

      & button {
        font-size: 1em;
        display: block;
        width: 100%;
        text-align: start;
        background: none;
        border: none;
        padding: 0.25rem 0.5rem;
        cursor: pointer;

        &:hover {
          background-color: #9996;
        }
      }
    }

    & span {
      display: inline-block;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      line-clamp: 3;
      -webkit-line-clamp: 3;
      overflow: hidden;
      text-overflow: ellipsis;
      text-align: center;
    }
  }
</style>