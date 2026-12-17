import { argc } from '@celados/argc/vite'
import { harness, ignore } from '@celados/harness'
import { defineConfig } from 'vite-plus'

// Lint, format and staged checks come from harness. The build compiles
// src/docs and commands.md into one executable bundle, dist/skill; `bun:*`
// stays external, lazy command modules stay lazily evaluated.
export default defineConfig({
	...harness(ignore('.lane/**', 'docs/**')),
	plugins: [argc({ entry: 'src/index.ts', target: 'node' })],
	ssr: { noExternal: true },
	build: {
		ssr: 'src/main.ts',
		outDir: 'dist',
		emptyOutDir: false,
		minify: true,
		rolldownOptions: {
			external: [/^bun:/],
			output: { entryFileNames: 'skill', codeSplitting: false },
		},
	},
})
