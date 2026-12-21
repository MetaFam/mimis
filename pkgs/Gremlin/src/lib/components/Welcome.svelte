<script lang="ts">
  import logo from '#assets/logo.svg'
  import SIWE from '#lib/components/SIWE.svelte'
  import { NO_WALLET } from '#lib/signin.js'

  let {
    compact = false,
    me = $bindable<string | null>(null),
    onsignedin = () => {},
  }: {
    compact?: boolean
    me?: string | null
    onsignedin?: (address: string) => void
  } = $props()

  let siwe = $state<ReturnType<typeof SIWE>>()
  let waiting = $state(false)
  let note = $state('')
  let told = false

  $effect(() => {
    if(me && !told) {
      told = true
      waiting = false
      note = ''
      onsignedin(me)
    }
  })

  const signIn = () => {
    waiting = true
    note = 'Waiting for your wallet…'
    siwe?.open()
  }
  const failed = (message: string) => {
    waiting = false
    note = message
  }
  const closed = () => {
    waiting = false
    note = ''
  }
</script>

<section class="welcome" class:compact>
  {#if !compact}
    <h1><img src={logo} alt=""/>Mïmis</h1>
  {/if}
  <div class="explanation">
    {#if compact}
      <p>Mïmis is a public, peer-to-peer file collaboration graph. Sign in with an Ethereum wallet to add to it.</p>
    {:else}
      <p>Mïmis is a public, peer-to-peer file collaboration graph. Its files live in IPFS, & anyone can arrange, rank & build on what others have shared, in a tree of their own.</p>
      <p>Everything here is public. Each change you publish is signed with your Ethereum account, so others can see it’s yours & that it hasn’t been altered.</p>
      <p>To take part, sign in with a wallet. Signing in costs nothing & sends no transaction: your wallet only signs a message saying it’s you.</p>
    {/if}
  </div>
  <div class="sign-in">
    <button onclick={signIn} disabled={waiting}>Sign in with a wallet</button>
    <p role="status">
      {#if note === NO_WALLET}Signing in needs <a href="https://ethereum.org/wallets/find-wallet/" target="_blank" rel="noopener">a wallet</a>: a browser extension or, where offered, a phone wallet app.{:else}{note}{/if}
    </p>
  </div>
  <SIWE bind:this={siwe} bind:me button={false} onerror={failed} onclose={closed}/>
</section>

<style>
  .welcome {
    max-width: 40rem;
    margin: 10vh auto;
    padding: 1.5em 2em;
    border-radius: 0.5em;
    background-color: light-dark(#f4f4f4, #222);
  }
  h1 {
    display: flex;
    align-items: center;
    gap: 0.5em;
    margin-block-start: 0;

    & img {
      height: 1.5em;
    }
  }
  .explanation p {
    line-height: 1.5;
  }
  .sign-in {
    display: flex;
    align-items: center;
    gap: 1em;

    & button {
      padding: 0.5em 1em;
      font-size: 1.1em;
    }
    & [role="status"] {
      margin: 0;
    }
  }
  .compact {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1em;
    max-width: none;
    margin: 0 0 0.5em;
    padding: 0.25em 1em;

    & .explanation {
      flex: 1;
    }
  }
</style>
