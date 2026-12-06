<script module lang="ts">
  /**
   * Stands in for `SIWE.svelte`, which needs a wallet. `me` is what a
   * new instance starts with; `signIn`, `signOut`, `fail` & `close`
   * act as the wallet would on the newest instance.
   */
  export const wallet: {
    me: string | null
    mounted: number
    opened: number
    signIn: (address: string) => void
    signOut: () => void
    fail: (message: string) => void
    close: () => void
  } = {
    me: null,
    mounted: 0,
    opened: 0,
    signIn: () => {},
    signOut: () => {},
    fail: () => {},
    close: () => {},
  }
</script>

<script lang="ts">
  import { onDestroy } from 'svelte'

  let {
    me = $bindable<string | null>(null),
    onerror = () => {},
    onclose = () => {},
  }: {
    me?: string | null
    onerror?: (message: string) => void
    onclose?: () => void
  } = $props()

  me = wallet.me
  wallet.mounted++
  // Remembered, as a session would be, for instances mounted after.
  wallet.signIn = (address) => { me = wallet.me = address }
  wallet.signOut = () => { me = wallet.me = null }
  wallet.fail = (message) => onerror(message)
  wallet.close = () => onclose()
  onDestroy(() => { wallet.mounted-- })

  export function open() {
    wallet.opened++
  }
</script>
