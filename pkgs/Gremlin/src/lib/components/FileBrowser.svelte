<script lang="ts">
  import { isHttpError } from '@sveltejs/kit'
  import { resolve } from '$app/paths'
  import { goto } from '$app/navigation'
  import ChoicesTable from './ChoicesTable.svelte'
  import ContentView from './ContentView.svelte'
  import VersionsTable from './VersionsTable.svelte'
  import NoticesDialog from './NoticesDialog.svelte'
  import RenameDialog from './RenameDialog.svelte'
  import SearchResults from './SearchResults.svelte'
  import { deleteSpot } from '#lib/remotes/deleteSpot.remote.js'
  import {
    listing, type Child, type Content, type Listing,
  } from '#lib/remotes/listing.remote.js'
  import { versions } from '#lib/remotes/versions.remote.js'
  import {
    published as readPublished, publishedVersions,
    type Conglomeration, type Entries, type Entry, type Missing, type PublishedListing, type Refused,
  } from '#lib/remotes/published.remote.js'
  import { publishedOf, type Reference } from '#lib/links.js'
  import { dropGenerator, menuOn, navigateOnClick, toHTTP } from '#lib'
  import settings, { type DetailsView } from '#lib/settings.svelte.js'
  import { sizeOf } from '#lib/size.js'
  import { partsOf } from '#lib/search.js'
  import { iconFor, type KnownTypes } from '#lib/icons.js'
  import { shortened } from '#lib/names.js'
  import { placeheld } from '#lib/placeheld.js'
  import Folder from '#assets/folder.svg?url'
  import People from '#assets/users.svg?url'
  import {
    BEST, CONTENTS, SPOTS, queryOf, screenOf, type View,
  } from '#lib/views.js'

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
  const inert = () => {}
  const dropSource = (node: HTMLElement) => (published ? undefined : dropped.source(node))
  const dropTarget = (node: HTMLElement) => (published ? undefined : dropped.target(node))
  const reference = () => published ?? undefined

  /** The listing at this path, or what’s published there. */
  const listed = (): Promise<Listing | PublishedListing | Missing | Refused | Conglomeration | Entries> => (
    published ? readPublished({ ...published, path }) : listing({ path })
  )

  const isPublished = (here: Listing | PublishedListing): here is PublishedListing => 'head' in here

  /** Where `next` is shown, at `at`. */
  const addressOf = (next: View, at = path, by = reference()) => (
    `${resolve(at.length > 0 ? `${at.map(encodeURIComponent).join('/')}/` : '')}${queryOf(next, by)}`
  )

  /** Whether the Content has a version `cid`, which the listing can’t say. */
  const hasVersion = async ({ uuid }: Content, cid: string) => (
    (
      published
      ? await publishedVersions({ ...published, device: published.device, path, content: uuid })
      : await versions({ path, content: uuid })
    ).some((version) => version.cid === cid)
  )

  /** The time `device`’s latest Update says it was made. */
  const timeOf = ({ devices }: Conglomeration, device: string) => (
    devices.find((each) => each.device === device)?.at
  )
  const stamp = (at?: string) => (
    at ? new Date(at).toLocaleString('sv-SE').replace(/-/g, '/').replace(' ', '@') : ''
  )

  /** A conglomeration’s folders, & a row for each device’s file. */
  function partsOfConglomeration(result: Conglomeration) {
    const files = [
      ...result.contents.map((content) => ({ name: path.at(-1) ?? '⨷', at: path, content })),
      ...result.children.flatMap(({ name, contents }) => (
        contents.map((content) => ({ name, at: [...path, name], content }))
      )),
    ]
    return {
      folders: result.children.filter(({ contents }) => contents.length === 0),
      files,
    }
  }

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
  /** Where the menu was asked for, which it’s anchored to. */
  let menuAt = $state<HTMLElement>()
  const uid = $props.id()
  let context = $state<MenuTarget>({ target: [] })
  const contextPath = $derived(context.target)
  const contextTile = $derived(context.tile ?? null)
  let renaming = $state<string | null>(null)
  let resolving = $state<string | null>(null)

  function openMenu(evt: MouseEvent, entry: MenuTarget) {
    evt.preventDefault()
    evt.stopPropagation()
    context = entry
    if(!contextMenu || !menuAt) return
    // The menu flips to fit around an anchor, so the point becomes one.
    const placed = CSS.supports('position-anchor', '--a') ? menuAt : contextMenu
    placed.style.left = `${evt.clientX}px`
    placed.style.top = `${evt.clientY}px`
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
    const inline = displayable === true && best != null
    return {
      best,
      type,
      src: inline ? (icon ?? toHTTP({ cid: best.cid })) : icon,
      remote: inline && icon == null,
      alt: inline ? name : glyph,
      size: best?.size ?? null,
      choices: contents.length,
    }
  }

  const OWN = 'Its own Contents'

  function tileFor(
    { name, ids: [id], parents: [from], contents, moved, childCount, script }: Child
  ) {
    const { best, ...face } = faceOf(contents, name)
    /** Neither moved, changed nor added to. */
    const fixed = published != null
    const editable = {
      target: [...path, name],
      tile: { name, id, from, ...(moved ? { moved } : {}) },
      contents: best != null,
      ...(best ? { content: best } : {}),
    }
    return {
      ...face,
      ...(script && !best ? { src: People, remote: false } : {}),
      key: name,
      own: false,
      name,
      label: name,
      at: [...path, name],
      href: `${resolve([...path, name].map(encodeURIComponent).join('/'))}${queryOf(SPOTS, reference())}`,
      go: enter,
      menu: (fixed ? undefined : menuFor(editable)) as ((evt: MouseEvent) => void) | undefined,
      drag: (fixed ? null : { kind: 'spot', id, from }) as Drag | null,
      childCount: (script ? null : childCount) as number | null,
      moved,
      named: name as string | null,
      moves: true,
      fixed,
      fallback: null as string | null,
      nests: script == null,
    }
  }

  /**
   * The listed Spot’s own Contents, as an entry before its children,
   * dragged as its best Content, if that’s in the user’s `own` Spot.
   */
  function ownTile(contents: Array<Content>, own: Id | null): ReturnType<typeof tileFor> {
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
      menu: published ? undefined : menuFor({ target: path, contents: true, content: best }),
      drag: !published && best && best.spot === own ? { kind: 'content', id: best.id, from: best.spot } : null,
      childCount: null,
      moved: undefined,
      named: path.at(-1) ?? null,
      moves: false,
      fixed: published != null,
      fallback: null,
      nests: true,
    }
  }

  type Shown = ReturnType<typeof tileFor>

  /** Where the picture of whoever `at`, after a script’s name, leads to is served. */
  const pictureURL = (at: Array<string>) => (
    resolve('/api/picture/[...path]', { path: at.map(encodeURIComponent).join('/') })
  )

  /** The tree an entry named by the site’s query for it, as a users list names a device, leads to. */
  const treeOf = (name: string) => {
    if(!name.startsWith('?')) return null
    const tree = publishedOf(new URLSearchParams(name))
    return tree && tree !== 'malformed' && tree.author ? tree : null
  }

  /** An entry a script computes: inert, & opened by its name, or at the root of the tree it names. */
  function entryTile({ name, contents, by }: Entry & { by?: string }): Shown {
    const { type, size, choices, src, remote } = faceOf(contents ?? [], name)
    const at = [...path, name]
    const tree = treeOf(name)
    const href = tree ? addressOf(SPOTS, [], tree) : addressOf(SPOTS, at)
    return {
      type,
      size,
      choices,
      key: name,
      own: false,
      name: shortened(name),
      label: name,
      at,
      href,
      go: tree ? () => goto(resolve(href)) : enter,
      menu: undefined,
      drag: null,
      childCount: null,
      moved: undefined,
      named: name,
      moves: false,
      fixed: true,
      src: contents ? src : pictureURL(by ? [by, name] : at),
      remote: contents ? remote : true,
      alt: name,
      // Only computed entries fall back, so a file’s broken picture still looks broken.
      fallback: Folder,
      nests: false,
    }
  }

  /** What dragging an entry moves: a Spot, or a Content, from `from`. */
  type Drag = { kind: 'spot' | 'content', id: Id, from: Id }

  /** Makes an entry a drag source, if it can be moved. */
  const dragAs = (node: HTMLElement, drag: Drag | null) => (
    drag ? dropSource(node) : undefined
  )
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Entries’ hrefs are resolved in tileFor() & addressOf(). -->

<nav
  class="details"
  use:dropTarget
  oncontextmenu={(evt) => {
    if(evt.ctrlKey && !published) openMenu(evt, { target: path })
  }}
>
  {#if partsOf(query).length > 0}
    <SearchResults bind:path={() => path, enter} bind:query/>
  {:else}
    {@const result = await listed()}
    {#if 'missing' in result || 'refused' in result}
      {@render missing(result)}
    {:else if 'entries' in result}
      {@render entries(result)}
    {:else if 'conglomeration' in result && result.script}
      <!-- A script computes the same entries in every device’s tree, so they’re shown as a listing’s are. -->
      {@render viewButtons()}
      {@render arranged(result.children.map(({ name, by }) => entryTile({ name, ...(by ? { by } : {}) })))}
      {@render elsewhere(result.mounts, result.unresolved)}
    {:else if 'conglomeration' in result}
      {@render conglomeration(result)}
    {:else}
      {@const here = result}
      {@const { contents } = here}
      {@const tiles = [
        ...(here.children.length > 0 && contents.length > 0 ? [ownTile(contents, here.own)] : []),
        ...here.children.map((child) => (
          child.by ? entryTile({ name: child.name, by: child.by }) : tileFor(child)
        )),
      ]}
      {@const shown = screenOf(here, view)}
      {@render viewButtons()}
      {#if shown.screen === 'E'}
        {@const { uuid } = shown.content}
        <VersionsTable
          {path}
          {published}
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
              menu={published ? undefined : menuFor({ target: path, contents: true, content: shown.content })}
              drag={published ? inert : dropSource}
            />
          </div>
        {/if}
      {:else}
        {@render arranged(tiles)}
      {/if}
      {#if isPublished(here) && shown.screen === 'A'}
        {@render elsewhere(here.mounts, here.unresolved)}
      {/if}
    {/if}
  {/if}
  {#snippet elsewhere(
    mounts: Array<PublishedListing['mounts'][number] & { device?: string }>,
    unresolved: Array<PublishedListing['unresolved'][number] & { device?: string }>,
  )}
    {#if mounts.length > 0 || unresolved.length > 0}
      <section class="elsewhere">
        {#if mounts.length > 0}
          <h2>Mounted from other trees</h2>
          <ul class="mounts">
            {#each mounts as { name, target, creator, device } (`${device} ${name} ${target}`)}
              <li>
                {name ?? 'A layer'}, from {creator ?? 'this author'}{#if device}
                  <span class="device" title={device}> on {device.slice(0, 8)}</span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        {#if unresolved.length > 0}
          <h2>Not found in their creators’ published trees</h2>
          <ul class="unresolved">
            {#each unresolved as { uuid, type, creator, device } (`${device} ${uuid}`)}
              <li>
                A {type} of {creator ?? 'this author'}’s{#if device}
                  <span class="device" title={device}> on {device.slice(0, 8)}</span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}
  {/snippet}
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
        <a href={addressOf(SPOTS, result.nearest)}>Go to “/{result.nearest.join('/')}”.</a>
      {:else if result.missing === 'spot'}
        That place isn’t in this author’s published files.
      {/if}
    </p>
  {/snippet}
  {#snippet entries({ entries }: Entries)}
    {@render viewButtons()}
    {@render arranged(entries.map(entryTile))}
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
  {#snippet arranged(tiles: Array<Shown>)}
    {#if settings.detailsView === 'table'}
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
                src, remote, alt, type, moved, named, moves, fixed, fallback, nests,
              } (key)}
                {@const { target } = fixed ? { target: inert } : dropGenerator({
                  path: () => at,
                  onerror,
                  placement: () => nests ? 'entry' : 'alternative',
                  named,
                  ...(moves ? {} : { moves }),
                })}
                <tr
                  class:own
                  class:moved
                  use:target
                  use:dragAs={drag}
                  draggable={drag ? 'true' : undefined}
                  data-kind={drag?.kind}
                  data-id={drag?.id}
                  data-from={drag?.from}
                  {...(menu ? menuOn(menu) : {})}
                >
                  <td class="icon">
                    <!-- The name’s link, again: hidden from assistive tech & out of the tab order, as it adds nothing. -->
                    <a
                      {href}
                      title={label}
                      aria-hidden="true"
                      tabindex="-1"
                      draggable="false"
                      onclick={navigateOnClick({ target: at, set: go, ...(menu ? { menu } : {}) })}
                    >
                      {#if src}
                        <img
                          {@attach placeheld(src, { remote, ...(fallback ? { fallback } : {}) })}
                          {alt}
                          draggable="false"
                          loading="lazy"
                        />
                      {:else}
                        <span>{alt}</span>
                      {/if}
                    </a>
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
          key, own, name, label, at, href, go, menu, drag, choices, src, remote, alt, moved, named, moves, fixed, fallback, nests,
        } (key)}
          {@const { target } = fixed ? { target: inert } : dropGenerator({
            path: () => at,
            onerror,
            placement: () => nests ? 'entry' : 'alternative',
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
                {@attach src && placeheld(src, { remote, ...(fallback ? { fallback } : {}) })}
                {alt}
                use:dragAs={drag}
                data-kind={drag?.kind}
                data-id={drag?.id}
                data-from={drag?.from}
                draggable={drag ? 'true' : 'false'}
                loading="lazy"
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
  {/snippet}
  {#snippet conglomeration(result: Conglomeration)}
    {@const { folders, files } = partsOfConglomeration(result)}
    {@const author = { ...published, device: undefined }}
    <div class="conglomeration" data-screen="A">
      {#if result.unknown}
        <p role="status" class="note">
          This address has no device {result.unknown}; showing everything it has published here.
        </p>
      {/if}
      {#if folders.length > 0}
        <ul class="folders">
          {#each folders as { name } (name)}
            <li><a href={addressOf(SPOTS, [...path, name], author)}>{name}/</a></li>
          {/each}
        </ul>
      {/if}
      {#if files.length > 0}
        <table class="files">
          <thead>
            <tr>
              <th scope="col">Name</th>
              <th scope="col">Type</th>
              <th scope="col">Device</th>
              <th scope="col">Published</th>
            </tr>
          </thead>
          <tbody>
            {#each files as { name, at, content } (`${content.device} ${content.uuid}`)}
              {@const when = timeOf(result, content.device)}
              <tr>
                <td><a href={addressOf(
                  { screen: 'content', content: content.uuid }, at, { ...author, device: content.device },
                )}>{name}</a></td>
                <td class="type">{content.type}</td>
                <td class="device" title={content.device}>{content.device.slice(0, 8)}</td>
                <td><time datetime={when}>{stamp(when)}</time></td>
              </tr>
            {/each}
          </tbody>
        </table>
      {/if}
      {@render elsewhere(result.mounts, result.unresolved)}
    </div>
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
        href={({ uuid }) => addressOf({ screen: 'content', content: uuid })}
        open={({ uuid }) => view = { screen: 'content', content: uuid }}
        menu={published ? undefined : (evt, content) => openMenu(evt, { target: path, content })}
        {onerror}
      />
    </div>
  {/snippet}
  {#if !published}
    <span class="menu-at" aria-hidden="true" bind:this={menuAt} style:anchor-name="--menu-at-{uid}"></span>
    <menu class="context" popover bind:this={contextMenu} style:position-anchor="--menu-at-{uid}">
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
  {/if}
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
  /* Too short a window for either side: pinned to its top. */
  @position-try --pinned-block {
    top: 0;
    bottom: auto;
  }

  .missing, .conglomeration, .elsewhere {
    padding: 0.5em 1em;
  }

  .conglomeration {
    width: 100%;

    & .folders {
      display: flex;
      flex-wrap: wrap;
      gap: 1em;
      padding: 0;
      list-style: none;
    }

    & .files {
      width: 100%;
      border-collapse: collapse;

      & th, & td {
        padding: 0.25em 0.5em;
        text-align: start;
        border-bottom: 1px solid #9994;
      }
    }
  }

  .device {
    font-family: monospace;
  }

  .elsewhere h2 {
    font-size: 1em;
  }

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
          /* A users list’s name puts its device under its address. */
          white-space: pre-line;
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

      & td:nth-of-type(2) a {
        white-space: pre-line;
      }
    }

    & .hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }

    & .menu-at {
      position: fixed;
      width: 0;
      height: 0;
      pointer-events: none;
    }

    & menu.context {
      position: fixed;
      inset: auto;
      top: anchor(top);
      left: anchor(left);
      position-try-fallbacks: flip-inline, flip-block, flip-block flip-inline, --pinned-block;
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