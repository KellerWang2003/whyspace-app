// Lets Node run the connector's TypeScript as it is, for the tests. The code imports its own files
// as './x.js', which is what they are called once Vercel has built them, so here a './x.js' that
// isn't there falls back to './x.ts'.
import { registerHooks } from 'node:module'

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (error?.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\/.*\.js$/.test(specifier))
        return nextResolve(specifier.replace(/\.js$/, '.ts'), context)
      throw error
    }
  }
})
