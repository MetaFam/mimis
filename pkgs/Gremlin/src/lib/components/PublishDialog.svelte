<script lang="ts">
  import { isHttpError } from '@sveltejs/kit'
  import { untrack } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import { CID } from 'multiformats/cid'
  import FoldingList from './FoldingList.svelte'
  import { toHTTP } from '#lib'
  import { comparePaths } from '#lib/names.js'
  import { below, FOLD_OVER, nest, type Row } from '#lib/pendingTree.js'
  import { blocksOn, putAll } from '#lib/blockStore.js'
  import { getIPFS } from '#lib/ipfs.js'
  import { mirror } from '#lib/mirror.js'
  import settings from '#lib/settings.svelte.js'
  import { encodeUpdate, signedUpdate } from '#lib/updates.js'
  import { pending, type PendingSpot } from '#lib/remotes/pending.remote.js'
  import { stage } from '#lib/remotes/stage.remote.js'
  import { preparePublish } from '#lib/remotes/preparePublish.remote.js'
  import { commitPublish } from '#lib/remotes/commitPublish.remote.js'
  import { noteFor } from '#lib/signin.js'
  import { AccountChanged, wallet } from '#lib/wallet/wallet.svelte.js'
  import spinner from '#assets/spinner.svg'

  let { me = null }: { me?: string | null } = $props()

  type Id = PendingSpot['id']
  type Included = Array<{ path: Array<string>, reason: string }>
  type Status =
    | { kind: 'idle' }
    | { kind: 'message', text: string }
    | { kind: 'waiting', included: Included }

  let dialog = $state<HTMLDialogElement>()
  /** Shows the last Update published, in place of the list. */
  let published = $state<HTMLDialogElement>()
  let receipt = $state<{ cid: string, sequence: number, comment: string }>()
  /** Every pending Spot, staged or not, in path order. */
  let spots = $state.raw<Array<PendingSpot>>()
  let failed = $state<string>()
  /** Each Spot’s `staged` when `spots` was last read: what Cancel puts back. */
  let start = new Map<Id, boolean>()
  /** Spots with changes waiting to be saved, by how many. */
  const saving = new SvelteMap<Id, number>()
  let queue = Promise.resolve()
  let shown = false
  let comment = $state('')
  let busy = $state(false)
  let status = $state<Status>({ kind: 'idle' })
  /** Rows the user folded or unfolded, by path. */
  let folds = $state<Record<string, boolean>>({})
  const keyOf = ({ path }: Row) => JSON.stringify(path)
  const folded = (row: Row) => folds[keyOf(row)] ?? row.pending > FOLD_OVER
  const toggle = (row: Row) => {
    folds[keyOf(row)] = !folded(row)
  }
  const walletAddress = $derived(wallet.connection?.address ?? null)
  const ready = $derived(!!me && !!walletAddress)
  const rows = $derived(spots ? nest(spots) : [])
  const staged = $derived(spots?.filter(({ staged }) => staged) ?? [])
  const unstaged = $derived(spots?.filter(({ staged }) => !staged) ?? [])
  const settled = $derived(!busy && saving.size === 0)
  const canPublish = $derived(ready && settled && staged.length > 0)

  const mismatch = (address: string) => (
    say(`Your wallet is connected as ${address}, but you’re signed in as ${me}.`)
  )
  const label = (path: Array<string>) => (
    path.length === 0 ? '/' : `${path.join('/')}/`
  )
  const say = (text: string): Status => ({ kind: 'message', text })

  let unconnected = $state('')
  const connect = async () => {
    unconnected = ''
    try {
      await wallet.connect()
    } catch(err) {
      console.error({ 'Connect Error': err })
      unconnected = noteFor(err, 'Connecting failed')
    }
  }
  const why: Record<string, string> = {
    connect: 'to connect', new: 'new', move: 'moved',
  }
  const messageOf = (err: unknown) => (
    isHttpError(err) ? err.body.message : (err as Error).message
  )

  // A wallet may connect while the dialog is open.
  $effect(() => {
    if(ready && shown) untrack(load)
  })

  function load() {
    folds = {}
    spots = undefined
    failed = undefined
    if(!ready) return
    // `pending()` answers from the cache, as it stood when the dialog
    // last opened, & the tree may have changed since.
    const fresh = pending()
    void fresh.refresh()
    void list(fresh)
  }

  async function list(query: ReturnType<typeof pending>) {
    try {
      const { staged, unstaged } = await query
      spots = [...staged, ...unstaged].sort((a, b) => comparePaths(a.path, b.path))
      start = new Map(spots.map(({ id, staged }) => [id, staged]))
    } catch(err) {
      failed = messageOf(err)
    }
  }

  /**
   * Shows `toStage` & `toUnstage` saving at once, then saves whichever
   * of them still need it once the changes asked for before are done.
   * Whether it saved.
   */
  function change(toStage: Array<PendingSpot>, toUnstage: Array<PendingSpot>) {
    const asked = new Map<Id, boolean>([
      ...toStage.map(({ id }) => [id, true] as const),
      ...toUnstage.map(({ id }) => [id, false] as const),
    ])
    for(const id of asked.keys()) saving.set(id, (saving.get(id) ?? 0) + 1)
    // One at a time: `stage` transactions running at once contend for
    // JanusGraph’s locks.
    const step = queue.then(async () => {
      const needed = new Map(spots!.flatMap(({ id, staged }) => (
        asked.has(id) && asked.get(id) !== staged ? [[id, !staged] as const] : []
      )))
      const ids = (to: boolean) => [...needed].filter(([, wanted]) => wanted === to).map(([id]) => id)
      try {
        if(needed.size > 0) {
          await stage({ stage: ids(true), unstage: ids(false) })
          spots = spots!.map((spot) => (
            needed.has(spot.id) ? { ...spot, staged: needed.get(spot.id)! } : spot
          ))
        }
        return true
      } catch(err) {
        status = say(messageOf(err))
        return false
      } finally {
        for(const id of asked.keys()) {
          const left = saving.get(id)! - 1
          if(left === 0) saving.delete(id)
          else saving.set(id, left)
        }
      }
    })
    queue = step.then(() => {})
    return step
  }

  function onstage(spot: PendingSpot, cascade: boolean) {
    const to = !spot.staged
    const covered = [spot, ...(cascade ? below(spots!, spot.path) : [])].filter((each) => (
      each.staged !== to || saving.has(each.id)
    ))
    void (to ? change(covered, []) : change([], covered))
  }

  async function cancel() {
    busy = true
    try {
      await queue
      const back = spots?.filter(({ id, staged }) => start.has(id) && start.get(id) !== staged) ?? []
      const undone = back.length === 0 || await change(
        back.filter(({ staged }) => !staged),
        back.filter(({ staged }) => staged),
      )
      if(undone) dialog!.close()
    } finally {
      busy = false
    }
  }

  async function publish() {
    busy = true
    try {
      if(!walletAddress) return
      if(walletAddress.toLowerCase() !== me?.toLowerCase()) {
        status = mismatch(walletAddress)
        return
      }
      const said = comment || undefined
      const prepared = await preparePublish(said ? { comment: said } : {})
      if(prepared.nothing) {
        status = say('Nothing is staged to publish.')
        return
      }
      // Where the server has no Kubo, the publisher’s own stores every
      // block, & the Update too before it’s committed, so the server
      // never records one that nothing holds.
      const { store } = prepared
      const own = store ? blocksOn(getIPFS(), { timeout: settings.ipfsTimeout }) : null
      const stored = async (put: () => Promise<unknown>) => {
        try {
          await put()
          return true
        } catch(err) {
          status = say(`Storing the changes on your IPFS node at ${settings.ipfsAPI} failed: ${messageOf(err)}`)
          return false
        }
      }
      if(own && !await stored(() => putAll(own, store!.blocks.map((bytes) => ({ bytes }))))) return
      status = { kind: 'waiting', included: prepared.included }
      const { typedData } = prepared
      let signature: string
      try {
        signature = await wallet.signTypedData({
          ...typedData,
          message: {
            ...typedData.message,
            sequence: BigInt(typedData.message.sequence),
          },
        })
      } catch(err) {
        status = (
          err instanceof AccountChanged
            ? mismatch(err.address)
            : say('Publish cancelled. Your changes are still pending.')
        )
        return
      }
      if(own) {
        const update = signedUpdate({ ...typedData.message, signature, createdAt: store!.createdAt, comment: said })
        if(!await stored(async () => own.put((await encodeUpdate(update)).bytes))) return
      }
      const { cid, sequence, device } = (
        await commitPublish({ plan: prepared.plan, signature })
      )
      receipt = { cid, sequence, comment: said ?? '' }
      comment = ''
      status = { kind: 'idle' }
      dialog!.close()
      published!.showModal()
      if(settings.useKubo || own) {
        void mirror({
          ipfs: getIPFS(), cid: CID.parse(cid), author: typedData.message.author, device, sequence,
        })
      }
    } catch(err) {
      status = say(messageOf(err))
    } finally {
      busy = false
    }
  }
</script>

<dialog
  id="publish"
  bind:this={dialog}
  ontoggle={(evt) => {
    shown = (evt as ToggleEvent).newState === 'open'
    if(shown) load()
  }}
>
  <h2>Publish</h2>
  {#if ready}
    {#if failed}
      <p>{failed}</p>
    {:else if !spots}
      <img src={spinner} alt="Loading…"/>
    {:else}
      {@render actions('top')}
      <FoldingList
        {rows}
        {folded}
        ontoggle={toggle}
        {onstage}
        saving={({ id }) => saving.has(id)}
      />
      <form onsubmit={(evt) => {
        evt.preventDefault()
        if(canPublish) void publish()
      }}>
        <label>
          Comment (optional, unsigned)
          <input name="comment" bind:value={comment}/>
        </label>
        {@render actions('bottom')}
      </form>
    {/if}
  {/if}
  <output aria-live="polite">
    {#if !ready}
      {unconnected || 'Connect a wallet to publish.'}
    {:else if status.kind === 'message'}
      {status.text}
    {:else if status.kind === 'waiting'}
      {#if status.included.length > 0}
        <p>Also included so the staged Spots stay connected:</p>
        <ul>
          {#each status.included as { path, reason } (path.join('/'))}
            <li>{label(path)} <span>{why[reason]}</span></li>
          {/each}
        </ul>
      {/if}
      <p>Waiting for your wallet…</p>
    {/if}
  </output>
  {#if !walletAddress}
    <button type="button" onclick={connect}>Connect</button>
  {/if}
  <button type="button" class="close" aria-label="Close dialog" command="close" commandfor="publish">✘</button>
</dialog>

<dialog id="published" bind:this={published}>
  {#if receipt}
    <h2>Published Update {receipt.sequence}</h2>
    {#if receipt.comment}
      <blockquote>{receipt.comment}</blockquote>
    {/if}
    <p>
      <a
        href={toHTTP({ cid: receipt.cid })}
        rel="external"
        target="_blank"
      >{receipt.cid}</a>
    </p>
  {/if}
  <button type="button" class="close" aria-label="Close dialog" command="close" commandfor="published">✘</button>
</dialog>

<!--
  In the markup, the action first & the dismiss button last, as in every
  dialog; the grid places them: Cancel · Select All · Unselect All ·
  Publish on one row, or two rows where that won’t fit.
-->
{#snippet actions(at: 'top' | 'bottom')}
  <div class="bar">
    <menu class="actions {at}">
      <button type="button" class="add" disabled={!canPublish} onclick={publish}>Publish</button>
      <button
        type="button"
        class="unselect"
        disabled={!settled || staged.length === 0}
        onclick={() => change([], staged)}
      >Unselect All</button>
      <button
        type="button"
        class="select"
        disabled={!settled || unstaged.length === 0}
        onclick={() => change(unstaged, [])}
      >Select All</button>
      <button type="button" class="cancel" disabled={busy} onclick={cancel}>Cancel</button>
    </menu>
  </div>
{/snippet}

<style>
  h2 {
    margin: 0;
  }

  #publish {
    max-height: 90dvh;
    overflow-y: auto;
    /* Wide enough for the four buttons on one row, where there’s room:
       no wider than the browser’s own `max-width` for a modal dialog,
       as `min-width` wins over it. */
    min-width: min(100% - 2em - 6px, max(33dvw, 30em));
  }

  li {
    display: flex;
    justify-content: space-between;
    gap: 1ch;
  }

  img {
    width: 2em;
  }

  /* A CID is one long word. */
  #published a {
    overflow-wrap: anywhere;
  }

  /* The bar’s own width picks the layout, not the screen’s. */
  .bar {
    container-type: inline-size;
    margin-block: 1rem;
  }

  /* Two rows by default, Cancel & Publish at the list’s outer ends. */
  menu.actions {
    display: grid;
    grid-template-columns: 1fr auto auto;
    grid-template-areas:
      ". cancel publish"
      ". select unselect";
    gap: 0.5em;
    margin: 0;
    padding: 0;

    &.bottom {
      grid-template-areas:
        ". select unselect"
        ". cancel publish";
    }

    & > .add { grid-area: publish; }
    & > .cancel { grid-area: cancel; }
    & > .select { grid-area: select; }
    & > .unselect { grid-area: unselect; }
  }

  /* All four buttons need about 19em. */
  @container (width >= 20em) {
    menu.actions,
    menu.actions.bottom {
      grid-template-columns: repeat(4, auto);
      grid-template-areas: "cancel select unselect publish";
      justify-content: space-between;
    }
  }
</style>
