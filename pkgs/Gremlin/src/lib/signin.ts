/**
 * What to tell the visitor about a sign-in that didn’t finish: a
 * wallet’s refusal, EIP-1193’s 4001, may be the error or its cause.
 */
export function noteFor(err: unknown) {
  const seen = new Set<unknown>()
  for(let at = err; at != null && typeof at === 'object' && !seen.has(at); at = (at as { cause?: unknown }).cause) {
    seen.add(at)
    if((at as { code?: unknown }).code === 4001) return 'Sign-in was cancelled.'
  }
  return 'Sign-in failed. Please try again.'
}
