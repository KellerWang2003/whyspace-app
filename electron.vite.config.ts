import { execFileSync } from 'child_process'
import { resolve } from 'path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { jevDevProxy } from './scripts/jev-dev-proxy'

// When this code was committed, which is how the app tells newer screens from older ones (src/main/screens/).
function committedAt(): number {
  try {
    return Number(execFileSync('git', ['show', '-s', '--format=%ct', 'HEAD'], { encoding: 'utf8' }))
  } catch {
    return Math.floor(Date.now() / 1000)
  }
}

export default defineConfig({
  main: { define: { __SCREENS_BUILD__: String(committedAt()) } },
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@': resolve('src/renderer/src')
      }
    },
    plugins: [react(), tailwindcss(), jevDevProxy()]
  }
})
