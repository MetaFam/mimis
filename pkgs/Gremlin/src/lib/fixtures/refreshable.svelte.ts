/**
 * A query as SvelteKit gives one, for tests: a thenable, re-read on each
 * refresh, whose refresh redraws whatever awaits it.
 */
export class Refreshable<T> {
  #promise = $state.raw<Promise<T>>(Promise.withResolvers<T>().promise)
  // A derived, as SvelteKit’s is, so awaiting it tracks the promise.
  #then = $derived.by(() => {
    const promise = this.#promise
    return promise.then.bind(promise)
  })

  constructor(public load: () => T) {
    this.#promise = Promise.resolve(load())
  }

  get then() {
    return this.#then
  }

  refresh() {
    this.#promise = Promise.resolve(this.load())
    return this.#promise.then(() => {})
  }
}
