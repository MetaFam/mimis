<!--
  @component
  What a published folder takes from other trees: the layers mounted on it, & what couldn’t be found.
-->
<script lang="ts">
  import type { PublishedListing } from '#lib/remotes/published.remote.js'

  type From<T> = T & { creator?: string | null, device?: string }

  let { mounts, unresolved }: {
    mounts: Array<From<PublishedListing['mounts'][number]>>
    unresolved: Array<From<PublishedListing['unresolved'][number]>>
  } = $props()
</script>

{#snippet on(device?: string)}
  {#if device}
    <span title={device}> on {device.slice(0, 8)}</span>
  {/if}
{/snippet}

{#if mounts.length > 0 || unresolved.length > 0}
  <section class="elsewhere">
    {#if mounts.length > 0}
      <h2>Mounted from other trees</h2>
      <ul class="mounts">
        {#each mounts as { name, target, creator, device } (`${device} ${name} ${target}`)}
          <li>{name ?? 'A layer'}, from {creator ?? 'this author'}{@render on(device)}</li>
        {/each}
      </ul>
    {/if}
    {#if unresolved.length > 0}
      <h2>Not found in their creators’ published trees</h2>
      <ul class="unresolved">
        {#each unresolved as { uuid, type, creator, device } (`${device} ${uuid}`)}
          <li>A {type} of {creator ?? 'this author'}’s{@render on(device)}</li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<style>
  .elsewhere {
    padding: 0.5em 1em;
  }

  h2 {
    font-size: 1em;
  }

  span {
    display: block;
    font-family: monospace;
    text-align: center;
  }
</style>
