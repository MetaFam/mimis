/**
 * A remote query as SvelteKit’s client gives one: every call shares the
 * answer `answer` last gave, until `refresh()` asks again, as a query
 * still held somewhere does.
 */
export const fakeQuery = <T>(answer: () => Promise<T>) => {
  let kept: Promise<T> | null = null
  return () => ({
    async refresh() {
      kept = answer()
      await kept
    },
    then<A = T, B = never>(
      resolve?: (value: T) => A | PromiseLike<A>,
      reject?: (reason: unknown) => B | PromiseLike<B>,
    ) {
      kept ??= answer()
      return kept.then(resolve, reject)
    },
  })
}
