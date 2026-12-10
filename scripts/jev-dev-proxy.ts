// Jev on the testing page, only in `npm run dev` and `npm run dev:web`. Jev is TypeSafe's decision
// model (https://typesafe.ai): it answers yes-or-no, pick-one and rate-it questions with
// probabilities, and writes no text. The testing page tries it beside Bobbin's own checks.
//
// The page never holds the key. It posts its questions to /__dev/jev on the dev server, and this
// adds TYPESAFE_API_KEY from .env.local, which has no RENDERER_VITE_ prefix, so Vite never puts it in
// the page. `apply: 'serve'` keeps it out of every build: the desktop app, the web app and Vercel
// never have this path. If Jev ever goes live, it goes through the duet function like Claude, with
// the key as a Supabase secret.
import type { Plugin } from 'vite'
import { loadEnv } from 'vite'

const PATH = '/__dev/jev'
const MODEL = 'jev-1.14.0'

export function jevDevProxy(): Plugin {
  let env: Record<string, string> = {}
  return {
    name: 'whyspace-jev-dev-proxy',
    apply: 'serve',
    configResolved(config) {
      env = loadEnv(config.mode, config.envDir || process.cwd(), '')
    },
    configureServer(server) {
      server.middlewares.use(PATH, (req, res) => {
        const reply = (status: number, body: unknown): void => {
          res.statusCode = status
          res.setHeader('Content-Type', 'application/json')
          res.end(JSON.stringify(body))
        }
        if (req.method !== 'POST') return reply(405, { error: 'Post questions to Jev.' })
        const key = env.TYPESAFE_API_KEY || process.env.TYPESAFE_API_KEY
        if (!key)
          return reply(503, {
            error: 'Add TYPESAFE_API_KEY to .env.local, then start npm run dev again.'
          })
        const base = (
          env.TYPESAFE_API_URL ||
          process.env.TYPESAFE_API_URL ||
          'https://api.typesafe.ai'
        ).replace(/\/+$/, '')
        const chunks: Buffer[] = []
        req.on('data', (c: Buffer) => chunks.push(c))
        req.on('end', () => {
          void (async () => {
            try {
              const asked = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
              const sent = await fetch(`${base}/v1/systemone`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  model: env.TYPESAFE_MODEL || process.env.TYPESAFE_MODEL || MODEL,
                  ...asked
                }),
                signal: AbortSignal.timeout(30_000)
              })
              const text = await sent.text()
              res.statusCode = sent.status
              res.setHeader('Content-Type', 'application/json')
              res.end(text || '{}')
            } catch (e) {
              reply(502, { error: e instanceof Error ? e.message : 'Jev couldn’t be reached.' })
            }
          })()
        })
      })
    }
  }
}
