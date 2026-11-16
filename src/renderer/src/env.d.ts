/// <reference types="vite/client" />

interface ImportMetaEnv {
  // From .env.local (never committed). See .env.example.
  readonly RENDERER_VITE_SUPABASE_URL?: string
  readonly RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY?: string
  // The Whyspace connector's address, once it's live. Settings › Connectors shows it.
  readonly RENDERER_VITE_MCP_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
