import { spawnSync } from 'node:child_process'

// Where the private key that signs small updates is kept: one item in the Mac's keychain (./screens-key.mjs).
export const SERVICE = 'whyspace-screens-key'
export const ACCOUNT = 'whyspace'

export function privateKeyText() {
  const found = spawnSync(
    'security',
    ['find-generic-password', '-a', ACCOUNT, '-s', SERVICE, '-w'],
    {
      encoding: 'utf8'
    }
  )
  return found.status === 0 ? found.stdout.trim() : null
}
