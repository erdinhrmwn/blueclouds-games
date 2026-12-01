import { fileURLToPath } from 'node:url'
import adapter from '@sveltejs/adapter-node'
import { sveltekit } from '@sveltejs/kit/vite'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: {
    // Card art lives in contracts/cards, shared by the game and the backoffice (see lib/card-art.ts).
    alias: { '@cards': fileURLToPath(new URL('../../contracts/cards', import.meta.url)) },
  },
  plugins: [
    tailwindcss(),
    sveltekit({
      compilerOptions: {
        // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true,
      },
      adapter: adapter(),
      // One .env for the whole repo, at the root.
      env: { dir: fileURLToPath(new URL('../..', import.meta.url)) },
    }),
  ],
})
