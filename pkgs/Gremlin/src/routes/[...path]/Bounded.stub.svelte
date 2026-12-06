<script lang="ts">
  import { isHttpError } from '@sveltejs/kit'
  import Page from './+page.svelte'
</script>

<!--
  As SvelteKit renders a route: inside a boundary that shows
  `+error.svelte` for anything the page lets through.
-->
<svelte:boundary>
  <Page/>
  {#snippet failed(error)}
    <h1 class="route-error">{isHttpError(error) ? error.body.message : (error as Error).message}</h1>
  {/snippet}
</svelte:boundary>
