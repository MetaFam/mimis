<script lang="ts">
  import type { Snippet } from 'svelte'
  import { isHttpError } from '@sveltejs/kit'
  import { refreshAll } from '$app/navigation'
  import Welcome from '#lib/components/Welcome.svelte'

  let { children }: { children: Snippet } = $props()

  // SvelteKit passes what a boundary catches through `handleError`
  // first, so it arrives as an `App.Error`, `{ status, message }`, not
  // as the `HttpError` that was thrown.
  const statusOf = (error: unknown) => (
    isHttpError(error) ? error.status : (error as Partial<App.Error> | null)?.status
  )
  const messageOf = (error: unknown) => (
    isHttpError(error) ? error.body.message : (error as Error | null)?.message ?? String(error)
  )
</script>

<!--
  Only a 401 is the visitor’s to fix, by signing in, so only it becomes
  the welcome view; anything else is shown as the error it is.
-->
<svelte:boundary>
  {@render children()}
  {#snippet failed(error, reset)}
    {#if statusOf(error) === 401}
      <Welcome onsignedin={async () => { await refreshAll(); reset() }}/>
    {:else}
      <h1>{messageOf(error)}</h1>
    {/if}
  {/snippet}
</svelte:boundary>
