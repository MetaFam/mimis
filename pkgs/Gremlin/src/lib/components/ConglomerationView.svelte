<!--
  @component
  A folder of everything an author has published, with a row for each device’s version of each file.
-->
<script lang="ts">
  import Elsewhere from './Elsewhere.svelte'
  import { addressOf } from '#lib/address.js'
  import type { Reference } from '#lib/links.js'
  import type { Conglomeration } from '#lib/remotes/published.remote.js'
  import { stampOf } from '#lib/stamp.js'
  import { SPOTS } from '#lib/views.js'

  let { path, published, result }: {
    path: Array<string>
    published: Reference | null
    result: Conglomeration
  } = $props()

  const author = $derived({ ...published, device: undefined })
  const folders = $derived(result.children.filter(({ contents }) => contents.length === 0))
  const files = $derived([
    ...result.contents.map((content) => ({ name: path.at(-1) ?? '⨷', at: path, content })),
    ...result.children.flatMap(({ name, contents }) => (
      contents.map((content) => ({ name, at: [...path, name], content }))
    )),
  ])

  /** The time `device`’s latest Update says it was made. */
  const timeOf = (device: string) => (
    result.devices.find((each) => each.device === device)?.at
  )
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- addressOf() resolves them. -->

<div class="conglomeration" data-screen="A">
  {#if result.unknown}
    <p role="status" class="note">
      This address has no device {result.unknown}; showing everything it has published here.
    </p>
  {/if}
  {#if folders.length > 0}
    <ul class="folders">
      {#each folders as { name } (name)}
        <li><a href={addressOf([...path, name], SPOTS, author)}>{name}/</a></li>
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
        {#each files as { name, at, content: { uuid, type, device } } (`${device} ${uuid}`)}
          {@const when = timeOf(device)}
          <tr>
            <td><a
              href={addressOf(at, { screen: 'content', content: uuid }, { ...author, device })}
            >{name}</a></td>
            <td class="type">{type}</td>
            <td class="device" title={device}>{device.slice(0, 8)}</td>
            <td><time datetime={when}>{when ? stampOf(when) : ''}</time></td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}
  <Elsewhere mounts={result.mounts} unresolved={result.unresolved}/>
</div>

<style>
  .conglomeration {
    width: 100%;
    padding: 0.5em 1em;
  }

  a {
    color: inherit;

    &:hover {
      color: color-mix(in oklab, currentColor 75%, coral 25%);
    }
  }

  .folders {
    display: flex;
    flex-wrap: wrap;
    gap: 1em;
    padding: 0;
    list-style: none;
  }

  .files {
    width: 100%;
    border-collapse: collapse;

    & th, & td {
      padding: 0.25em 0.5em;
      text-align: start;
      border-bottom: 1px solid #9994;
    }
  }

  .device {
    font-family: monospace;
  }
</style>
