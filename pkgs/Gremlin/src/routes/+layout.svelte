<script lang="ts">
	import { browser } from '$app/env'
	import favicon from '#assets/logo.svg'
	import WalletPicker from '#lib/components/WalletPicker.svelte'
	import './app.css'

	let { children } = $props()
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{@render children()}

{#if browser}
	<WalletPicker/>
{/if}
