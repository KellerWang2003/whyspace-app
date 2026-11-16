/// <reference types="vite/client" />

interface ImportMetaEnv {
  // From .env.local (never committed). See .env.example.
  readonly RENDERER_VITE_SUPABASE_URL?: string
  readonly RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY?: string
  // Another address for the Whyspace connector than https://mcp.whyspace.app (lib/tools.ts).
  readonly RENDERER_VITE_MCP_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
