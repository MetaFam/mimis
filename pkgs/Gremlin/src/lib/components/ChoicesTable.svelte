<script lang="ts">
  import { place, ranking } from '#lib/remotes/ranking.remote.js'
  import { listing, type Content } from '#lib/remotes/listing.remote.js'
  import { messageOf } from '#lib/errors.js'
  import { addFiles } from '#lib/ipfs.js'
  import { begin } from '#lib/uploads.svelte.js'
  import { menuOn, navigateOnClick } from '#lib/clicks.js'
  import { RANK_DRAG } from '#lib/drops.js'
  import { toHTTP } from '#lib/gateway.js'
  import { metricize } from '#lib/size.js'
  import { placeheld } from '#lib/placeheld.js'
  import type { Reference } from '#lib/links.js'

  let {
    path,
    contents,
    href,
    open,
    menu,
    published = null,
    onerror = () => {},
  }: {
    path: Array<string>
    /** The listing’s Contents, shown until, or if, ranking can’t be had. */
    contents: Array<Content>
    /** The address of a Content’s own view. */
    href: (content: Content) => string
    /** Shows a Content on its own. */
    open: (content: Content) => void
    /** Opens a Content’s menu. */
    menu?: (evt: MouseEvent, content: Content) => void
    /** A published Spot’s Contents, which can’t be ranked or added to. */
    published?: Reference | null
    onerror?: (msg: string) => void
  } = $props()

  type Row = Content & { own?: boolean }

  let busy = $state(false)
  /** The row a drag is over: the place a row would take, or the Content a file would version. */
  let over = $state<number | null>(null)

  async function move(content: Row['id'], index: number) {
    busy = true
    try {
      await place({ path, content, index })
    } catch(err) {
      onerror(messageOf(err))
    } finally {
      busy = false
    }
  }

  /** Each file becomes a new Content of this Spot, ranked last (FR-017). */
  async function addAlternatives(files: Array<File>) {
    if(files.length === 0) return
    busy = true
    try {
      await addFiles({ path, files, alternative: true, onto: true })
      ranking({ path }).refresh()
      listing({ path }).refresh()
    } catch(err) {
      onerror(messageOf(err))
    } finally {
      busy = false
    }
  }

  /**
   * A file dropped on a row is a new version of its Content. The items
   * are read before any `await`, since the browser empties them after.
   */
  async function addVersion(row: Row, items: Array<DataTransferItem>) {
    const dropped = items.filter(({ kind }) => kind === 'file')
    const file = dropped.length === 1 ? dropped[0].getAsFile() : null
    if(!file || dropped[0].webkitGetAsEntry()?.isDirectory) {
      onerror('Drop one file on a Content to add a version of it.')
      return
    }
    busy = true
    try {
      const drop = begin(path)
      const item = drop.found(file.name)
      drop.reading = false
      await item.run(() => (
        addFiles({ path, files: [file], onto: true, content: row.uuid })
      ))
      drop.settle()
      ranking({ path }).refresh()
      listing({ path }).refresh()
    } catch(err) {
      onerror(messageOf(err))
    } finally {
      busy = false
    }
  }
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Its hrefs arrive resolved, with the view’s query after them. -->

{#snippet table(rows: Array<Row>, ranked: boolean)}
  <table class="choices">
    <caption>Choices, best first</caption>
    <thead>
      <tr>
        <th scope="col">#</th>
        <th scope="col">Preview</th>
        <th scope="col">Type</th>
        <th scope="col">Size</th>
        <th scope="col">Versions</th>
        {#if ranked}
          <th scope="col">Layer</th>
          <th scope="col"><span class="hidden">Move</span></th>
        {/if}
      </tr>
    </thead>
    <tbody>
      {#each rows as row, index (row.id)}
        {@const { id, cid, type, size, versions, own } = row}
        {@const opening = navigateOnClick({
          target: path,
          set: () => open(row),
          ...(menu ? { menu: (evt: MouseEvent) => menu(evt, row) } : {}),
        })}
        <!--
          A row dropped on another takes its place, & a file dropped on
          one is a version of its Content. Files dropped below the rows
          fall through to the page, which adds them as new Contents.
        -->
        <tr
          draggable={ranked && !busy}
          class:over={over === index}
          ondragstart={(evt) => {
            evt.dataTransfer?.setData(RANK_DRAG, String(id))
            if(evt.dataTransfer) evt.dataTransfer.effectAllowed = 'move'
          }}
          ondragover={(evt) => {
            if(published) return
            const types = evt.dataTransfer?.types ?? []
            if(!(ranked && types.includes(RANK_DRAG)) && !types.includes('Files')) return
            evt.preventDefault()
            over = index
          }}
          ondragleave={() => {
            if(over === index) over = null
          }}
          ondragend={() => over = null}
          {...(menu ? menuOn((evt) => menu(evt, row)) : {})}
          ondrop={(evt) => {
            if(published) return
            over = null
            if(evt.dataTransfer?.types.includes('Files')) {
              evt.preventDefault()
              evt.stopPropagation()
              addVersion(row, [...evt.dataTransfer.items])
              return
            }
            const dragged = evt.dataTransfer?.getData(RANK_DRAG)
            if(!ranked || !dragged) return
            evt.preventDefault()
            evt.stopPropagation()
            const what = rows.find((row) => String(row.id) === dragged)
            if(what && what.id !== id) move(what.id, index)
          }}
        >
          <td class="rank">{index + 1}</td>
          <td class="preview"><a href={href(row)} onclick={opening} draggable="false">
            {#if type.startsWith('image/')}
              <img {@attach placeheld(toHTTP({ cid }))} alt="" draggable="false"/>
            {:else}
              View
            {/if}
          </a></td>
          <td class="type"><a href={href(row)} onclick={opening} draggable="false">{type}</a></td>
          <td class="size">{metricize(size, { precision: 1 })}</td>
          <td class="versions">{versions}</td>
          {#if ranked}
            <td class="owner">{own ? 'yours' : 'mounted'}</td>
            <td class="move">
              <button
                title="Move up"
                disabled={busy || index === 0}
                onclick={() => move(id, index - 1)}
              >↑</button>
              <button
                title="Move down"
                disabled={busy || index === rows.length - 1}
                onclick={() => move(id, index + 1)}
              >↓</button>
            </td>
          {/if}
        </tr>
      {/each}
    </tbody>
  </table>
{/snippet}

<section class="alternatives">
  {#if published}
    {@render table(contents, false)}
  {:else}
    <!--
      Awaited in the template, not by `{#await}`: inside the page’s own
      awaits, `{#await}` trips Svelte’s “Batch has scheduled effects”
      invariant as it loads, & then never redraws a refreshed ranking.
    -->
    <svelte:boundary>
      {@render table(await ranking({ path }), true)}
      {#snippet pending()}
        {@render table(contents, false)}
      {/snippet}
      {#snippet failed(err)}
        {@render table(contents, false)}
        <p class="note">{messageOf(err)}</p>
      {/snippet}
    </svelte:boundary>
    {@render adding()}
  {/if}
</section>

{#snippet adding()}
  <label>
    Add an alternative…
    <input
      type="file"
      multiple
      disabled={busy}
      onchange={(evt) => {
        const files = [...(evt.currentTarget.files ?? [])]
        evt.currentTarget.value = ''
        addAlternatives(files)
      }}
    />
  </label>
{/snippet}

<style>
  .alternatives {
    width: 100%;
    padding: 0.5em;

    & table {
      width: 100%;
      border-collapse: collapse;
    }

    & caption {
      text-align: start;
      font-weight: bold;
    }

    & th, & td {
      padding: 0.25em 0.5em;
      text-align: start;
      border-bottom: 1px solid #9994;
    }

    & tr[draggable="true"] {
      cursor: grab;
    }

    & tr.over {
      outline: 2px dashed currentColor;
    }

    & .rank, & .size, & .versions {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }

    & img {
      height: 3em;
      width: 3em;
      object-fit: contain;
    }

    & .owner, & .note {
      font-size: 0.75em;
      opacity: 0.75;
    }

    & .hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }
</style>
