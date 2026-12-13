import { defineConfig } from 'eslint/config'
import tseslint from '@electron-toolkit/eslint-config-ts'
import eslintConfigPrettier from '@electron-toolkit/eslint-config-prettier'
import eslintPluginReact from 'eslint-plugin-react'
import eslintPluginReactHooks from 'eslint-plugin-react-hooks'
import eslintPluginReactRefresh from 'eslint-plugin-react-refresh'

export default defineConfig(
  // components/ui and hooks are shadcn's code, copied from the wireframe; like the wireframe, lint skips them.
  {
    ignores: [
      '**/node_modules',
      '**/dist',
      '**/out',
      'src/renderer/src/components/ui',
      'src/renderer/src/hooks'
    ]
  },
  tseslint.configs.recommended,
  eslintPluginReact.configs.flat.recommended,
  eslintPluginReact.configs.flat['jsx-runtime'],
  {
    settings: {
      react: {
        version: 'detect'
      }
    }
  },
  {
    files: ['**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': eslintPluginReactHooks,
      'react-refresh': eslintPluginReactRefresh
    },
    rules: {
      ...eslintPluginReactHooks.configs.recommended.rules,
      ...eslintPluginReactRefresh.configs.vite.rules
    }
  },
  // The screens are React components copied from the wireframe, which lets TypeScript infer what a
  // component or hook returns. Like the wireframe, a page keeps its small helpers in its own file, so
  // fast refresh reloads those files whole. That's how these files are meant to be, so the rule is
  // off here: 49 standing warnings hid the ones worth reading.
  {
    files: ['src/renderer/**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off',
      'react-refresh/only-export-components': 'off'
    }
  },
  // Scripts run by Node as they are, in plain JavaScript, can't say what a function returns.
  {
    files: ['scripts/**/*.mjs'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off' }
  },
  eslintConfigPrettier
)
