// Makes the app that `npm run dev` opens on a Mac say "Whyspace" and show the Whyspace icon, instead of
// "Electron" and Electron's atom. In dev, macOS reads the Dock name, the menu bar name and the Dock icon
// from the Electron.app inside node_modules, not from our code, so this patches that copy: its Info.plist
// name and its electron.icns (replaced by build/icon.icns, the same icon the built app uses). It also
// adds whyspace:// to its Info.plist, as macOS only sends an app the links its Info.plist names, so the
// dev app gets the sign-ins the browser hands back (src/main/app-links.ts).
//
// It runs after `npm install` and before `npm run dev`, does nothing when the copy is already patched or
// when this isn't a Mac, and never fails either command. Reinstalling Electron undoes it, and the next
// `npm run dev` patches it again. The built app (electron-builder) takes its name and icon from
// electron-builder.yml and build/, so it doesn't need this.

// Plain JavaScript, so Node runs it as it is: there are no types to write.
/* eslint-disable @typescript-eslint/explicit-function-return-type */

import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, readFileSync, utimesSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const NAME = 'Whyspace'
// The links that bring the browser's sign-ins back (APP_SCHEME in src/main/app-links.ts).
const SCHEME = 'whyspace'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function brand() {
  if (process.platform !== 'darwin') return

  // node_modules/electron/path.txt says where the app is ("Electron.app/Contents/MacOS/Electron").
  // Read it directly: require('electron') would download Electron if it's missing.
  const electronDir = dirname(createRequire(import.meta.url).resolve('electron/package.json'))
  const pathFile = join(electronDir, 'path.txt')
  if (!existsSync(pathFile)) return
  const executable = readFileSync(pathFile, 'utf8').trim()
  const bundle = join(electronDir, 'dist', executable.slice(0, executable.indexOf('.app') + 4))
  const plist = join(bundle, 'Contents', 'Info.plist')
  if (!existsSync(plist)) return

  const read = (key) => {
    try {
      return execFileSync('plutil', ['-extract', key, 'raw', '-o', '-', plist]).toString().trim()
    } catch {
      return ''
    }
  }
  const iconName = read('CFBundleIconFile') || 'electron.icns'
  const icon = join(
    bundle,
    'Contents',
    'Resources',
    iconName.endsWith('.icns') ? iconName : `${iconName}.icns`
  )
  const ourIcon = join(root, 'build', 'icon.icns')

  const named = read('CFBundleName') === NAME && read('CFBundleDisplayName') === NAME
  const iconed = existsSync(icon) && readFileSync(icon).equals(readFileSync(ourIcon))
  const linked = read('CFBundleURLTypes.0.CFBundleURLSchemes.0') === SCHEME
  if (named && iconed && linked) return

  for (const key of ['CFBundleName', 'CFBundleDisplayName']) {
    execFileSync('plutil', ['-replace', key, '-string', NAME, plist])
  }
  copyFileSync(ourIcon, icon)
  execFileSync('plutil', [
    '-replace',
    'CFBundleURLTypes',
    '-json',
    JSON.stringify([{ CFBundleURLName: NAME, CFBundleURLSchemes: [SCHEME] }]),
    plist
  ])

  // Electron's download isn't signed with a seal over its files today. If a later one is, sign it again
  // for this Mac only, so the changed files still match.
  if (existsSync(join(bundle, 'Contents', '_CodeSignature'))) {
    try {
      execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'ignore' })
    } catch {
      // Unsigned is fine for a dev copy launched from the terminal.
    }
  }

  // Tell macOS the app changed, so the Dock and Finder drop the old name and icon they remember.
  const now = new Date()
  utimesSync(bundle, now, now)
  try {
    execFileSync(
      '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister',
      ['-f', bundle],
      { stdio: 'ignore' }
    )
  } catch {
    // Only a cache: the Dock catches up on its own.
  }

  console.log(
    `The dev app is now called ${NAME}, with the Whyspace icon, and opens whyspace:// links.`
  )
}

try {
  brand()
} catch (error) {
  console.warn(`Couldn't brand the dev app as ${NAME}, so it shows as Electron:`, error.message)
}
