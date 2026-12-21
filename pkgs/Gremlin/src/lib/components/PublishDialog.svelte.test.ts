import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { error } from '@sveltejs/kit'
import { page, userEvent } from 'vitest/browser'
import * as dagCBOR from '@ipld/dag-cbor'
import settings from '#lib/settings.svelte.js'
import { cidFor, encodeUpdate, signedUpdate } from '#lib/updates.js'
import { standIn as wallet } from '#lib/wallet/standIn.svelte.js'
import { AccountChanged } from '#lib/wallet/wallet.svelte.js'
import PublishDialog from './PublishDialog.svelte'

const ME = '0xB0B0000000000000000000000000000000000001'

const {
  pending, stage, preparePublish, commitPublish, mirror, kubo,
} = vi.hoisted(() => ({
  /** The publisher’s own Kubo. */
  kubo: { local: true, block: { put: vi.fn() } },
  mirror: vi.fn(),
  pending: vi.fn(),
  stage: vi.fn(),
  preparePublish: vi.fn(),
  commitPublish: vi.fn(),
}))

vi.mock('#lib/remotes/pending.remote.js', () => ({ pending }))
vi.mock('#lib/remotes/stage.remote.js', () => ({ stage }))
vi.mock('#lib/remotes/preparePublish.remote.js', () => ({ preparePublish }))
vi.mock('#lib/remotes/commitPublish.remote.js', () => ({ commitPublish }))
vi.mock('#lib/mirror.js', () => ({ mirror }))
vi.mock('#lib/ipfs.js', async (actual) => ({ ...await actual(), getIPFS: () => kubo }))
vi.mock('#lib/wallet/wallet.svelte.js', async (importOriginal) => ({
  ...await importOriginal(),
  wallet: (await import('#lib/wallet/standIn.svelte.js')).standIn,
}))

const spot = (id: number, path: Array<string>, extra = {}) => ({
  id, uuid: `u${id}`, path, isNew: false, staged: false, added: 1, removed: 0, ...extra,
})
const lists = {
  staged: [spot(1, [], { isNew: true, staged: true })],
  unstaged: [spot(2, ['icon', 'hat'], { added: 2, removed: 1 })],
}
const typedData = {
  domain: { name: 'Mïmis Graph', version: '2' },
  primaryType: 'Update',
  types: { Update: [] },
  message: { author: '0x1111111111111111111111111111111111111111', device: 'd1', sequence: '1', spots: 'bafyS', previous: '' },
}
const ready = {
  nothing: false,
  typedData,
  plan: 'sealed',
  included: [{ path: ['icon'], reason: 'connect' }],
  counts: { spots: 2, contents: 0 },
}
const never = () => new Promise(() => {})
const httpError = (status: number, message: string) => {
  try {
    error(status, message)
  } catch(err) {
    return err
  }
}

beforeEach(() => {
  pending.mockImplementation(() => Object.assign(Promise.resolve(lists), { refresh: vi.fn() }))
  stage.mockResolvedValue({ staged: 1 })
  preparePublish.mockResolvedValue(ready)
  commitPublish.mockResolvedValue({ cid: 'bafyupdate', sequence: 1 })
  wallet.signTypedData.mockResolvedValue('0xsigned')
  wallet.connection = { address: ME }
})

afterEach(() => {
  settings.useKubo = false
  document.body.innerHTML = ''
  vi.clearAllMocks()
})

const open = async (me: string | null = ME) => {
  await render(PublishDialog, { props: { me } })
  document.querySelector<HTMLDialogElement>('dialog#publish')!.showModal()
}
const button = (name: string) => (
  [...document.querySelectorAll<HTMLButtonElement>('dialog#publish button')]
  .find((element) => element.textContent?.trim() === name)!
)
const status = () => (
  (document.querySelector('dialog#publish output')!.textContent ?? '').replace(/\s+/g, ' ').trim()
)
/** What’s shown once an Update is published. */
const receipt = () => document.querySelector<HTMLDialogElement>('dialog#published')!
/** Each row of the one list, as its text. */
const rows = () => (
  [...document.querySelectorAll('dialog#publish ul#fold li > .row')]
  .map((row) => row.textContent?.replace(/\s+/g, ' ').trim())
)
/** The pending rows’ boxes, ticked or not, in order. */
const ticks = () => (
  [...document.querySelectorAll<HTMLInputElement>('dialog#publish ul#fold input[type="checkbox"]')]
  .map(({ checked }) => checked)
)
/** The label of the row named `name`. */
const labelOf = (name: string) => (
  [...document.querySelectorAll<HTMLLabelElement>('dialog#publish ul#fold li > .row > label')]
  .find((element) => element.textContent?.trim() === name)!
)
/** The checkbox of the row named `name`. */
const boxOf = (name: string) => labelOf(name).querySelector('input')!
/** `stage`’s calls, each settled by hand. */
const deferred = () => {
  const calls: Array<{ resolve: (value: unknown) => void, reject: (err: unknown) => void }> = []
  stage.mockImplementation(() => new Promise((resolve, reject) => {
    calls.push({ resolve, reject })
  }))
  return calls
}
const busy = (box: HTMLInputElement) => box.getAttribute('aria-busy') === 'true'

describe('PublishDialog', () => {
  it('shows a spinner while the pending Spots load', async () => {
    pending.mockImplementation(() => Object.assign(never(), { refresh: vi.fn() }))
    await open()
    await vi.waitFor(() => expect(document.querySelector('dialog#publish img[alt="Loading…"]')).not.toBeNull())
  })

  it('closes on ✘ without publishing', async () => {
    await open()
    await vi.waitFor(() => expect(button('Publish')).toBeDefined())
    const dialog = document.querySelector<HTMLDialogElement>('dialog#publish')!
    dialog.querySelector<HTMLButtonElement>(':scope > button.close')!.click()
    await vi.waitFor(() => expect(dialog.open).toBe(false))
    expect(preparePublish).not.toHaveBeenCalled()
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it('lists every pending Spot in one list by path, staged ones ticked (020 US1-1)', async () => {
    await open()
    await vi.waitFor(() => expect(rows()).toEqual(['▼ / new', '▼ icon/', 'hat/ +2 −1']))
    expect(ticks()).toEqual([true, false])
    expect(document.querySelector('dialog#publish section')).toBeNull()
    expect(document.querySelector('dialog#publish h3')).toBeNull()
  })

  it('asks for a wallet without a session, & won’t publish', async () => {
    await open(null)
    await vi.waitFor(() => expect(status()).toBe('Connect a wallet to publish.'))
    expect(button('Publish')).toBeUndefined()
    expect(pending).not.toHaveBeenCalled()
  })

  it('asks for a wallet when none is connected', async () => {
    wallet.connection = null
    await open()
    await vi.waitFor(() => expect(status()).toBe('Connect a wallet to publish.'))
    expect(button('Publish')).toBeUndefined()
  })

  it('stages & unstages a Spot by its checkbox', async () => {
    await open()
    await vi.waitFor(() => expect(rows()).toHaveLength(3))
    boxOf('hat/').click()
    await vi.waitFor(() => expect(stage).toHaveBeenCalledWith({ stage: [2], unstage: [] }))
    boxOf('/').click()
    await vi.waitFor(() => expect(stage).toHaveBeenCalledWith({ stage: [], unstage: [1] }))
    await vi.waitFor(() => expect(ticks()).toEqual([false, true]))
  })

  it('says when nothing is staged, without asking the wallet', async () => {
    preparePublish.mockResolvedValue({ nothing: true })
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(status()).toBe('Nothing is staged to publish.'))
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it('shows what was included, then waits for the wallet', async () => {
    wallet.signTypedData.mockImplementation(never)
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(status()).toContain('Waiting for your wallet…'))
    expect(status()).toContain('Also included so the staged Spots stay connected:')
    expect(status()).toContain('icon/')
    expect(wallet.signTypedData).toHaveBeenCalledWith({
      ...typedData, message: { ...typedData.message, sequence: 1n },
    })
  })

  it('keeps Publish disabled while publishing', async () => {
    preparePublish.mockImplementation(never)
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(true))
  })

  it('says a declined signature changed nothing, & doesn’t commit', async () => {
    wallet.signTypedData.mockRejectedValue(new Error('User rejected the request.'))
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(status()).toBe('Publish cancelled. Your changes are still pending.'))
    expect(commitPublish).not.toHaveBeenCalled()
    expect(button('Publish').disabled).toBe(false)
  })

  describe('with a local Kubo (014 FR-002)', () => {
    const UPDATE = 'bafyreigh2akiscaildcqabsyg3dfr6chu3fgpregiymsck7e7aqa4s52zy'
    const publish = async () => {
      commitPublish.mockResolvedValue({ cid: UPDATE, sequence: 3, device: 'd1' })
      await open()
      await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
      button('Publish').click()
      await vi.waitFor(() => expect(receipt().open).toBe(true))
    }

    it('mirrors & announces the Update from it when one is in use', async () => {
      settings.useKubo = true
      await publish()
      await vi.waitFor(() => expect(mirror).toHaveBeenCalledOnce())
      const [{ ipfs, cid, ...rest }] = mirror.mock.calls[0]
      expect(ipfs).toBe(kubo)
      expect(cid.toString()).toBe(UPDATE)
      expect(rest).toEqual({ author: typedData.message.author, device: 'd1', sequence: 3 })
    })

    it('leaves it alone when none is in use', async () => {
      await publish()
      expect(mirror).not.toHaveBeenCalled()
    })
  })

  it('closes once published, showing only the comment & the Update’s address', async () => {
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    const comment = document.querySelector<HTMLInputElement>('dialog#publish input[name="comment"]')!
    comment.value = 'hats'
    comment.dispatchEvent(new Event('input', { bubbles: true }))
    expect(receipt().open).toBe(false)
    button('Publish').click()
    await vi.waitFor(() => expect(receipt().open).toBe(true))
    expect(document.querySelector<HTMLDialogElement>('dialog#publish')!.open).toBe(false)
    expect(preparePublish).toHaveBeenCalledWith({ comment: 'hats' })
    expect(commitPublish).toHaveBeenCalledWith({ plan: 'sealed', signature: '0xsigned' })
    expect(receipt().querySelector('h2')!.textContent).toBe('Published Update 1')
    expect(receipt().querySelector('blockquote')!.textContent!.trim()).toBe('hats')
    const links = receipt().querySelectorAll<HTMLAnchorElement>('a')
    expect(links).toHaveLength(1)
    expect(links[0].textContent).toBe('bafyupdate')
    expect(links[0].href).toContain('bafyupdate')
    expect(receipt().querySelectorAll('input, menu, ul')).toHaveLength(0)
    expect(status()).toBe('')
  })

  it('shows no comment when none was given', async () => {
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(receipt().open).toBe(true))
    expect(receipt().querySelector('blockquote')).toBeNull()
    expect(receipt().querySelector('a')!.textContent).toBe('bafyupdate')
  })

  it('closes what’s published with its ✘', async () => {
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(receipt().open).toBe(true))
    receipt().querySelector<HTMLButtonElement>(':scope > button.close')!.click()
    await vi.waitFor(() => expect(receipt().open).toBe(false))
  })

  it('shows a failure’s message, & lets you try again', async () => {
    commitPublish.mockRejectedValue(httpError(409, 'Another publish finished first; publish again.'))
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(status()).toBe('Another publish finished first; publish again.'))
    expect(button('Publish').disabled).toBe(false)
  })
})

describe('PublishDialog, publishing part of the changes', () => {
  it('keeps an unticked row where it was, without asking for the list again (020 US1-3)', async () => {
    await open()
    await vi.waitFor(() => expect(ticks()).toEqual([true, false]))
    const asked = pending.mock.calls.length
    boxOf('/').click()
    await vi.waitFor(() => expect(ticks()).toEqual([false, false]))
    expect(stage).toHaveBeenCalledWith({ stage: [], unstage: [1] })
    expect(rows()).toEqual(['▼ / new', '▼ icon/', 'hat/ +2 −1'])
    expect(pending.mock.calls.length).toBe(asked)
  })

  it('labels what was included by why, before asking the wallet', async () => {
    preparePublish.mockResolvedValue({
      ...ready,
      included: [
        { path: ['a'], reason: 'connect' },
        { path: ['a', 'new'], reason: 'new' },
        { path: ['b'], reason: 'move' },
      ],
    })
    wallet.signTypedData.mockImplementation(never)
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(status()).toContain('Waiting for your wallet…'))
    expect([...document.querySelectorAll('dialog#publish output li')].map((li) => li.textContent?.replace(/\s+/g, ' ').trim()))
    .toEqual(['a/ to connect', 'a/new/ new', 'b/ moved'])
  })
})

describe('PublishDialog, reopened', () => {
  it('lists Spots changed while it was closed', async () => {
    // Like a remote query’s, every call’s answer is the one cached,
    // which only `refresh` replaces.
    const cache = { lists, answer: Promise.resolve(lists) }
    pending.mockImplementation(() => ({
      then: (
        resolve: (value: typeof lists) => unknown,
        reject: (err: unknown) => unknown,
      ) => (
        cache.answer.then(resolve, reject)
      ),
      refresh: () => (cache.answer = Promise.resolve(cache.lists)),
    }))
    const listed = () => (
      [...document.querySelectorAll('dialog#publish ul#fold li > .row')]
      .map((row) => row.textContent?.replace(/\s+/g, ' ').trim())
    )
    await open()
    await vi.waitFor(() => expect(listed()).toEqual(['▼ / new', '▼ icon/', 'hat/ +2 −1']))
    const dialog = document.querySelector<HTMLDialogElement>('dialog#publish')!
    dialog.close()
    cache.lists = {
      ...lists,
      unstaged: [...lists.unstaged, spot(3, ['icon', 'cap'], { isNew: true })],
    }
    dialog.showModal()
    // In path order, as `pending()` gives them, whichever list each came in.
    await vi.waitFor(() => expect(listed()).toEqual(['▼ / new', '▼ icon/', 'cap/ new', 'hat/ +2 −1']))
  })
})

describe('PublishDialog, checking the account (US4-3)', () => {
  it('refuses a wallet on another account before anything is stored', async () => {
    const other = '0xA11CE00000000000000000000000000000000002'
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    wallet.connection = { address: other }
    button('Publish').click()
    await vi.waitFor(() => expect(status()).toBe(
      `Your wallet is connected as ${other}, but you’re signed in as ${ME}.`
    ))
    expect(preparePublish).not.toHaveBeenCalled()
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it('refuses a signature made after the account switched, & stays usable (R5)', async () => {
    const other = '0xA11CE00000000000000000000000000000000002'
    wallet.signTypedData.mockRejectedValue(new AccountChanged(other))
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(status()).toBe(
      `Your wallet is connected as ${other}, but you’re signed in as ${ME}.`
    ))
    expect(commitPublish).not.toHaveBeenCalled()
    expect(button('Publish').disabled).toBe(false)
  })

  it('offers to connect a wallet when none is', async () => {
    wallet.connection = null
    await open()
    await vi.waitFor(() => expect(status()).toBe('Connect a wallet to publish.'))
    button('Connect').click()
    expect(wallet.connect).toHaveBeenCalledOnce()
  })

  it('says why connecting a wallet failed', async () => {
    wallet.connection = null
    wallet.connect.mockRejectedValueOnce({ code: 4001, message: 'Permission denied, approve localhost:5173 in Frame to continue' })
    await open()
    await vi.waitFor(() => expect(status()).toBe('Connect a wallet to publish.'))
    button('Connect').click()
    await vi.waitFor(() => expect(status()).toBe('Connecting failed. Your wallet said: “Permission denied, approve localhost:5173 in Frame to continue”'))
    wallet.connect.mockResolvedValueOnce(null)
    button('Connect').click()
    await vi.waitFor(() => expect(status()).toBe('Connect a wallet to publish.'))
  })

  it('lists the pending Spots once a wallet connects while it’s open (C1)', async () => {
    wallet.connection = null
    await open()
    await vi.waitFor(() => expect(status()).toBe('Connect a wallet to publish.'))
    expect(pending).not.toHaveBeenCalled()
    wallet.connection = { address: ME }
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    expect(rows()).toHaveLength(3)
  })

  it('accepts the same account however it’s cased', async () => {
    wallet.connection = { address: ME.toLowerCase() }
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    button('Publish').click()
    await vi.waitFor(() => expect(preparePublish).toHaveBeenCalled())
  })
})

describe('PublishDialog, nesting by path (006 US1, 020 FR-001)', () => {
  const showing = (staged: Array<ReturnType<typeof spot>>, unstaged: Array<ReturnType<typeof spot>>) => {
    pending.mockImplementation(() => Object.assign(Promise.resolve({ staged, unstaged }), { refresh: vi.fn() }))
    return open()
  }
  /** The list’s top-level rows, each with what’s nested in it. */
  type Tree = Array<string | [string, Tree]>
  const tree = (list: Element | null): Tree => (
    [...(list?.children ?? [])].map((li) => {
      const line = li.querySelector(':scope > .row')!.textContent!.replace(/\s+/g, ' ').trim()
      const nested = li.querySelector(':scope > ul')
      return nested ? [line, tree(nested)] : line
    })
  )
  const list = () => document.querySelector('dialog#publish ul#fold')

  it('nests rows under their parents, named by their own names (006 US1-1)', async () => {
    await showing([], [spot(2, ['icon']), spot(4, ['icon', 'cap']), spot(3, ['icon', 'hat'])])
    await vi.waitFor(() => expect(rows()).toHaveLength(3))
    expect(tree(list())).toEqual([['▼ icon/ +1 −0', ['cap/ +1 −0', 'hat/ +1 −0']]])
  })

  it('shows parents that aren’t pending as context, without a checkbox (006 US1-2)', async () => {
    await showing([], [spot(5, ['icon', 'hat', 'top'], { isNew: true })])
    await vi.waitFor(() => expect(rows()).toEqual(['▼ icon/', '▼ hat/', 'top/ new']))
    const lines = [...document.querySelectorAll('dialog#publish ul#fold li > .row')]
    expect(lines.map((line) => line.querySelector('input') != null)).toEqual([false, false, true])
    expect(lines.map((line) => line.querySelector('.context') != null)).toEqual([true, true, false])
  })

  it('nests a staged parent & its unstaged child together, ticked & not (020 FR-001, FR-002)', async () => {
    await showing([spot(2, ['icon'], { staged: true })], [spot(3, ['icon', 'hat'])])
    await vi.waitFor(() => expect(tree(list())).toEqual([['▼ icon/ +1 −0', ['hat/ +1 −0']]]))
    expect(ticks()).toEqual([true, false])
  })

  it('stages only the Spot whose checkbox is clicked (006 US1-4)', async () => {
    await showing([spot(2, ['icon'], { staged: true })], [spot(3, ['icon', 'hat'])])
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
    boxOf('hat/').click()
    await vi.waitFor(() => expect(stage).toHaveBeenCalled())
    expect(stage.mock.calls).toEqual([[{ stage: [3], unstage: [] }]])
  })

  it('heads the list with the root, labelled “/” (006 US1-5)', async () => {
    await showing([spot(1, [], { staged: true, isNew: true })], [spot(2, ['docs'])])
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
    expect(tree(list())).toEqual([['▼ / new', ['docs/ +1 −0']]])
  })

  it('orders siblings by path, staged or not, as `pending()` does (006 FR-005)', async () => {
    await showing([spot(3, ['Icon'], { staged: true }), spot(2, ['docs'], { staged: true })], [spot(4, ['art'])])
    await vi.waitFor(() => expect(rows()).toEqual(['Icon/ +1 −0', 'art/ +1 −0', 'docs/ +1 −0']))
    expect(ticks()).toEqual([true, false, true])
  })
})

describe('PublishDialog, folding (006 US2, 020 FR-004)', () => {
  const showing = (staged: Array<ReturnType<typeof spot>>, unstaged: Array<ReturnType<typeof spot>>) => {
    pending.mockImplementation(() => Object.assign(Promise.resolve({ staged, unstaged }), { refresh: vi.fn() }))
  }
  /** The row named `label`, by its name alone, not its fold’s arrow. */
  const rowOf = (label: string) => (
    [...document.querySelectorAll('dialog#publish ul#fold li')]
    .find((li) => (
      li.querySelector(':scope > .row > :is(label, .context)')!.textContent!.trim() === label
    ))!
  )
  const foldOf = (label: string) => rowOf(label).querySelector<HTMLButtonElement>(':scope > .row button.fold')
  const nestedOf = (label: string) => rowOf(label).querySelector(':scope > ul')
  const imported = [
    spot(2, ['import']), spot(3, ['import', 'a']), spot(4, ['import', 'b', 'c']), spot(5, ['import', 'd']),
  ]

  it('folds a row, hiding what’s in it & showing how many (006 US2-1)', async () => {
    showing([], imported)
    await open()
    await vi.waitFor(() => expect(foldOf('import/')).not.toBeNull())
    foldOf('import/')!.click()
    await vi.waitFor(() => expect(nestedOf('import/')).toBeNull())
    expect(rows()).toEqual(['▶ import/ (3) +1 −0'])
  })

  it('unfolds it as it was, nested folds & all (006 US2-2)', async () => {
    showing([], imported)
    await open()
    await vi.waitFor(() => expect(foldOf('b/')).not.toBeNull())
    foldOf('b/')!.click()
    foldOf('import/')!.click()
    await vi.waitFor(() => expect(nestedOf('import/')).toBeNull())
    foldOf('import/')!.click()
    await vi.waitFor(() => expect(nestedOf('import/')).not.toBeNull())
    expect(rows()).toEqual(['▼ import/ +1 −0', 'a/ +1 −0', '▶ b/ (1)', 'd/ +1 −0'])
  })

  it('offers no fold on a row with nothing in it (006 US2-3)', async () => {
    showing([], imported)
    await open()
    await vi.waitFor(() => expect(rows()).toHaveLength(5))
    expect(foldOf('a/')).toBeNull()
    expect(foldOf('c/')).toBeNull()
  })

  it('keeps a fold through staging another row (006 US2-4)', async () => {
    showing([], [...imported, spot(6, ['docs'])])
    await open()
    await vi.waitFor(() => expect(foldOf('import/')).not.toBeNull())
    foldOf('import/')!.click()
    await vi.waitFor(() => expect(nestedOf('import/')).toBeNull())
    boxOf('docs/').click()
    await vi.waitFor(() => expect(boxOf('docs/').checked).toBe(true))
    expect(nestedOf('import/')).toBeNull()
  })

  it('folds a path once, hiding staged & unstaged alike, & counting both (020 FR-004)', async () => {
    showing(
      [spot(2, ['import'], { staged: true }), spot(7, ['import', 'x'], { staged: true })],
      imported.slice(1),
    )
    await open()
    await vi.waitFor(() => expect(foldOf('import/')).not.toBeNull())
    expect(document.querySelectorAll('dialog#publish button.fold[aria-label="import/"]')).toHaveLength(1)
    foldOf('import/')!.click()
    await vi.waitFor(() => expect(nestedOf('import/')).toBeNull())
    expect(rows()).toEqual(['▶ import/ (4) +1 −0'])
  })

  it('folds from the keyboard, & says whether it’s expanded (006 US2-6)', async () => {
    showing([], imported)
    await open()
    await vi.waitFor(() => expect(foldOf('import/')).not.toBeNull())
    const fold = foldOf('import/')!
    expect(fold.getAttribute('aria-expanded')).toBe('true')
    expect(document.getElementById(fold.getAttribute('aria-controls')!)).toBe(nestedOf('import/'))
    fold.focus()
    await userEvent.keyboard('{Enter}')
    await vi.waitFor(() => expect(fold.getAttribute('aria-expanded')).toBe('false'))
    await userEvent.keyboard(' ')
    await vi.waitFor(() => expect(fold.getAttribute('aria-expanded')).toBe('true'))
    expect(fold.getAttribute('aria-label')).toBe('import/')
  })

  it('opens again with nothing folded (006 R4)', async () => {
    showing([], imported)
    await open()
    await vi.waitFor(() => expect(foldOf('import/')).not.toBeNull())
    foldOf('import/')!.click()
    await vi.waitFor(() => expect(nestedOf('import/')).toBeNull())
    const dialog = document.querySelector<HTMLDialogElement>('dialog#publish')!
    dialog.close()
    dialog.showModal()
    await vi.waitFor(() => expect(nestedOf('import/')).not.toBeNull())
  })
})

describe('PublishDialog, large imports (006 US3)', () => {
  const under = (count: number, first = 100) => [
    spot(first, ['import']),
    ...Array.from({ length: count }, (_, idx) => spot(first + 1 + idx, ['import', `f${idx}`])),
  ]
  const showing = (staged: Array<ReturnType<typeof spot>>, unstaged: Array<ReturnType<typeof spot>>) => {
    pending.mockImplementation(() => Object.assign(Promise.resolve({ staged, unstaged }), { refresh: vi.fn() }))
  }
  const top = () => rows()[0]

  it('opens a row with more than 50 inside folded (006 US3-1)', async () => {
    showing([], under(51))
    await open()
    await vi.waitFor(() => expect(top()).toBe('▶ import/ (51) +1 −0'))
    expect(rows()).toHaveLength(1)
  })

  it('opens a row with 50 inside unfolded (006 US3-2)', async () => {
    showing([], under(50))
    await open()
    await vi.waitFor(() => expect(rows()).toHaveLength(51))
    expect(top()).toBe('▼ import/ +1 −0')
  })

  it('counts staged & unstaged together toward folding (020 FR-004)', async () => {
    const all = under(51)
    showing(all.filter((_, idx) => idx % 2 === 0).map((each) => ({ ...each, staged: true })), all.filter((_, idx) => idx % 2 === 1))
    await open()
    await vi.waitFor(() => expect(top()).toBe('▶ import/ (51) +1 −0'))
  })

  it('keeps a row unfolded by hand unfolded through staging another (006 US3-3)', async () => {
    showing([], [spot(9, ['docs']), ...under(51)])
    await open()
    await vi.waitFor(() => expect(rows()[1]).toBe('▶ import/ (51) +1 −0'))
    document.querySelector<HTMLButtonElement>('dialog#publish ul#fold button.fold')!.click()
    await vi.waitFor(() => expect(rows()).toHaveLength(53))
    boxOf('docs/').click()
    await vi.waitFor(() => expect(boxOf('docs/').checked).toBe(true))
    expect(rows()).toHaveLength(53)
  })

  it('opens 10,000 pending Spots in one folder as one folded row, quickly (006 SC-002)', async () => {
    showing([], under(10_000))
    const start = performance.now()
    await open()
    await vi.waitFor(() => expect(top()).toBe('▶ import/ (10000) +1 −0'))
    expect(performance.now() - start).toBeLessThan(2000)
    expect(document.querySelectorAll('dialog#publish ul#fold li').length).toBeLessThan(5)
  })
})

describe('PublishDialog, cascading (016)', () => {
  type Spot = ReturnType<typeof spot>
  const showing = (staged: Array<Spot>, unstaged: Array<Spot>) => {
    pending.mockImplementation(() => Object.assign(Promise.resolve({ staged, unstaged }), { refresh: vi.fn() }))
    return open()
  }
  const docs = () => [
    spot(13, ['art']),
    spot(10, ['docs']),
    spot(14, ['docs', 'api']),
    spot(11, ['docs', 'guide']),
    spot(12, ['docs', 'guide', 'intro']),
  ]
  const box = boxOf
  const ready = (count: number) => vi.waitFor(() => expect(rows()).toHaveLength(count))
  /** The one call to `stage`, each list of ids in order. */
  const staged = async () => {
    await vi.waitFor(() => expect(stage).toHaveBeenCalled())
    expect(stage).toHaveBeenCalledOnce()
    const [[{ stage: staging, unstage }]] = stage.mock.calls
    return { stage: [...staging].sort(), unstage: [...unstage].sort() }
  }

  describe('staging a subtree (US1)', () => {
    it('stages a Spot & everything pending below it, & nothing else (US1-1, US1-2)', async () => {
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [10, 11, 12, 14], unstage: [] })
    })

    it('reaches every pending descendant, sending only those that change (US1-3, 020 FR-013)', async () => {
      const [art, docsSpot, api, guide, intro] = docs()
      await showing([{ ...guide, staged: true }], [art, docsSpot, api, intro])
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [10, 12, 14], unstage: [] })
      await vi.waitFor(() => expect(ticks()).toEqual([false, true, true, true, true]))
    })

    it('reaches into a folded row, & leaves it folded (US1-4)', async () => {
      await showing([], docs())
      await ready(5)
      const fold = () => labelOf('docs/').parentElement!.querySelector<HTMLButtonElement>('button.fold')!
      fold().click()
      await ready(2)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [10, 11, 12, 14], unstage: [] })
      expect(fold().getAttribute('aria-expanded')).toBe('false')
    })

    it('reaches past a context row (US1-5)', async () => {
      await showing([], [spot(10, ['docs']), spot(12, ['docs', 'guide', 'intro'])])
      await ready(3)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [10, 12], unstage: [] })
    })

    it('cascades on a ⌘-click', async () => {
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Meta'] })
      expect(await staged()).toEqual({ stage: [10, 11, 12, 14], unstage: [] })
    })

    it('cascades on a Ctrl-click on the label’s name', async () => {
      await showing([], docs())
      await ready(5)
      await userEvent.click(labelOf('docs/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [10, 11, 12, 14], unstage: [] })
    })

    it('cascades on Ctrl+Space (FR-008)', async () => {
      await showing([], docs())
      await ready(5)
      box('docs/').focus()
      await userEvent.keyboard('{Control>}[Space]{/Control}')
      expect(await staged()).toEqual({ stage: [10, 11, 12, 14], unstage: [] })
    })

    it('hints at the cascade on each pending row, & not on context rows (FR-009)', async () => {
      await showing([], [spot(10, ['docs']), spot(12, ['docs', 'guide', 'intro'])])
      await ready(3)
      const lines = [...document.querySelectorAll('dialog#publish ul#fold li > .row')]
      expect(lines.map((line) => line.querySelector('label')?.title ?? null)).toEqual([
        'Ctrl- or ⌘-click to set everything below too',
        null,
        'Ctrl- or ⌘-click to set everything below too',
      ])
    })

    it('leaves every box as it was when staging fails (FR-006)', async () => {
      stage.mockRejectedValue(httpError(500, 'boom'))
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      await vi.waitFor(() => expect(status()).toBe('boom'))
      expect(ticks()).toEqual([false, false, false, false, false])
    })
  })

  describe('unstaging a subtree (US2)', () => {
    const all = () => docs().map((each) => ({ ...each, staged: true }))

    it('unstages a Spot & everything pending below it, & nothing else (US2-1)', async () => {
      await showing(all(), [])
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [], unstage: [10, 11, 12, 14] })
    })

    it('leaves out a descendant that’s already unstaged (US2-2, 020 FR-013)', async () => {
      const [art, docsSpot, api, guide, intro] = all()
      await showing([art, docsSpot, api, intro], [{ ...guide, staged: false }])
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [], unstage: [10, 12, 14] })
    })

    it('unstages everything from the root (US2-3)', async () => {
      await showing([spot(1, [], { staged: true, isNew: true }), ...all()], [])
      await ready(6)
      await userEvent.click(box('/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [], unstage: [1, 10, 11, 12, 13, 14] })
    })
  })

  describe('in place (020 US2)', () => {
    const spinning = () => (
      [...document.querySelectorAll<HTMLInputElement>('dialog#publish ul#fold input[type="checkbox"]')]
      .filter(busy)
      .map((each) => each.closest('label')!.textContent!.trim())
    )

    it('shows every row it changes saving at once, & nothing else (US2-1, US2-2)', async () => {
      const calls = deferred()
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      await vi.waitFor(() => expect(spinning()).toEqual(['docs/', 'api/', 'guide/', 'intro/']))
      expect(calls).toHaveLength(1)
      calls[0].resolve({ staged: 4 })
      await vi.waitFor(() => expect(spinning()).toEqual([]))
      expect(ticks()).toEqual([false, true, true, true, true])
    })

    it('shows no spinner on a descendant already in the state asked for (US2-3)', async () => {
      const calls = deferred()
      const [art, docsSpot, api, guide, intro] = docs()
      await showing([{ ...guide, staged: true }], [art, docsSpot, api, intro])
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      await vi.waitFor(() => expect(spinning()).toEqual(['docs/', 'api/', 'intro/']))
      calls[0].resolve({ staged: 4 })
      await vi.waitFor(() => expect(spinning()).toEqual([]))
    })

    it('changes none of them, & says why, when the change fails (US2-7, FR-014)', async () => {
      const calls = deferred()
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      calls[0].reject(httpError(500, 'boom'))
      await vi.waitFor(() => expect(status()).toBe('boom'))
      expect(spinning()).toEqual([])
      expect(ticks()).toEqual([false, false, false, false, false])
    })

    it('leaves a descendant still saving the opposite way in the cascade’s state (edge case)', async () => {
      const calls = deferred()
      const [art, docsSpot, api, guide, intro] = docs()
      await showing([{ ...guide, staged: true }], [art, docsSpot, api, intro])
      await ready(5)
      await userEvent.click(box('guide/'))
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      await vi.waitFor(() => expect(spinning()).toEqual(['docs/', 'api/', 'guide/', 'intro/']))
      expect(stage.mock.calls).toEqual([[{ stage: [], unstage: [11] }]])
      calls[0].resolve({ staged: 0 })
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      expect(stage.mock.calls[1]).toEqual([{ stage: [10, 14, 11, 12], unstage: [] }])
      calls[1].resolve({ staged: 4 })
      await vi.waitFor(() => expect(spinning()).toEqual([]))
      expect(ticks()).toEqual([false, true, true, true, true])
    })

    it('doesn’t send twice a descendant already saving the same way (edge case)', async () => {
      const calls = deferred()
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('guide/'))
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      calls[0].resolve({ staged: 1 })
      await vi.waitFor(() => expect(calls).toHaveLength(2))
      expect(stage.mock.calls.map(([{ stage: ids }]) => [...ids].sort())).toEqual([[11], [10, 12, 14]])
      calls[1].resolve({ staged: 4 })
      await vi.waitFor(() => expect(spinning()).toEqual([]))
    })

    it('leaves a folded row folded, its count showing (US2-5)', async () => {
      const calls = deferred()
      await showing([], docs())
      await ready(5)
      labelOf('docs/').parentElement!.querySelector<HTMLButtonElement>('button.fold')!.click()
      await ready(2)
      await userEvent.click(box('docs/'), { modifiers: ['Control'] })
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      expect(rows()).toEqual(['art/ +1 −0', expect.stringMatching(/^▶ docs\/ \(3\) \+1 −0/)])
      calls[0].resolve({ staged: 4 })
      await vi.waitFor(() => expect(busy(box('docs/'))).toBe(false))
      expect(rows()).toEqual(['art/ +1 −0', '▶ docs/ (3) +1 −0'])
    })
  })

  describe('a plain click (US3)', () => {
    it('stages only the Spot clicked (US3-1)', async () => {
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('docs/'))
      expect(await staged()).toEqual({ stage: [10], unstage: [] })
    })

    it('stages only a leaf on a Ctrl-click (US3-2)', async () => {
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('intro/'), { modifiers: ['Control'] })
      expect(await staged()).toEqual({ stage: [12], unstage: [] })
    })

    it('stages only the Spot on a plain Space', async () => {
      await showing([], docs())
      await ready(5)
      box('docs/').focus()
      await userEvent.keyboard('[Space]')
      expect(await staged()).toEqual({ stage: [10], unstage: [] })
    })

    it('stages only the Spot on a Shift-click', async () => {
      await showing([], docs())
      await ready(5)
      await userEvent.click(box('docs/'), { modifiers: ['Shift'] })
      expect(await staged()).toEqual({ stage: [10], unstage: [] })
    })
  })
})

describe('PublishDialog, toggling in place (020 US1)', () => {
  const ready = () => vi.waitFor(() => expect(rows()).toHaveLength(3))
  const items = () => [...document.querySelectorAll('dialog#publish ul#fold li')]

  it('shows a clicked row saving at once, in place, then its new state there (US1-2, US1-3)', async () => {
    const calls = deferred()
    await open()
    await ready()
    const before = items()
    const hat = boxOf('hat/')
    hat.click()
    await vi.waitFor(() => expect(busy(hat)).toBe(true))
    expect(hat.getAttribute('aria-disabled')).toBe('true')
    expect(document.getElementById(hat.getAttribute('aria-describedby')!)?.textContent).toBe('Saving…')
    expect(hat.checked).toBe(false)
    expect(items().every((li, idx) => li === before[idx])).toBe(true)
    calls[0].resolve({ staged: 2 })
    await vi.waitFor(() => expect(busy(hat)).toBe(false))
    expect(hat.checked).toBe(true)
    expect(hat.hasAttribute('aria-disabled')).toBe(false)
    expect(hat.hasAttribute('aria-describedby')).toBe(false)
    expect(boxOf('hat/')).toBe(hat)
    expect(items().every((li, idx) => li === before[idx])).toBe(true)
  })

  it('ignores clicks on a row while it’s saving (US1-4, FR-007)', async () => {
    const calls = deferred()
    await open()
    await ready()
    boxOf('hat/').click()
    await vi.waitFor(() => expect(busy(boxOf('hat/'))).toBe(true))
    boxOf('hat/').click()
    labelOf('hat/').click()
    // Playwright won’t click an `aria-disabled` box, so it’s sent by hand.
    boxOf('hat/').dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }))
    calls[0].resolve({ staged: 2 })
    await vi.waitFor(() => expect(busy(boxOf('hat/'))).toBe(false))
    expect(stage).toHaveBeenCalledOnce()
    expect(boxOf('hat/').checked).toBe(true)
  })

  it('saves rows clicked one after another in turn, each settling on its own (US1-5, R3)', async () => {
    const calls = deferred()
    await open()
    await ready()
    boxOf('hat/').click()
    boxOf('/').click()
    await vi.waitFor(() => expect(busy(boxOf('/'))).toBe(true))
    expect(busy(boxOf('hat/'))).toBe(true)
    expect(stage.mock.calls).toEqual([[{ stage: [2], unstage: [] }]])
    calls[0].resolve({ staged: 2 })
    await vi.waitFor(() => expect(busy(boxOf('hat/'))).toBe(false))
    expect(busy(boxOf('/'))).toBe(true)
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    expect(stage.mock.calls[1]).toEqual([{ stage: [], unstage: [1] }])
    calls[1].resolve({ staged: 1 })
    await vi.waitFor(() => expect(busy(boxOf('/'))).toBe(false))
    expect(ticks()).toEqual([false, true])
  })

  it('puts a box back as it was, & says why, when its save fails (US1-6, FR-010)', async () => {
    const calls = deferred()
    await open()
    await ready()
    boxOf('hat/').click()
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    calls[0].reject(httpError(401, 'Sign in again.'))
    await vi.waitFor(() => expect(status()).toBe('Sign in again.'))
    expect(busy(boxOf('hat/'))).toBe(false)
    expect(ticks()).toEqual([true, false])
  })

  it('goes on to the next save after one fails (R3)', async () => {
    const calls = deferred()
    await open()
    await ready()
    boxOf('hat/').click()
    boxOf('/').click()
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    calls[0].reject(httpError(500, 'boom'))
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    calls[1].resolve({ staged: 0 })
    await vi.waitFor(() => expect(busy(boxOf('/'))).toBe(false))
    expect(ticks()).toEqual([false, false])
  })

  it('keeps a row’s name & summary showing while it saves, in any script (US1-7)', async () => {
    deferred()
    const name = 'e\u0301 🎩 ünï'
    pending.mockImplementation(() => Object.assign(
      Promise.resolve({ staged: [], unstaged: [spot(7, [name], { added: 3, removed: 2 })] }),
      { refresh: vi.fn() },
    ))
    await open()
    await vi.waitFor(() => expect(rows()).toHaveLength(1))
    boxOf(`${name}/`).click()
    await vi.waitFor(() => expect(busy(boxOf(`${name}/`))).toBe(true))
    expect(rows()[0]).toContain(`${name}/`)
    expect(rows()[0]).toContain('+3 −2')
  })

  it('keeps focus on a box toggled with Space, while it saves & after (FR-011)', async () => {
    const calls = deferred()
    await open()
    await ready()
    const hat = boxOf('hat/')
    hat.focus()
    await userEvent.keyboard('[Space]')
    await vi.waitFor(() => expect(busy(hat)).toBe(true))
    expect(document.activeElement).toBe(hat)
    calls[0].resolve({ staged: 2 })
    await vi.waitFor(() => expect(busy(hat)).toBe(false))
    expect(document.activeElement).toBe(hat)
    expect(hat.checked).toBe(true)
  })

  it('lists what’s pending afresh, with no comment, when reopened after a publish (US3-10)', async () => {
    const after = { staged: [], unstaged: [spot(5, ['fresh'], { isNew: true })] }
    pending.mockImplementation(() => Object.assign(
      Promise.resolve(commitPublish.mock.calls.length > 0 ? after : lists),
      { refresh: vi.fn() },
    ))
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    const comment = () => document.querySelector<HTMLInputElement>('dialog#publish input[name="comment"]')!
    comment().value = 'hats'
    comment().dispatchEvent(new Event('input', { bubbles: true }))
    button('Publish').click()
    await vi.waitFor(() => expect(receipt().open).toBe(true))
    receipt().close()
    document.querySelector<HTMLDialogElement>('dialog#publish')!.showModal()
    await vi.waitFor(() => expect(rows()).toEqual(['fresh/ new']))
    expect(ticks()).toEqual([false])
    expect(comment().value).toBe('')
  })
})

describe('PublishDialog, button bars (020 US3)', () => {
  const bars = () => [...document.querySelectorAll<HTMLMenuElement>('dialog#publish menu.actions')]
  /** A bar’s buttons, left to right as shown. */
  const shown = (bar: HTMLMenuElement) => (
    [...bar.querySelectorAll('button')]
    .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
    .map(({ textContent }) => textContent?.trim())
  )
  const inBar = (idx: number, name: string) => (
    [...bars()[idx].querySelectorAll('button')].find(({ textContent }) => textContent?.trim() === name)!
  )
  const both = (name: string) => [inBar(0, name), inBar(1, name)]
  const ready = () => vi.waitFor(() => expect(bars()).toHaveLength(2))
  /** A bar’s buttons, row by row from the top, each row left to right. */
  const lines = (bar: HTMLMenuElement) => {
    const rows = Map.groupBy(
      [...bar.querySelectorAll('button')],
      (el) => Math.round(el.getBoundingClientRect().top),
    )
    return [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => (
      row
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      .map(({ textContent }) => textContent?.trim())
    ))
  }
  /** Whether each of a bar’s rows ends at its right edge. */
  const flush = (bar: HTMLMenuElement) => {
    const edge = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight)
    const rows = Map.groupBy(
      [...bar.querySelectorAll('button')],
      (el) => Math.round(el.getBoundingClientRect().top),
    )
    return [...rows.values()].every((row) => (
      Math.abs(edge - Math.max(...row.map((el) => el.getBoundingClientRect().right))) <= 1
    ))
  }

  afterEach(async () => {
    await page.viewport(414, 896)
  })

  it('heads & follows the list with the same four buttons (US3-1, FR-015, SC-004)', async () => {
    await page.viewport(1024, 896)
    await open()
    await ready()
    const list = document.querySelector('dialog#publish ul#fold')!
    expect(bars().map(shown)).toEqual([
      ['Cancel', 'Select All', 'Unselect All', 'Publish'],
      ['Cancel', 'Select All', 'Unselect All', 'Publish'],
    ])
    expect(bars().map(lines).map((rows) => rows.length)).toEqual([1, 1])
    expect(bars().every(flush)).toBe(true)
    for(const bar of bars()) {
      const edge = bar.getBoundingClientRect()
      const boxes = [...bar.querySelectorAll('button')]
      .map((el) => el.getBoundingClientRect())
      .sort((a, b) => a.left - b.left)
      // Spread from edge to edge, evenly (space-between).
      expect(Math.abs(boxes[0].left - edge.left)).toBeLessThanOrEqual(1)
      const gaps = boxes.slice(1).map((box, idx) => box.left - boxes[idx].right)
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1)
      expect(Math.min(...gaps)).toBeGreaterThan(8)
    }
    expect(bars()[0].compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bars()[1].compareDocumentPosition(list) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy()
    expect(bars()[1].closest('form')).not.toBeNull()
    expect(bars().flatMap((bar) => [...bar.querySelectorAll('button')]).every(({ type }) => type === 'button')).toBe(true)
  })

  it('splits each bar in two on a narrow screen, Cancel & Publish toward the list’s ends (FR-015a)', async () => {
    await page.viewport(280, 640)
    await open()
    await ready()
    expect(bars().map(lines)).toEqual([
      [['Cancel', 'Publish'], ['Select All', 'Unselect All']],
      [['Select All', 'Unselect All'], ['Cancel', 'Publish']],
    ])
    expect(bars().every(flush)).toBe(true)
    const dialog = document.querySelector('dialog#publish')!.getBoundingClientRect()
    expect(dialog.left).toBeGreaterThanOrEqual(0)
    expect(dialog.right).toBeLessThanOrEqual(innerWidth)
  })

  it('keeps every button whole & apart at any width (FR-015a)', async () => {
    for(let width = 280; width <= 640; width += 20) {
      document.body.innerHTML = ''
      await page.viewport(width, 640)
      await open()
      await ready()
      for(const bar of bars()) {
        const edge = bar.getBoundingClientRect()
        const boxes = [...bar.querySelectorAll('button')].map((el) => el.getBoundingClientRect())
        for(const box of boxes) {
          expect(box.left, `${width}px`).toBeGreaterThanOrEqual(edge.left - 1)
          expect(box.right, `${width}px`).toBeLessThanOrEqual(edge.right + 1)
          expect(box.width, `${width}px`).toBeGreaterThan(0)
        }
        const overlapping = boxes.some((a, idx) => boxes.slice(idx + 1).some((b) => (
          a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
        )))
        expect(overlapping, `${width}px`).toBe(false)
      }
    }
  })

  it('has no “Stage Everything” box & no “Close” button (FR-023)', async () => {
    await open()
    await ready()
    expect(document.querySelector('#check-all, #mass-select')).toBeNull()
    expect(button('Close')).toBeUndefined()
    expect(document.querySelector('dialog#publish > button.close')).not.toBeNull()
  })

  it('stages every unstaged Spot, folded or not, from either Select All (US3-2, FR-016)', async () => {
    for(const idx of [0, 1]) {
      const calls = deferred()
      stage.mockClear()
      document.body.innerHTML = ''
      await open()
      await ready()
      document.querySelector<HTMLButtonElement>('dialog#publish button.fold[aria-label="/"]')!.click()
      await vi.waitFor(() => expect(rows()).toHaveLength(1))
      inBar(idx, 'Select All').click()
      await vi.waitFor(() => expect(calls).toHaveLength(1))
      expect(stage).toHaveBeenCalledWith({ stage: [2], unstage: [] })
      expect(both('Publish').every(({ disabled }) => disabled)).toBe(true)
      calls[0].resolve({ staged: 2 })
      await vi.waitFor(() => expect(both('Select All').every(({ disabled }) => disabled)).toBe(true))
    }
  })

  it('unstages every staged Spot from either Unselect All, each saving in place (US3-3)', async () => {
    const calls = deferred()
    await open()
    await ready()
    inBar(1, 'Unselect All').click()
    await vi.waitFor(() => expect(busy(boxOf('/'))).toBe(true))
    expect(busy(boxOf('hat/'))).toBe(false)
    expect(stage).toHaveBeenCalledWith({ stage: [], unstage: [1] })
    calls[0].resolve({ staged: 0 })
    await vi.waitFor(() => expect(ticks()).toEqual([false, false]))
  })

  it('disables Select All with everything staged, & Unselect All & Publish with nothing (US3-4, FR-017)', async () => {
    pending.mockImplementation(() => Object.assign(
      Promise.resolve({ staged: [...lists.staged, { ...lists.unstaged[0], staged: true }], unstaged: [] }),
      { refresh: vi.fn() },
    ))
    await open()
    await ready()
    expect(both('Select All').map(({ disabled }) => disabled)).toEqual([true, true])
    expect(both('Unselect All').map(({ disabled }) => disabled)).toEqual([false, false])
    inBar(0, 'Unselect All').click()
    await vi.waitFor(() => expect(ticks()).toEqual([false, false]))
    expect(both('Unselect All').map(({ disabled }) => disabled)).toEqual([true, true])
    expect(both('Publish').map(({ disabled }) => disabled)).toEqual([true, true])
    expect(both('Select All').map(({ disabled }) => disabled)).toEqual([false, false])
  })

  it('publishes with the comment from the top Publish too (US3-5, FR-019)', async () => {
    await open()
    await ready()
    const comment = document.querySelector<HTMLInputElement>('dialog#publish input[name="comment"]')!
    comment.value = 'hats'
    comment.dispatchEvent(new Event('input', { bubbles: true }))
    inBar(0, 'Publish').click()
    await vi.waitFor(() => expect(receipt().open).toBe(true))
    expect(preparePublish).toHaveBeenCalledWith({ comment: 'hats' })
  })

  it('disables Select All, Unselect All, & Publish while a row saves (US3-6, FR-018)', async () => {
    const calls = deferred()
    await open()
    await ready()
    boxOf('hat/').click()
    await vi.waitFor(() => expect(both('Publish').every(({ disabled }) => disabled)).toBe(true))
    expect([...both('Select All'), ...both('Unselect All')].every(({ disabled }) => disabled)).toBe(true)
    expect(both('Cancel').some(({ disabled }) => disabled)).toBe(false)
    calls[0].resolve({ staged: 2 })
    await vi.waitFor(() => expect(both('Publish').every(({ disabled }) => !disabled)).toBe(true))
    expect(both('Unselect All').every(({ disabled }) => !disabled)).toBe(true)
  })
})

describe('PublishDialog, Cancel (020 US3)', () => {
  const dialog = () => document.querySelector<HTMLDialogElement>('dialog#publish')!
  const cancel = () => (
    [...document.querySelectorAll<HTMLButtonElement>('dialog#publish menu.actions button')]
    .find(({ textContent }) => textContent?.trim() === 'Cancel')!
  )
  const ready = () => vi.waitFor(() => expect(ticks()).toEqual([true, false]))
  const settled = (expected: Array<boolean>) => vi.waitFor(() => {
    expect(ticks()).toEqual(expected)
    expect(document.querySelector('dialog#publish [aria-busy="true"]')).toBeNull()
  })

  it('puts back what changed since it opened, in one change, then closes (US3-7, FR-020)', async () => {
    await open()
    await ready()
    boxOf('/').click()
    boxOf('hat/').click()
    await settled([false, true])
    stage.mockClear()
    cancel().click()
    await vi.waitFor(() => expect(dialog().open).toBe(false))
    expect(stage.mock.calls).toEqual([[{ stage: [1], unstage: [2] }]])
  })

  it('closes without saving anything when nothing changed (US3-8)', async () => {
    await open()
    await ready()
    cancel().click()
    await vi.waitFor(() => expect(dialog().open).toBe(false))
    expect(stage).not.toHaveBeenCalled()
  })

  it('leaves alone a row changed there & back (edge case)', async () => {
    await open()
    await ready()
    boxOf('hat/').click()
    await settled([true, true])
    boxOf('hat/').click()
    await settled([true, false])
    stage.mockClear()
    cancel().click()
    await vi.waitFor(() => expect(dialog().open).toBe(false))
    expect(stage).not.toHaveBeenCalled()
  })

  it('waits for a save under way, then puts it back (edge case)', async () => {
    const calls = deferred()
    await open()
    await ready()
    boxOf('hat/').click()
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    cancel().click()
    expect(calls).toHaveLength(1)
    calls[0].resolve({ staged: 2 })
    await vi.waitFor(() => expect(calls).toHaveLength(2))
    expect(stage.mock.calls[1]).toEqual([{ stage: [], unstage: [2] }])
    expect(dialog().open).toBe(true)
    calls[1].resolve({ staged: 1 })
    await vi.waitFor(() => expect(dialog().open).toBe(false))
  })

  it('stays open, rows as they were, & says why when the undo fails (US3-9, FR-021)', async () => {
    await open()
    await ready()
    boxOf('hat/').click()
    await settled([true, true])
    stage.mockRejectedValue(httpError(500, 'boom'))
    cancel().click()
    await vi.waitFor(() => expect(status()).toBe('boom'))
    expect(dialog().open).toBe(true)
    await settled([true, true])
  })

  it('puts back only what changed since the last publish (US3-10)', async () => {
    const after = { staged: [], unstaged: [lists.unstaged[0]] }
    pending.mockImplementation(() => Object.assign(
      Promise.resolve(commitPublish.mock.calls.length > 0 ? after : lists),
      { refresh: vi.fn() },
    ))
    await open()
    await ready()
    button('Publish').click()
    await vi.waitFor(() => expect(dialog().open).toBe(false))
    dialog().showModal()
    await vi.waitFor(() => expect(rows()).toEqual(['▼ icon/', 'hat/ +2 −1']))
    boxOf('hat/').click()
    await settled([true])
    stage.mockClear()
    cancel().click()
    await vi.waitFor(() => expect(dialog().open).toBe(false))
    expect(stage.mock.calls).toEqual([[{ stage: [], unstage: [2] }]])
  })

  it('keeps what changed when closed with ✘ or Escape (FR-022)', async () => {
    for(const close of [
      () => dialog().querySelector<HTMLButtonElement>(':scope > button.close')!.click(),
      () => userEvent.keyboard('{Escape}'),
    ]) {
      document.body.innerHTML = ''
      stage.mockClear()
      await open()
      await ready()
      boxOf('hat/').click()
      await settled([true, true])
      boxOf('hat/').focus()
      await close()
      await vi.waitFor(() => expect(dialog().open).toBe(false))
      expect(stage).toHaveBeenCalledOnce()
    }
  })
})

describe('PublishDialog, a long list (020 SC-001 – SC-003)', () => {
  /** 25 folders of 4 folders of 9 Spots each, a third of them staged:
   * 1,025 pending, none folded, as no row has over 50 below it. */
  const many = () => {
    const all: Array<ReturnType<typeof spot>> = []
    let id = 1000
    for(let top = 0; top < 25; top++) {
      all.push(spot(id++, [`t${top}`]))
      for(let mid = 0; mid < 4; mid++) {
        all.push(spot(id++, [`t${top}`, `t${top}m${mid}`]))
        for(let leaf = 0; leaf < 9; leaf++) {
          all.push(spot(id++, [`t${top}`, `t${top}m${mid}`, `t${top}m${mid}l${leaf}`]))
        }
      }
    }
    return all.map((each, idx) => (idx % 3 === 0 ? { ...each, staged: true } : each))
  }
  const opened = async () => {
    const all = many()
    pending.mockImplementation(() => Object.assign(
      Promise.resolve({ staged: all.filter(({ staged }) => staged), unstaged: all.filter(({ staged }) => !staged) }),
      { refresh: vi.fn() },
    ))
    await open()
    await vi.waitFor(() => expect(rows()).toHaveLength(1025), { timeout: 5000 })
    return all
  }

  it('shows a row saving at once & ticked within a second (SC-001, SC-002)', async () => {
    const calls = deferred()
    await opened()
    const box = boxOf('t12m2l4/')
    expect(box.checked).toBe(false)
    const start = performance.now()
    box.click()
    await vi.waitFor(() => expect(busy(boxOf('t12m2l4/'))).toBe(true), { interval: 5 })
    expect(performance.now() - start).toBeLessThan(100)
    await vi.waitFor(() => expect(calls).toHaveLength(1))
    calls[0].resolve({ staged: 343 })
    await vi.waitFor(() => {
      expect(busy(boxOf('t12m2l4/'))).toBe(false)
      expect(boxOf('t12m2l4/').checked).toBe(true)
    }, { interval: 5 })
    expect(performance.now() - start).toBeLessThan(1000)
    expect(rows()).toHaveLength(1025)
  })

  it('saves ten rows clicked in a row, each in turn (SC-003)', async () => {
    const all = await opened()
    const picks = all.filter(({ staged }) => !staged).slice(0, 10)
    for(const { path } of picks) boxOf(`${path.at(-1)}/`).click()
    await vi.waitFor(() => (
      expect(picks.map(({ path }) => boxOf(`${path.at(-1)}/`).checked)).toEqual(Array(10).fill(true))
    ), { timeout: 5000 })
    expect(stage.mock.calls).toEqual(picks.map(({ id }) => [{ stage: [id], unstage: [] }]))
    expect(picks.some(({ path }) => busy(boxOf(`${path.at(-1)}/`)))).toBe(false)
  })
})

describe('PublishDialog, on the publisher’s own Kubo', () => {
  const SIGNATURE = `0x${'ab'.repeat(65)}`
  const createdAt = '2026-12-20T00:00:00.000Z'
  let blocks: Array<Uint8Array>
  let message: typeof typedData.message

  beforeEach(async () => {
    blocks = [dagCBOR.encode({ spot: 'hat' }), dagCBOR.encode({ spot: 'ü𝔈' })]
    const spots = (await cidFor(blocks[1])).toString()
    message = { ...typedData.message, spots, previous: '' }
    preparePublish.mockResolvedValue({
      ...ready, typedData: { ...typedData, message }, store: { blocks, createdAt },
    })
    wallet.signTypedData.mockResolvedValue(SIGNATURE)
    kubo.block.put.mockImplementation(async (bytes: Uint8Array) => cidFor(bytes))
  })

  const publish = async (comment = '') => {
    await open()
    await vi.waitFor(() => expect(button('Publish').disabled).toBe(false))
    if(comment) {
      const field = document.querySelector<HTMLInputElement>('dialog#publish input[name="comment"]')!
      field.value = comment
      field.dispatchEvent(new Event('input', { bubbles: true }))
    }
    button('Publish').click()
  }
  const update = async (comment?: string) => (
    encodeUpdate(signedUpdate({ ...message, signature: SIGNATURE, createdAt, comment }))
  )

  it('stores the changes there before asking for a signature', async () => {
    await publish()
    await vi.waitFor(() => expect(wallet.signTypedData).toHaveBeenCalled())
    const puts = kubo.block.put.mock.calls.slice(0, 2).map(([bytes]) => bytes)
    expect(puts).toEqual(blocks)
    expect(kubo.block.put.mock.calls[0][1]).toMatchObject({ format: 'dag-cbor', pin: false })
    expect(Math.max(...kubo.block.put.mock.invocationCallOrder.slice(0, 2)))
    .toBeLessThan(wallet.signTypedData.mock.invocationCallOrder[0])
  })

  it('stores the signed Update there before committing it', async () => {
    const { bytes, cid } = await update('hats')
    commitPublish.mockResolvedValue({ cid: cid.toString(), sequence: 1, device: 'd1' })
    await publish('hats')
    await vi.waitFor(() => expect(commitPublish).toHaveBeenCalled())
    expect(kubo.block.put.mock.calls).toHaveLength(3)
    expect(kubo.block.put.mock.calls[2][0]).toEqual(bytes)
    expect(kubo.block.put.mock.invocationCallOrder[2]).toBeLessThan(commitPublish.mock.invocationCallOrder[0])
  })

  it('pins & announces it from there once committed, whether or not Kubo is on in Settings', async () => {
    const { cid } = await update()
    commitPublish.mockResolvedValue({ cid: cid.toString(), sequence: 1, device: 'd1' })
    expect(settings.useKubo).toBe(false)
    await publish()
    await vi.waitFor(() => expect(mirror).toHaveBeenCalledOnce())
    const [{ ipfs, cid: mirrored, ...rest }] = mirror.mock.calls[0]
    expect(ipfs).toBe(kubo)
    expect(mirrored.toString()).toBe(cid.toString())
    expect(rest).toEqual({ author: typedData.message.author, device: 'd1', sequence: 1 })
    await vi.waitFor(() => expect(receipt().open).toBe(true))
  })

  it('stops, saying so, when the node can’t store the changes', async () => {
    kubo.block.put.mockRejectedValue(new TypeError('Failed to fetch'))
    await publish()
    await vi.waitFor(() => expect(status()).toBe(
      `Storing the changes on your IPFS node at ${settings.ipfsAPI} failed: Failed to fetch`
    ))
    expect(wallet.signTypedData).not.toHaveBeenCalled()
    expect(commitPublish).not.toHaveBeenCalled()
    expect(button('Publish').disabled).toBe(false)
  })

  it('stops before committing when the node can’t store the Update', async () => {
    kubo.block.put
    .mockImplementationOnce(async (bytes: Uint8Array) => cidFor(bytes))
    .mockImplementationOnce(async (bytes: Uint8Array) => cidFor(bytes))
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await publish()
    await vi.waitFor(() => expect(status()).toBe(
      `Storing the changes on your IPFS node at ${settings.ipfsAPI} failed: Failed to fetch`
    ))
    expect(wallet.signTypedData).toHaveBeenCalledOnce()
    expect(commitPublish).not.toHaveBeenCalled()
  })

  it('leaves that node alone when the site’s server stores the changes', async () => {
    preparePublish.mockResolvedValue(ready)
    wallet.signTypedData.mockResolvedValue('0xsigned')
    await publish()
    await vi.waitFor(() => expect(receipt().open).toBe(true))
    expect(kubo.block.put).not.toHaveBeenCalled()
    expect(mirror).not.toHaveBeenCalled()
  })
})
