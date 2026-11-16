import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    resolve: {
      alias: {
        // Stand-ins until Keller answers on the five helper packages (lib/pending/README.md).
        'class-variance-authority': resolve('src/renderer/src/lib/pending/cva.ts'),
        clsx: resolve('src/renderer/src/lib/pending/clsx.ts'),
        'tailwind-merge': resolve('src/renderer/src/lib/pending/tailwind-merge.ts'),
        sonner: resolve('src/renderer/src/lib/pending/sonner.tsx'),
        '@': resolve('src/renderer/src')
      }
    },
    plugins: [react(), tailwindcss()]
  }
})
