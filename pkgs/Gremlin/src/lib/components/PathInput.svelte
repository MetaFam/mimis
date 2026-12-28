<script lang="ts">
  import { untrack } from 'svelte'
  import { listing } from '#lib/remotes/listing.remote.js'
  import { published as readPublished } from '#lib/remotes/published.remote.js'
  import type { Reference } from '#lib/links.js'
  import { shortened } from '#lib/names.js'
  import { completed, nameAt, pathOf, startsWith } from '#lib/typedPath.js'

  type Suggestion = { name: string, folder: boolean }

  let {
    text: initial,
    published,
    go,
    close,
  }: {
    text: string
    /** The tree to suggest from, if it isn’t the user’s own. */
    published: Reference | null
    go: (path: Array<string>) => void
    /** Shows the crumbs again. May be called more than once. */
    close: () => void
  } = $props()

  const uid = $props.id()
  let input = $state<HTMLInputElement>()
  let before = $state<HTMLElement>()
  let list = $state<HTMLElement>()
  let barWidth = $state(0)
  let windowWidth = $state(0)
  let text = $state(untrack(() => initial))
  let caret = $state(untrack(() => initial.length))
  /** Whether suggestions are wanted: from the start, if it starts at a folder’s “/”. */
  let open = $state(untrack(() => initial.endsWith('/')))
  let found = $state.raw<{ folder: string, entries: Array<Suggestion> }>()
  /** Where the cursor is, from the bar’s start. */
  let x = $state(0)
  /** Whether the start of the text is scrolled out of view. */
  let elided = $state(false)

  const name = $derived(nameAt(text, caret))
  const folder = $derived(name.folder.join('/'))
  const typed = $derived(name.typed)
  const matches = $derived(
    open && found?.folder === folder
    ? found.entries.filter(({ name }) => startsWith(name, typed))
    : []
  )
  const showing = $derived(matches.length > 0)
  /** The highlighted match, until what’s typed or read changes. */
  let active = $derived.by<number | null>(() => {
    void [open, found, folder, typed]
    return null
  })

  async function entriesAt(path: Array<string>): Promise<Array<Suggestion>> {
    const reference = published
    const suggestions = (children: Array<{ name: string, container: boolean, contents: Array<unknown> }>) => (
      children.map(({ name, container, contents }) => (
        { name, folder: container || contents.length === 0 }
      ))
    )
    if(reference?.author == null) {
      const { children, walks } = await listing({ path })
      if(!walks) return suggestions(children)
    }
    // Asked after an `await`, so it can’t be followed: read untracked.
    const result = await untrack(() => readPublished({ ...reference, path }).then((result) => result))
    if('children' in result) return suggestions(result.children)
    if('entries' in result) return result.entries.map(({ name }) => ({ name, folder: true }))
    return []
  }

  $effect(() => {
    if(!open) return
    const asked = folder
    let live = true
    entriesAt(pathOf(asked)).then(
      (entries) => {
        if(live) found = { folder: asked, entries }
      },
      // A path that’s still being typed often leads nowhere yet.
      () => {},
    )
    return () => {
      live = false
    }
  })

  /** How far into the whole text the cursor is, & the space kept clear before it. */
  const measured = () => ({
    at: before!.getBoundingClientRect().width,
    gutter: parseFloat(getComputedStyle(input!).paddingLeft),
  })

  function locate() {
    const { at, gutter } = measured()
    x = gutter + at - input!.scrollLeft
    elided = input!.scrollLeft > 0
  }

  $effect(() => {
    void [text, caret, matches, barWidth, windowWidth]
    const { at, gutter } = measured()
    const { left, right, width } = input!.getBoundingClientRect()
    const wide = list?.getBoundingClientRect().width ?? 0
    const edge = document.documentElement.clientWidth
    // Told by the text unscrolled, so that scrolling it can’t change the answer.
    const fits = left + gutter + at + wide <= edge
    // A pixel over, since scrolling is by whole ones.
    const reserved = fits ? 0 : Math.max(0, wide - (edge - right) + 1)
    // An input scrolls its text to keep the cursor in what its padding leaves.
    input!.style.paddingRight = `${reserved}px`
    // Chromium & Firefox do so at the next key, but not for the padding alone.
    const room = width - gutter - reserved - 1
    if(at - input!.scrollLeft > room) input!.scrollLeft = at - room
    locate()
  })

  const focused = (input: HTMLInputElement) => {
    input.focus()
    input.setSelectionRange(input.value.length, input.value.length)
  }

  function follow({ value, selectionStart }: HTMLInputElement) {
    text = value
    caret = selectionStart ?? value.length
  }

  function complete(suggestion: Suggestion) {
    const next = completed(text, name, suggestion)
    input!.value = next.text
    input!.setSelectionRange(next.caret, next.caret)
    follow(input!)
    open = true
  }

  function submit() {
    if(text !== initial) go(pathOf(text))
    close()
  }

  function step(by: 1 | -1) {
    const { length } = matches
    active = ((active ?? (by > 0 ? -1 : length)) + by + length) % length
  }

  function onkeydown(evt: KeyboardEvent) {
    if(evt.isComposing || evt.shiftKey || evt.ctrlKey || evt.altKey || evt.metaKey) return
    switch(evt.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        // Or else the cursor goes to an end of the text.
        evt.preventDefault()
        if(showing) step(evt.key === 'ArrowDown' ? 1 : -1)
        else if(evt.key === 'ArrowDown') open = true
        break
      case 'Tab':
        if(!showing) break
        evt.preventDefault()
        complete(matches[active ?? 0])
        break
      case 'Enter':
        if(active != null) complete(matches[active])
        submit()
        break
      case 'Escape':
        if(showing) open = false
        else close()
        break
    }
  }

  function onblur() {
    // Still the active element when it’s the window that has lost focus.
    if(document.activeElement !== input) close()
  }

  const optionId = (idx: number) => `${uid}-${idx}`
</script>

<svelte:window bind:innerWidth={windowWidth}/>

<div bind:clientWidth={barWidth}>
  {#if elided}
    <span class="elided" aria-hidden="true">…</span>
  {/if}
  <input
    {@attach focused}
    bind:this={input}
    value={text}
    role="combobox"
    aria-label="Path"
    aria-autocomplete="list"
    aria-expanded={showing}
    aria-controls={showing ? `${uid}-list` : undefined}
    aria-activedescendant={active == null ? undefined : optionId(active)}
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
    oninput={({ currentTarget }) => {
      follow(currentTarget)
      open = true
    }}
    onselectionchange={({ currentTarget }) => follow(currentTarget)}
    onscroll={() => {
      // It may come once the input has gone.
      if(input) locate()
    }}
    {onkeydown}
    {onblur}
  />
  <span class="before" aria-hidden="true" bind:this={before}>{text.slice(0, caret)}</span>
  {#if showing}
    <ul
      bind:this={list}
      id="{uid}-list"
      role="listbox"
      aria-label="Completions"
      style:left="{x}px"
      onmousedown={(evt) => evt.preventDefault()}
    >
      {#each matches as match, idx (match.name)}
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li
          {@attach (option) => {
            if(active === idx) option.scrollIntoView({ block: 'nearest' })
          }}
          id={optionId(idx)}
          role="option"
          aria-selected={active === idx}
          title={match.name}
          onclick={() => complete(match)}
        >{shortened(match.name)}</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  div {
    /* As tall as the crumbs, so what’s below stays put. */
    --pad: 0.6em;
    --gutter: 1.25em;

    position: relative;
  }

  input, ul {
    box-sizing: border-box;
  }

  .elided {
    position: absolute;
    inset: 0 auto auto 0;
    width: var(--gutter);
    padding-block: var(--pad);
    text-align: center;
    pointer-events: none;
  }

  input {
    display: block;
    width: 100%;
    padding: var(--pad) 0 var(--pad) var(--gutter);
    border: none;
    background: transparent;
    color: inherit;
    font: inherit;
  }

  .before {
    /* Fixed, so a long path doesn’t widen the page. */
    position: fixed;
    inset: 0 auto auto 0;
    visibility: hidden;
    white-space: pre;
  }

  ul {
    position: absolute;
    top: 100%;
    /* Over the file browser’s view buttons. */
    z-index: 2;
    margin: 0;
    padding: 0.25em 0;
    width: max-content;
    max-width: min(24em, 60%);
    max-height: 50dvh;
    overflow: hidden auto;
    list-style: none;
    border: 1px solid #9996;
    border-radius: 0 0 0.25em 0.25em;
    background-color: Canvas;
    color: CanvasText;
  }

  li {
    padding: 0.2em 0.5em;
    white-space: pre;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;

    &:hover {
      background-color: #9994;
    }

    &[aria-selected="true"] {
      background-color: Highlight;
      color: HighlightText;
    }
  }
</style>
