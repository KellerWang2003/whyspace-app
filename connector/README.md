# Whyspace connector

Lets AI tools like Claude and ChatGPT read what your team decided, and log new decisions as you chat. It runs on Vercel at mcp.whyspace.app and speaks MCP.

## What it offers

Four tools: `list_projects`, `find_decisions`, `get_decision` and `log_decision`. Nothing confirms or deletes.

A logged decision is saved as a guess, "Decided by" the member, until they confirm it in Whyspace. Every `log_decision` answer carries the confirmed decisions that share its words and what to do about them, so the tool can stop and ask about a clash. The connector sends that back itself. It never depends on the tool remembering to look.

## How it's built

- `api/mcp.ts` is the address. It checks the token, then hands the request to the tools.
- `api/resource.ts` tells a tool where to sign in: Supabase's sign-in server.
- `src/server.ts` has the four tools.
- `src/words.ts` has everything an AI tool reads: when to log, when to ask, and what each tool is for. This is the capture model, so change it with care.
- `src/whyspace.ts` has every call to the database.

The connector holds no key that can read anything by itself. Each call goes to one of the database's `connector_...` functions with the token the member's tool sent, so the database's access rules decide what comes back. A tool's token can call those functions and nothing else in the database (`supabase/migrations`, `connector_for_ai_tools` and `connector_request_check`).

## How a tool connects

1. In Whyspace, Settings › Connectors › Connect shows this address to paste into Claude or ChatGPT.
2. The tool registers itself with Supabase's sign-in server and sends the member to `app.whyspace.app/oauth/consent`. They sign in and press Allow (`src/renderer/src/screens/allow-tool.tsx`). Only Claude, ChatGPT and apps on the member's own computer can be allowed.
3. The tool calls the connector with its token. The first time, the member gets the email "Claude can now use your Whyspace": the connector asks the Edge Function `supabase/functions/tool-connected` for it, once for each connection.
4. What the tool logs shows in Whyspace on Today, under "From your AI tools", one card a chat. The member confirms there.

Disconnect, in Settings › Connectors › Manage, turns the tool away at its next call.

## Check it

```
cd connector
npm install
npm run typecheck
npm test
```

The tests stand the connector on a made-up Supabase, so nothing leaves your computer.

## Deploy it

Vercel builds this folder as its own project, with Root Directory `connector` and two variables:

- `SUPABASE_URL`: the project address, like `https://your-project-ref.supabase.co`.
- `SUPABASE_PUBLISHABLE_KEY`: the publishable key, the same one the app ships with. Never the secret key.

`APP_URL` is optional. It is where links to a decision point, and it defaults to `https://app.whyspace.app`.

The Vercel project, `whyspace-connector`, isn't linked to GitHub on purpose: a push never changes what AI tools talk to. Deploy it by hand from a commit that passed the checks above.

Supabase's sign-in server has to be on for tools to connect: Authentication › OAuth Server, with the Authorization Path `/oauth/consent` and dynamic client registration allowed. The Site URL (Authentication › URL Configuration) stays `https://app.whyspace.app`.

The email comes from the Edge Function `tool-connected`. It is deployed with JWT verification off, because it checks the tool's token itself, the way the connector does. It sends through Resend, so it needs the `RESEND_API_KEY` secret (Supabase › Edge Functions › Secrets). Until that is there it answers 503, marks nothing as sent, and the email goes out the next time the tool says hello.

## See that it's live

- `https://mcp.whyspace.app` in a browser shows a short page that says what this is.
- `https://mcp.whyspace.app/.well-known/oauth-protected-resource` names Supabase's sign-in server.
- In `npm run dev`, the app's testing page (`#/test`) says whether sign-in for AI tools is on, lists your connected tools and shows what they logged.
