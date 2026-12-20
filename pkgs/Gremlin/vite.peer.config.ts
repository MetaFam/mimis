import { defineConfig } from 'vite'

// The peer runs on Node alone, without SvelteKit, so everything it
// imports is bundled into one file.
export default defineConfig({
  build: {
    ssr: 'src/peer/main.ts',
    outDir: 'build/peer',
    target: 'node24',
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'main.js' } },
  },
  ssr: { noExternal: true },
})
