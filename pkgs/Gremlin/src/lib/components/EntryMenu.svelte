<!--
  @component
  The menu of an entry of the folder at `path`, opened where `open()` is told it was asked for.
-->
<script lang="ts">
  import NoticesDialog from './NoticesDialog.svelte'
  import RenameDialog from './RenameDialog.svelte'
  import { messageOf } from '#lib/errors.js'
  import { deleteSpot } from '#lib/remotes/deleteSpot.remote.js'
  import { listing } from '#lib/remotes/listing.remote.js'
  import settings from '#lib/settings.svelte.js'
  import type { MenuTarget, Place } from '#lib/tiles.js'
  import { CONTENTS } from '#lib/views.js'

  let { path, me, go, onerror }: {
    path: Array<string>
    /** The signed-in user’s address. */
    me: string | null
    go: Place['go']
    onerror: (msg: string) => void
  } = $props()

  const uid = $props.id()
  let menu = $state<HTMLElement>()
  /** Where the menu was asked for, which it’s anchored to. */
  let point = $state<HTMLElement>()
  let entry = $state.raw<MenuTarget>({ target: [] })
  let renaming = $state<string | null>(null)
  let resolving = $state<string | null>(null)

  export function open(evt: MouseEvent, next: MenuTarget) {
    evt.preventDefault()
    evt.stopPropagation()
    entry = next
    // The menu flips to fit around an anchor, so the point becomes one.
    const placed = CSS.supports('position-anchor', '--a') ? point! : menu!
    placed.style.left = `${evt.clientX}px`
    placed.style.top = `${evt.clientY}px`
    menu!.showPopover()
  }

  /** Closes the menu, & does what was chosen from it. */
  const choose = (act: () => void) => () => {
    menu!.hidePopover()
    act()
  }

  /**
   * The code rides in the folder URI’s query because that is the
   * only part of the URL a web extension can read; it is spent
   * for a token & dropped the moment the editor starts.
   */
  async function editInVSCode() {
    const { target } = entry
    const editor = settings.editorURL.replace(/\/+$/, '')
    // Claimed while the click is still live, so fetching the code
    // below doesn’t cost us the popup.
    const opened = window.open('', '_blank')

    let code: string | null = null
    try {
      const res = await fetch('/api/auth/code')
      if(res.ok) ({ code } = await res.json() as { code: string })
    } catch { /* unpaired: “Mïmis: Set Token” still works */ }

    const folder = (
      `mimis:/${target.join('/')}${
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

  /** Takes an entry out of this folder, once confirmed. */
  async function remove({ name, id, from }: NonNullable<MenuTarget['link']>) {
    if(!confirm(`Delete “${name}” from /${path.join('/')}?`)) return
    try {
      await deleteSpot({ what: Number(id), from: Number(from), name })
      listing({ path }).refresh()
    } catch(err) {
      onerror(messageOf(err))
    }
  }
</script>

<span class="menu-at" aria-hidden="true" bind:this={point} style:anchor-name="--menu-at-{uid}"></span>
<menu class="context" popover bind:this={menu} style:position-anchor="--menu-at-{uid}">
  <li><button onclick={choose(editInVSCode)}>
    Edit /{entry.target.join('/')} in VS Code
  </button></li>
  {#if entry.contents}
    <li><button onclick={choose(() => go(entry.target, CONTENTS))}>Contents</button></li>
  {/if}
  {#if entry.content}
    {@const { uuid } = entry.content}
    <li><button onclick={choose(() => go(entry.target, { screen: 'versions', content: uuid }))}>
      Versions
    </button></li>
  {/if}
  {#if entry.link}
    {@const { link } = entry}
    {#if me}
      <li><button onclick={choose(() => renaming = link.name)}>Rename “{link.name}”…</button></li>
    {/if}
    {#if me && link.moved}
      <li><button onclick={choose(() => resolving = link.moved!)}>Resolve move…</button></li>
    {/if}
    <li><button onclick={choose(() => remove(link))}>Delete “{link.name}”</button></li>
  {/if}
</menu>
{#if resolving != null}
  <NoticesDialog focus={resolving} {onerror} onclose={() => resolving = null}/>
{/if}
{#if renaming != null}
  <RenameDialog {path} name={renaming} {onerror} onclose={() => renaming = null}/>
{/if}

<style>
  /* Too short a window for either side: pinned to its top. */
  @position-try --pinned-block {
    top: 0;
    bottom: auto;
  }

  .menu-at {
    position: fixed;
    width: 0;
    height: 0;
    pointer-events: none;
  }

  .context {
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
  }

  button {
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
</style>
