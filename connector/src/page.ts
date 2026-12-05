// What a person sees when they open the connector's address in a browser: what it is and where the
// steps are. It is one small page outside the app, so its few colors are copied from the app's
// theme (styles/globals.css): the paper sheet on the gray layer.
import { APP_URL } from './env.js'

const escape = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** `address` is the connector's own, as the person typed it. */
export function statusPage(problem: string | null, address: string): Response {
  const body = problem
    ? `<h1>The connector isn't set up yet.</h1><p>${escape(problem)}</p>`
    : `<h1>This is Whyspace's connector.</h1>
<p>It lets AI tools like Claude and ChatGPT read what your team decided and log new decisions as you chat. Add this address in your AI tool:</p>
<p><code>${escape(address)}</code></p>
<p><a href="${escape(APP_URL)}/#/settings/connectors">Open Connectors in Whyspace for the steps.</a></p>`
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Whyspace connector</title>
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f0f0ec; color: oklch(0.145 0 0); font: 16px/1.5 ui-sans-serif, system-ui, sans-serif; }
  main { box-sizing: border-box; width: min(32rem, calc(100vw - 2rem)); padding: 2rem; background: #fdfdfc; border: 1px solid oklch(0.922 0 0); border-radius: 1rem; }
  h1 { margin: 0 0 0.75rem; font: 400 1.5rem/1.25 'Geist Serif', 'Times New Roman', Times, serif; }
  p { margin: 0.75rem 0 0; }
  code { display: inline-block; padding: 0.25rem 0.5rem; background: #f0f0ec; border-radius: 0.5rem; font: 0.875rem ui-monospace, SFMono-Regular, Menlo, monospace; }
  a { color: inherit; }
</style>
</head>
<body><main>${body}</main></body>
</html>`
  return new Response(html, {
    status: problem ? 503 : 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"
    }
  })
}
