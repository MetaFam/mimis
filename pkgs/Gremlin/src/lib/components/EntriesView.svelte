<!--
  @component
  A folder’s entries, as icons or a table, whichever the settings say.
-->
<script lang="ts">
  import type { Action } from 'svelte/action'
  import { fromAction } from 'svelte/attachments'
  import { menuOn, navigateOnClick } from '#lib/clicks.js'
  import { dropGenerator } from '#lib/drops.js'
  import { placeheld } from '#lib/placeheld.js'
  import settings from '#lib/settings.svelte.js'
  import { metricize } from '#lib/size.js'
  import type { Tile } from '#lib/tiles.js'

  let { tiles, source, onerror }: {
    tiles: Array<Tile>
    /** Makes an entry a drag source, if it can be moved. */
    source: Action<HTMLElement, void>
    onerror: (msg: string) => void
  } = $props()

  const linkTo = ({ href, label, at, go, menu }: Tile) => ({
    href, title: label, onclick: navigateOnClick({ target: at, set: go, menu }),
  })

  const picture = ({ src, remote, fallback }: Tile) => (
    src ? placeheld(src, { remote, fallback }) : null
  )

  // Attachments, unlike actions, are redone when a row is reused for another folder’s entry.
  const target = ({ at, drop }: Tile) => (
    drop && fromAction(dropGenerator({ path: () => at, onerror, ...drop }).target)
  )
  const dragging = ({ drag }: Tile) => drag && fromAction(source)
  const dragged = ({ drag }: Tile) => (
    drag && {
      draggable: true, 'data-kind': drag.kind, 'data-id': drag.id, 'data-from': drag.from,
    }
  )
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Tiles’ hrefs are resolved. -->

{#snippet badge({ moved }: Tile)}
  {#if moved}<b class="moved-badge" title="Moved by its owner">⚠</b>{/if}
{/snippet}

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
          {#each tiles as tile (tile.key)}
            <tr
              class:own={tile.own}
              class:moved={tile.moved}
              {...dragged(tile)}
              {...(tile.menu && menuOn(tile.menu))}
              {@attach target(tile)}
              {@attach dragging(tile)}
            >
              <td class="icon">
                <!-- The name’s link, again: hidden from assistive tech & out of the tab order, as it adds nothing. -->
                <a {...linkTo(tile)} aria-hidden="true" tabindex="-1" draggable="false">
                  {#if tile.src}
                    <img {@attach picture(tile)} alt={tile.alt} draggable="false" loading="lazy"/>
                  {:else}
                    <span>{tile.alt}</span>
                  {/if}
                </a>
              </td>
              <td>
                <a {...linkTo(tile)} aria-label={tile.own ? tile.label : undefined}>{tile.name}</a>{@render badge(tile)}
              </td>
              <td class="type">{tile.type ?? 'folder'}</td>
              <td class="count">{tile.choices}</td>
              <td class="count">{tile.childCount}</td>
              <td class="count">{tile.size == null ? '' : metricize(tile.size, { precision: 1 })}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {/if}
  </div>
{:else}
  <ul data-screen="A">
    {#each tiles as tile (tile.key)}
      <li
        class:own={tile.own}
        class:moved={tile.moved}
        {...(tile.menu && menuOn(tile.menu))}
        {@attach target(tile)}
      >
        <a {...linkTo(tile)} aria-label={tile.own ? tile.label : undefined}>
          <img
            alt={tile.alt}
            loading="lazy"
            draggable="false"
            {...dragged(tile)}
            {@attach picture(tile)}
            {@attach dragging(tile)}
          />
          <span class="resource">{tile.name}</span>
          {#if tile.choices > 1}
            <b class="choices" title="{tile.choices} choices">{tile.choices}</b>
          {/if}
          {@render badge(tile)}
        </a>
      </li>
    {/each}
  </ul>
{/if}

<style>
  a {
    color: inherit;

    &:hover {
      color: color-mix(in oklab, currentColor 75%, coral 25%);
    }
  }

  span {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    line-clamp: 3;
    -webkit-line-clamp: 3;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: center;
  }

  .moved-badge {
    color: goldenrod;
    cursor: help;
  }

  .moved > a, tr.moved {
    outline: 1px dashed goldenrod;
  }

  ul {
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
    }

    & img {
      width: calc(var(--zoom, 1) * 15em);
      max-width: 100%;
      height: calc(var(--zoom, 1) * 10em);
      object-fit: contain;
    }

    & span {
      line-clamp: 2;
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

  table {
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

  .hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
</style>
