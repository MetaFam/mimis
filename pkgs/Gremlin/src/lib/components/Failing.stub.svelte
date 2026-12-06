<script lang="ts">
  import SessionBoundary from './SessionBoundary.svelte'

  let { load }: { load: () => Promise<string> } = $props()
</script>

<SessionBoundary>
  <p class="child">{await load()}</p>
</SessionBoundary>
