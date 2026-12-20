import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

const importsOf = async (file: string) => (
  [...(await readFile(new URL(file, import.meta.url), 'utf8'))
  .matchAll(/^import .* from '([^']+)'/gm)]
  .map(([, from]) => from)
)

// The peer is bundled without SvelteKit, so what it imports can’t reach `$app`.
describe.each(['./devices.ts', './received.ts', './kubo.ts', '../gossip.ts'])('%s', (file) => {
  it('imports nothing from `$app` or the settings', async () => {
    const imports = await importsOf(file)
    expect(imports.filter((from) => from.startsWith('$app') || from.includes('settings'))).toEqual([])
  })
})
