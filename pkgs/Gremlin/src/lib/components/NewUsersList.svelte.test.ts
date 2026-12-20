import { afterEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page, userEvent } from 'vitest/browser'
import { error } from '@sveltejs/kit'
import NewUsersList from './NewUsersList.svelte'

const { addUsersList } = vi.hoisted(() => ({
  addUsersList: vi.fn<(args: { path: Array<string>, name: string }) => Promise<unknown>>(async () => 1),
}))
vi.mock('#lib/remotes/addUsersList.remote.js', () => ({ addUsersList }))

const opened = async (props: object = {}) => {
  await render(NewUsersList, { props: { path: ['people'], ...props } })
  const dialog = document.querySelector<HTMLDialogElement>('dialog#add-users')!
  dialog.showModal()
  return dialog
}

afterEach(() => {
  addUsersList.mockClear()
})

describe('NewUsersList', () => {
  it('adds a list to the folder shown, named `users` unless it’s changed', async () => {
    const dialog = await opened()
    await userEvent.click(page.getByRole('button', { name: 'Add' }))
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(addUsersList).toHaveBeenCalledWith({ path: ['people'], name: 'users' })
    dialog.showModal()
    await userEvent.fill(page.getByLabelText('Name'), 'everyone')
    await userEvent.click(page.getByRole('button', { name: 'Add' }))
    await vi.waitFor(() => expect(addUsersList).toHaveBeenLastCalledWith({ path: ['people'], name: 'everyone' }))
  })

  it('says why it couldn’t, & stays open', async () => {
    const onerror = vi.fn()
    addUsersList.mockImplementationOnce(async () => error(409, '“users” is already here.'))
    const dialog = await opened({ onerror })
    await userEvent.click(page.getByRole('button', { name: 'Add' }))
    await vi.waitFor(() => expect(onerror).toHaveBeenCalledWith('“users” is already here.'))
    expect(dialog.open).toBe(true)
  })

  it('adds nothing on Cancel', async () => {
    const dialog = await opened()
    await userEvent.click(page.getByRole('button', { name: 'Cancel' }))
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(addUsersList).not.toHaveBeenCalled()
  })
})
