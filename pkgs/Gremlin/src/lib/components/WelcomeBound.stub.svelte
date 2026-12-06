<script lang="ts">
  import Welcome from './Welcome.svelte'

  let { onsignedin }: { onsignedin: (address: string) => void } = $props()
  let me = $state<string | null>(null)
</script>

<Welcome bind:me {onsignedin}/>
<output>{me}</output>
