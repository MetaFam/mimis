import { defineConfig } from 'vitest/config'
import { playwright } from '@vitest/browser-playwright'
// import adapter from '@sveltejs/adapter-cloudflare'
// import adapter from '@sveltejs/adapter-node'
import adapter from '@sveltejs/adapter-vercel'
import { sveltekit } from '@sveltejs/kit/vite'
import { svelteDevtools } from '@sveltejs/vite-devtools-svelte'

export default defineConfig({
  devtools: { apply: 'serve' },
	plugins: [
		svelteDevtools(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) => filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
				experimental: { async: true }
			},
			adapter: adapter(),
			experimental: { remoteFunctions: true }
		}),
	],
	// Imported only lazily, by `#lib/ens.ts`, so found too late otherwise:
	// found mid-run, it reloads the page under a test.
	optimizeDeps: { include: ['viem/chains'] },
	test: {
		expect: { requireAssertions: true },
		projects: [
			{
				extends: './vite.config.ts',
				test: {
					name: 'client',
					browser: {
						enabled: true,
						provider: playwright(),
						instances: [{ browser: 'chromium', headless: true }]
					},
					include: ['src/**/*.svelte.{test,spec}.{js,ts}'],
					exclude: ['src/lib/server/**'],
					setupFiles: ['src/vitest.browser-setup.ts']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					// The graph tests share one BerkeleyDB-backed JanusGraph,
					// whose locks deadlock transactions from parallel files.
					fileParallelism: false,
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
