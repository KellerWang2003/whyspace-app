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

The connector holds no key that can read anything by itself. Each call goes to one of the database's `connector_...` functions with the token the member's tool sent, so the database's access rules decide what comes back. A tool's token can call those functions and nothing else in the database (`supabase/migrations`, `connector_for_ai_tools`).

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

Supabase's sign-in server has to be on for tools to connect: Authentication › OAuth Server, with the Authorization Path `/oauth/consent` and dynamic client registration allowed.
