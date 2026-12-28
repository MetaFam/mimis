<script lang="ts">
  import { untrack } from 'svelte'
  import { isHttpError } from '@sveltejs/kit'
  import { page } from '$app/state'
  import { afterNavigate, goto, refreshAll } from '$app/navigation'
  import { resolve } from '$app/paths'
  import ConfigDialog from '#lib/components/ConfigDialog.svelte'
  import ErrorDialog from '#lib/components/ErrorDialog.svelte'
  import CSSRange from '#lib/components/CSSRange.svelte'
  import SIWE from '#lib/components/SIWE.svelte'
  import Welcome from '#lib/components/Welcome.svelte'
  import SessionBoundary from '#lib/components/SessionBoundary.svelte'
  import NewSpot from '#lib/components/NewSpot.svelte'
  import NewUsersList from '#lib/components/NewUsersList.svelte'
  import NewFiles from '#lib/components/NewFiles.svelte'
  import ImportDirectoryDialog, {
  } from '#lib/components/ImportDirectoryDialog.svelte'
  import UploadsDialog from '#lib/components/UploadsDialog.svelte'
  import FileView from '#lib/components/FileView.svelte'
  import PublishDialog from '#lib/components/PublishDialog.svelte'
  import NoticesDialog from '#lib/components/NoticesDialog.svelte'
  import settings from '#lib/settings.svelte.js'
  import { graphToCSV } from '#lib/janus2CSV.js'
  import { receiveUpdate } from '#lib/remotes/receiveUpdate.remote.js'
  import { notices } from '#lib/remotes/notices.remote.js'
  import { myDevice } from '#lib/remotes/myDevice.remote.js'
  import { published as readPublished } from '#lib/remotes/published.remote.js'
  import { pending } from '#lib/remotes/pending.remote.js'
  import { formatLink, parseLink, publishedOf, siteURL, type Link } from '#lib/links.js'
  import { logHeader, within } from '#lib'
  import { partsOf } from '#lib/search.js'
  import { queryOf, viewOf } from '#lib/views.js'
  import Eyes from '#assets/infinity eyes.svg'
  import Background from '#assets/background.svg'

  let errorMsg = $state<string | null>(null)
  const initial = page.params.path?.split('/').filter(Boolean) ?? []
  let path = $state(initial)
  let view = $state(viewOf(page.url.searchParams))
  /** The published tree the address names, if it names one. */
  let reference = $state(publishedOf(page.url.searchParams, initial))
  const published = $derived(reference === 'malformed' ? null : reference)
  let dualPanes = $state(false)
  let query = $state('')
  let addSpotDialog = $state<HTMLDialogElement>()
  let addUsersDialog = $state<HTMLDialogElement>()
  let addFilesDialog = $state<HTMLDialogElement>()
  let importDirectoryDialog = $state<HTMLDialogElement>()
  let logDialog = $state<HTMLDialogElement>()
  let configDialog = $state<HTMLDialogElement>()
  let logs = $state<Array<string>>([])
  let whoAmI = $state<string | null>(null)
  /** A published view without a session offers sign-in above it (FR-015). */
  const banner = $derived(published != null && !whoAmI)
  let showNotices = $state(false)

  logHeader()

  $effect(() => {
    const dialogs = document.querySelectorAll('dialog')
    dialogs.forEach((dialog) => {
      dialog.addEventListener('click', (evt) => {
        if(evt.target === dialog && !within(dialog, evt)) {
          dialog.close()
        }
      })
    })
  })

  afterNavigate(async ({ to }) => {
    path = (
      to?.url.pathname
      .split('/')
      .map(decodeURIComponent)
      .filter(Boolean)
      ?? []
    )
    view = viewOf(to?.url.searchParams ?? new URLSearchParams())
    reference = publishedOf(to?.url.searchParams ?? new URLSearchParams(), path)
  })

  function log(msg: unknown) {
    logs.unshift(String(msg))
    logDialog?.showModal()
  }

  // The address follows what’s shown, & only that: a navigation of its
  // own, by a plain link or Back, isn’t undone before `afterNavigate`
  // has shown where it went.
  $effect(() => {
    const wanted = path.join('/')
    const asked = queryOf(view)
    const at = resolve(path.length > 0 ? `${path.map(encodeURIComponent).join('/')}/` : '')
    // `resolve()` takes no query, so the asked-for view rides after it.
    const address = `${at}${queryOf(view, published ?? undefined)}`
    untrack(() => {
      const current = (
        page.url.pathname.split('/').map(decodeURIComponent).filter(Boolean)
      )
      if(
        current.join('/') === wanted
        && queryOf(viewOf(page.url.searchParams)) === asked
      ) return
      // eslint-disable-next-line svelte/no-navigation-without-resolve
      goto(address, { reset: false })
    })
  })

  /** A link’s site URL, resolved, with its reference in the query. */
  const addressOf = (link: Link) => {
    const [, query = ''] = siteURL(link).split('?')
    return `${resolve(link.path.length > 0 ? `${link.path.map(encodeURIComponent).join('/')}/` : '')}${query ? `?${query}` : ''}`
  }

  // A `web+mimis` handler arrives with its link in `?link=` (R8).
  $effect(() => {
    const text = page.url.searchParams.get('link')
    if(text == null) return
    const link = parseLink(text)
    if(!link) {
      errorMsg = 'That isn’t a Mïmis link.'
      return
    }
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    goto(addressOf(link), { replaceState: true })
  })

  // Without a session, the own tree is the welcome view; a published
  // one stays as it is (US5).
  let signedInAs: string | null = null
  $effect(() => {
    const now = whoAmI
    if(signedInAs && !now && !published) refreshAll()
    signedInAs = now
  })

  /** Whether the session user has changes to publish, `null` when unknown. */
  let unpublished = $state<boolean | null>(null)
  async function checkPending() {
    try {
      const query = pending()
      await query.refresh()
      const { staged, unstaged } = await query
      unpublished = staged.length + unstaged.length > 0
    } catch {
      unpublished = null
    }
  }
  $effect(() => {
    if(whoAmI) void checkPending()
  })

  /** The signed-in author’s link to `path`, if it’s in what they’ve published (FR-017). */
  async function linkTo(author: string, path: Array<string>) {
    try {
      const { device, published } = await myDevice()
      if(!published) return null
      // Asked after an `await`, so it can’t be followed: read untracked,
      // since Svelte warns of reactivity lost on a tracked read.
      const found = await untrack(() => readPublished({ author, device, path }).then((found) => found))
      return 'missing' in found || 'refused' in found ? null : { author, device, path }
    } catch {
      return null
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
    } catch(err) {
      errorMsg = (err as Error).message
    }
  }

  /** A pasted link goes where it points, rather than being searched for (FR-019). */
  function search(evt: SubmitEvent) {
    evt.preventDefault()
    const link = parseLink(query.trim())
    if(!link) return
    query = ''
    // eslint-disable-next-line svelte/no-navigation-without-resolve
    goto(addressOf(link))
  }

  // The log renders HTML, & an Update’s fields are whatever its sender
  // wrote.
  const escaped = (text: string) => (
    text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)
  )

  async function record(evt: SubmitEvent) {
    evt.preventDefault()
    const form = evt.currentTarget as HTMLFormElement
    const cid = String(new FormData(form).get('cid') ?? '').trim()
    try {
      const { recorded, author, device, sequence } = (
        await receiveUpdate({ cid })
      )
      log(escaped(
        recorded ? (
          `Recorded Update ${sequence} from ${author} (device ${device}).`
        ) : (
          'Already recorded.'
        )
      ))
      logDialog?.showModal()
      form.reset()
    } catch(err) {
      errorMsg = isHttpError(err) ? err.body.message : (err as Error).message
    }
  }

  async function copyEditorToken() {
    try {
      const res = await fetch('/api/auth/token')
      if(!res.ok) {
        throw new Error(`Token request failed: HTTP ${res.status}.`)
      }
      const { token } = await res.json() as { token: string }
      await navigator.clipboard.writeText(token)
    } catch(err) {
      errorMsg = (err as Error).message
    }
  }
</script>

<svelte:head>
  <title>ï: {path.at(-1)}</title>
  <link rel="icon" href={Eyes}/>
</svelte:head>

<!--
  The boundary is the page’s own, not the layout’s: SvelteKit wraps each
  route in a boundary that renders `+error.svelte`, which would catch a
  401 before any boundary above it.
-->
<SessionBoundary>
  <main>
    <menu
      id="actions"
      class="popover"
      popover
      ontoggle={(evt) => {
        if(whoAmI && evt.newState === 'open') void checkPending()
      }}
    >
      <ul>
        <li><button
          disabled={!whoAmI}
          commandfor="add-spot"
          command="show-modal"
        >
          Add Directory
        </button></li>
        <li><button
          disabled={!whoAmI}
          commandfor="add-users"
          command="show-modal"
        >
          Add Users List
        </button></li>
        <li><button
          disabled={!whoAmI}
          commandfor="add-files"
          command="show-modal"
        >
          Import Files
        </button></li>
        <li><button
          disabled={!whoAmI}
          commandfor="begin-dir"
          command="show-modal"
        >
          Import Directory
        </button></li>
        <li><button
          disabled={!whoAmI}
          onclick={copyEditorToken}
          title="For the editor’s “Mïmis: Set Token” command"
        >
          Copy Editor Token
        </button></li>
        <li><button
          disabled={!whoAmI || unpublished === false}
          commandfor="publish"
          command="show-modal"
        >
          Publish…
        </button></li>
        {#if whoAmI}
          {@const mine = await linkTo(whoAmI, path)}
          <li><button
            disabled={!mine}
            onclick={() => mine && copy(formatLink(mine))}
          >Copy Mïmis Link</button></li>
          <li><button
            disabled={!mine}
            onclick={() => mine && copy(`${location.origin}${siteURL(mine, view)}`)}
          >Copy Link</button></li>
          {@const moved = (await notices()).length}
          {#if moved > 0}
            <li><button onclick={() => showNotices = true}>
              Moved links ({moved})
            </button></li>
          {/if}
        {/if}
        <li><button onclick={graphToCSV}>Export to CSV</button></li>
        {#if !published}
          <li>
            <form class="record" onsubmit={record}>
              <input
                name="cid"
                aria-label="Update CID"
                placeholder="Update CID"
                required
              />
              <button disabled={!whoAmI}>Record Update</button>
            </form>
          </li>
        {/if}
        <li class="search">
          <form onsubmit={search}>
            <input
              type="search"
              bind:value={query}
              onkeydown={(evt) => {
                if(evt.key !== 'ArrowDown') return
                evt.preventDefault()
                document.querySelector<HTMLAnchorElement>('#search-results a')
                ?.focus()
              }}
            />
            <button>🔎</button>
          </form>
        </li>
        <li>
          <form onsubmit={(evt) => { evt.preventDefault() }}>
            <label>
              <input type="checkbox" bind:checked={dualPanes}/>
              Dual Panes
            </label>
          </form>
        </li>
        <li><a class="button" href={resolve('/graph')}>Force Graph</a></li>
        <li><button
          class="menu-open"
          commandfor="config"
          command="show-modal"
        >
          Settings
        </button></li>
        <li>
          <CSSRange
            min={0.1} max={2} step={0.1}
            property="--zoom" label="🔎"
            bind:value={settings.detailsZoom}
          />
        </li>
        <li id="bg">
          <img class="icon" src={Background} alt="background"/>
          <input
            type="color"
            oninput={(evt) => {
              document.documentElement.style.setProperty(
                '--display-color', (evt.target as HTMLInputElement)?.value
              )
            }}
          />
        </li>
        {#if !banner}
          <li><SIWE bind:me={whoAmI} onerror={(msg: string) => (errorMsg = msg)}/></li>
        {/if}
      </ul>
    </menu>
    <nav id="locations" class="popover" popover>
      <ul id="system">
        <li><a href={resolve('')}>Root</a></li>
        <li>Recent</li>
        <li>Categories</li>
        <li>Volumes</li>
      </ul>
      <ul id="user">
        <li><a href={resolve('media/book/by/')}>Books</a></li>
        <li><a href={resolve('media/movies/entitled/')}>
          Movies
        </a></li>
        <!--
        <li><a
          href={resolve('television/episodes/ordered/by/internet release/')}
        >
          Latest TV
        </a></li>
        -->
        <li><a href={
          resolve('science/biology/papers/ordered/by/publication date/')
        }>
          Biology Papers
        </a></li>
        <li><button type="button">➕</button></li>
      </ul>
    </nav>
    {#if reference === 'malformed'}
      <p class="malformed" role="status">This link is incomplete or malformed.</p>
    {:else}
      <div class="panes">
        {#if banner}
          <Welcome compact bind:me={whoAmI}/>
        {/if}
        <!-- Remade for another tree, since a published one takes no drops. -->
        {#key JSON.stringify(published)}
          <div class="views">
            <FileView
              bind:path
              bind:query
              bind:view
              me={whoAmI}
              {published}
              onerror={(msg: string) => (errorMsg = msg)}
            />
            {#if dualPanes}
              <FileView
                path={untrack(() => [...path])}
                me={whoAmI}
                {published}
                hidden={partsOf(query).length > 0}
                onerror={(msg: string) => (errorMsg = msg)}
              />
            {/if}
          </div>
        {/key}
      </div>
    {/if}
    <nav>
      <menu id="tools">
        <button
          id="hamburger"
          class="tool"
          popovertarget="actions"
          title="Actions"
        >
          <span>🢗</span><span>
            {#if !whoAmI}
              🔒
            {:else}
              ☰
            {/if}
          </span><span>🢗</span>
        </button>
        <button
          id="flag"
          class="tool"
          popovertarget="locations"
          title="Locations"
        >
          <span>🢗</span><span></span><span>🢗</span>
        </button>
      </menu>
    </nav>

    <NewSpot
      bind:self={addSpotDialog}
      {path}
      onerror={(msg: string) => (errorMsg = msg)}
    />
    <NewUsersList
      bind:self={addUsersDialog}
      {path}
      onerror={(msg: string) => (errorMsg = msg)}
    />
    <NewFiles
      bind:self={addFilesDialog}
      {path}
      onerror={(msg: string) => (errorMsg = msg)}
    />

    <dialog id="logs" bind:this={logDialog}>
      <form>
        <ol reversed>
          {#each logs as log, idx (logs.length - idx)}
            <!-- eslint-disable-next-line svelte/no-at-html-tags -->
            <li>{@html log}</li>
          {/each}
        </ol>
        <menu>
          <button
            type="button"
            command="close"
            commandfor="logs"
            class="cancel"
          >Close</button>
          <span class="spacer"></span>
        </menu>
      </form>
    </dialog>

    <ImportDirectoryDialog
      bind:self={importDirectoryDialog}
      {path}
    />
    <UploadsDialog/>
    <PublishDialog me={whoAmI}/>
    {#if showNotices}
      <NoticesDialog
        onerror={(msg: string) => (errorMsg = msg)}
        onclose={() => showNotices = false}
      />
    {/if}
    <ConfigDialog bind:self={configDialog}/>
    <ErrorDialog bind:error={errorMsg}/>
  </main>
</SessionBoundary>

<style>
  :root {
    color-scheme: light dark;
    font-size: 1.1em;
    --zoom: 0.5;
  }

  :global(body) {
    margin: 0;
  }

  input, button {
    font-size: 1em;
  }

  button.tool {
    margin-inline-start: 0;
    transition: all 0.5s;

    & > span {
      display: inline-block;
      rotate: 0deg;

      &:nth-of-type(odd) {
        translate: 0em 0.25em;
      }
    }
  }

  button[disabled] {
    opacity: 0.5;
    pointer-events: none;
  }

  ul {
    padding: 0;
    list-style: none;
  }

  #actions button, #actions a.button {
    display: block;
    color: inherit;
    background-color: buttonface;
    padding: 0.15rem 0.5rem;
    border: 2px solid transparent;
    border-radius: 0.25rem;
    corner-shape: scoop;
    margin-inline : auto;

    &:hover {
      background-color: #999C;
      border: 2px solid light-dark(#333, #CCC);
    }
  }

  main {
    display: flex;
    min-height: 100dvh;
  }

  .panes {
    display: flex;
    flex-direction: column;
    flex-grow: 1;
  }

  .views {
    display: flex;
    flex-grow: 1;
  }

  .malformed {
    flex-grow: 1;
    margin: 10vh auto;
    text-align: center;
  }

  #hamburger {
    anchor-name: --hamburger;

    & > span {
      transition: rotate 0.5s, translate 0.5s;
      transform-box: fill-box;
      transform-origin: center;

      &:nth-of-type(1) {
        rotate: 180deg;
        translate: -0.2em -0.6em;
      }
      &:nth-of-type(3) {
        rotate: -180deg;
        translate: 0.2em -0.6em;
      }
    }

    :global(body:has(#actions:popover-open) &) {
      & > span {
        &:nth-of-type(1) {
          rotate: 0deg;
          translate: -0.2em 0.75em;
        }
        &:nth-of-type(3) {
          rotate: 0deg;
          translate: 0.2em 0.75em;
        }
      }
    }
  }

  #actions {
    position-anchor: --hamburger;
    white-space: nowrap;
    border-style: dotted;
    margin-inline: 0;

    & ul {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }

    & li {
      display: flex;
      justify-content: center;
    }

    & #bg {
      display: flex;
      justify-content: center;

      & .icon {
        max-width: 1.5em;
      }

      & input[type="color"] {
        flex-grow: 1;
        height: 2em;
      }
    }
  }

  #flag {
    anchor-name: --flag;

    & > span {
      transition: rotate 0.5s, translate 0.5s;
      transform-box: fill-box;
      transform-origin: center;

      &:nth-of-type(2)::after {
        content: '⚐';
      }
      &:nth-of-type(1) {
        rotate: 180deg;
        translate: -0.2em -0.6em;
      }
      &:nth-of-type(3) {
        rotate: -180deg;
        translate: 0.2em -0.6em;
      }
    }

    :global(body:has(#locations:popover-open) &) {
      & > span {
        opacity: 1;

        &:nth-of-type(1) {
          rotate: 0deg;
          translate: -0.2em 0.75em;
        }
        &:nth-of-type(2)::after {
          content: '⚑';
        }
        &:nth-of-type(3) {
          rotate: 0deg;
          translate: 0.2em 0.75em;
        }
      }
    }
  }

  .popover {
    inset: auto;
    top: anchor(bottom);
    right: anchor(right);
    position: absolute;
    margin: 0;
    interpolate-size: allow-keywords;
    padding: 0.25em;
  }

  #locations {
    position-anchor: --flag;
    white-space: nowrap;
    margin-inline: 0;
    border-style:dotted;

    & ul {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }

    & li {
      display: flex;
      justify-content: center;
    }
  }

  .record {
    display: flex;
    gap: 0.25rem;

    & input {
      field-sizing: content;
      min-width: 12ch;
    }
  }

  .search form {
    position: relative;
    display: flex;
    flex-grow: 1;

    & input {
      flex-grow: 1;
      field-sizing: content;
      max-width: min(calc(100dvw - 1ch - 2em - 2ch), auto);

      &::-webkit-search-cancel-button {
        margin-inline-start: 0.5em;
      }
    }
  }

  nav:has(#tools) {
    position: absolute;
    right: 0;
  }

  #tools {
    display: flex;
    margin: 0;

    & button {
      min-width: 4em;
    }
  }

  a {
    text-decoration: none;
  }

  #add-spot input {
    field-sizing: content;
    min-width: 15ch;
    padding: 0.25em 0.5em;
  }

  #logs {
    margin-inline-start: 4rem;

    & form {
      max-height: 90dvh;
      display: flex;
      flex-direction: column;
    }

    & ol {
      overflow-y: scroll;
    }
  }
</style>