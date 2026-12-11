// The web app: the same renderer as the desktop app, built for the browser and hosted on Vercel at
// app.whyspace.app. `npm run dev:web` serves it and `npm run build:web` builds it into out/web.
// It reads the same RENDERER_VITE_ variables as the desktop app: from .env.local here, and from the
// Vercel project's environment variables there. Keep the renderer settings in step with
// electron.vite.config.ts.
import { resolve } from 'path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { jevDevProxy } from './scripts/jev-dev-proxy'

export default defineConfig({
  root: resolve('src/renderer'),
  envDir: resolve('.'),
  envPrefix: 'RENDERER_VITE_',
  resolve: {
    alias: {
      '@': resolve('src/renderer/src')
    }
  },
  plugins: [react(), tailwindcss(), jevDevProxy()],
  build: {
    outDir: resolve('out/web'),
    emptyOutDir: true,
    rollupOptions: {
      // The app, and Google Drive's picker on a page of its own (src/renderer/drive-pick.html), which the desktop app
      // opens in the browser too. Only the web app has it.
      input: {
        main: resolve('src/renderer/index.html'),
        'drive-pick': resolve('src/renderer/drive-pick.html')
      }
    }
  }
})
