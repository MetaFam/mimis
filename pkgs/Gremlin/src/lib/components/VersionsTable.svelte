<script lang="ts">
  import { isHttpError } from '@sveltejs/kit'
  import type { Content } from '#lib/remotes/listing.remote.js'
  import { versions, type Version } from '#lib/remotes/versions.remote.js'
  import { publishedVersions } from '#lib/remotes/published.remote.js'
  import type { Published } from '#lib/links.js'
  import { navigateOnClick } from '#lib'
  import { sizeOf } from '#lib/size.js'

  let {
    path,
    content,
    href,
    open,
    published = null,
    onerror = () => {},
  }: {
    path: Array<string>
    content: Content
    /** The address of a version’s own view. */
    href: (version: Version) => string
    /** Shows a version on its own. */
    open: (version: Version) => void
    /** A version of one device’s published tree. */
    published?: Published | null
    onerror?: (msg: string) => void
  } = $props()

  let rows = $state<Array<Version>>([])

  $effect(() => {
    (
      published
      ? publishedVersions({ ...published, device: published.device!, path, content: content.uuid })
      : versions({ path, content: content.uuid })
    )
    .then((found) => rows = found)
    .catch((err) => (
      onerror(isHttpError(err) ? err.body.message : (err as Error).message)
    ))
  })
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -- Its hrefs arrive resolved, with the view’s query after them. -->

<section class="versions" data-screen="E">
  <table>
    <caption>Versions, newest first</caption>
    <thead>
      <tr>
        <th scope="col">Saved</th>
        <th scope="col">By</th>
        <th scope="col">Size</th>
        <th scope="col">State</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as version (version.cid)}
        <tr class:current={version.current}>
          <td>
            <a
              href={href(version)}
              onclick={navigateOnClick({
                target: path, set: () => open(version),
              })}
            >{#if version.createdAt}<time datetime={version.createdAt}>
              {
                new Date(version.createdAt)
                .toLocaleString('sv-SE')
                .replace(/-/g, '/').replace(' ', '@')
              }
            </time>{:else}<code title={version.cid}>…{version.cid.slice(-8)}</code>{/if}</a>
            {#if version.current}<b class="mark"> current</b>{/if}
          </td>
          <td class="authors">{version.authors.join(', ')}</td>
          <td class="size">{sizeOf(version.size)}</td>
          <td class="state">
            {version.published ? 'published' : 'unpublished'}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</section>

<style>
  .versions {
    width: 100%;
    max-height: 80dvh;
    overflow: auto;
    padding: 0.5em;
  }

  table {
    width: 100%;
    border-collapse: collapse;
  }

  caption {
    text-align: start;
    font-weight: bold;
  }

  th, td {
    padding: 0.25em 0.5em;
    text-align: start;
    border-bottom: 1px solid #9994;
  }

  .size {
    text-align: end;
    font-variant-numeric: tabular-nums;
  }

  .authors {
    font-family: monospace;
    overflow-wrap: anywhere;
  }

  .mark, .state {
    font-size: 0.75em;
    opacity: 0.75;
  }

  tr.current {
    font-weight: bold;
  }
</style>
