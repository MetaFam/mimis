/** Longer text would stall the page, so only its start is shown. */
export const TEXT_LIMIT = 512 * 1024

/** The text at `url`, reading no more than `limit` bytes of it. */
export async function readText(
  url: string, { limit = TEXT_LIMIT, signal }: { limit?: number, signal?: AbortSignal } = {},
) {
  const response = await fetch(url, { signal })
  if(!response.ok) throw new Error(`The IPFS gateway answered “${response.status}”.`)
  const decoder = new TextDecoder()
  let text = ''
  let left = limit
  const reader = response.body?.getReader()
  while(reader) {
    const { done, value } = await reader.read()
    if(done) break
    // Streamed, so a character split by a chunk, or by the limit, isn’t garbled.
    text += decoder.decode(value.subarray(0, left), { stream: true })
    if(value.length > left) {
      await reader.cancel()
      return { text, truncated: true }
    }
    left -= value.length
  }
  return { text: text + decoder.decode(), truncated: false }
}
