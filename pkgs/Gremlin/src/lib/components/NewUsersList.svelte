<script lang="ts">
  import { isHttpError } from '@sveltejs/kit'
  import { addUsersList } from '#lib/remotes/addUsersList.remote.js'
  import { USERS } from '#lib/names.js'

  let {
    self = $bindable(),
    path = [],
    onerror = () => {},
  }: {
    self?: HTMLDialogElement
    /** The folder it’s added to. */
    path?: Array<string>
    onerror?: (msg: string) => void
  } = $props()
  let name = $state(USERS)

  async function add(evt: SubmitEvent) {
    evt.preventDefault()
    try {
      await addUsersList({ path, name })
      self?.close()
      name = USERS
    } catch(err) {
      onerror(isHttpError(err) ? err.body.message : (err as Error).message)
    }
  }
</script>

<dialog id="add-users" bind:this={self}>
  <form onsubmit={add} class="adder">
    <fieldset>
      <legend>Name of New Users List</legend>
      <input name="name" aria-label="Name" bind:value={name}/>
      <menu>
        <button disabled={name.trim() === ''} class="add button">Add</button>
        <button
          type="button"
          command="close"
          commandfor="add-users"
          class="cancel button"
        >Cancel</button>
      </menu>
    </fieldset>
  </form>
  <button type="button" class="close" aria-label="Close dialog" command="close" commandfor="add-users">✘</button>
</dialog>
