# Whyspace connector

Lets AI tools like Claude and ChatGPT read what your team decided, log new decisions as you chat, keep your team's docs in Whyspace, always at their newest version, start or archive projects, add or archive threads, and find, add and change tasks. It runs on Vercel at mcp.whyspace.app and speaks MCP.

## What it offers

Eighteen tools. For projects: `list_projects`, `create_project` and `archive_project`. For threads: `create_thread` and `archive_thread`. For decisions: `find_decisions`, `get_decision`, `log_decision` and `answer_clash`. For tasks: `find_tasks`, `get_task`, `create_task` and `update_task`. For docs and the rest of a project's artifacts: `find_artifacts`, `get_artifact`, `save_artifact` and `update_artifact`. For Who's on what: `working_on`, where a tool says what it's working on in a project (shown to everyone in it for 30 minutes, or until it says it's done); every read or save in a project keeps that showing for 15 more minutes, and a save starts it when nothing was showing. Nothing deletes.

A tool can only do what its member can do in Whyspace, and the database checks it each time. Starting a project and archiving one are for members of the workspace, never for someone with limited access. `create_project` works like New project in Whyspace: every member is in the new project, and it's pinned in the member's sidebar. A project with the same name in that workspace comes back instead of a second one. `archive_project` takes a project out of everyone's sidebar and lists, with everything in it kept, or brings it back with `bring_back`. The tool checks with the person before it archives, and Whyspace shows who archived the project and through which tool. `list_projects` lists the member's workspaces with their access in each, so a tool knows where it may start a project, and their archived projects apart, so it can bring one back. Each project comes with `where_it_stands`, between its brief and its threads: its context doc, the same text as Where it stands on its Home (what the work is for, where it stands and what's still open), so a tool catches up on a project before it advises, and the answer says to read it as the team's words (`supabase/migrations/20261209000000_ai_tools_read_where_it_stands.sql`, Keller, Dec 8). Threads work as they do in Whyspace, for anyone in the project, limited access included. `create_thread` adds one at the end of the project's threads, with the next color nobody uses yet, and a thread with the same name in that project comes back instead of a second one. `archive_thread` takes a thread out of the project's sidebar, with its page and everything in it kept, or brings it back with `restore`. `list_projects` lists each project's archived threads apart, so a tool can restore one. Neither works in an archived project. Tasks work as they do in Whyspace too, for anyone in the project, limited access included (`supabase/migrations/20261207040000_ai_tools_manage_tasks.sql`). `find_tasks` lists open tasks by default, soonest due first, across projects or in one project or thread, narrowed by words, a person (`me`, `nobody` or a name), a status and a due date. `create_task` adds one like New task, on the member unless the tool names people, and the same title still open in the same place comes back instead of a second one. `update_task` changes what the task window changes: To do, In progress or Done, who it's on, the title, description, thread and due date, and a comment in the member's name. A tool names people as the member does, and the database finds them in the project, or says who is in it. Nothing deletes a task, and nothing changes one in an archived project.

A logged decision is decided the moment it's logged, "Decided by" the member. Nothing waits to be confirmed, and the member can edit or archive it in Whyspace.

The why is only what the member said. The tool never asks for one and never makes one up, and they can add one in Whyspace. An open question is logged only when they ask for one: `log_decision` with `open` saves the question with no why, through `connector_log_question`, and logging it again with its `decision_id` and the answer decides it. Whyspace checks a question for clashes once it is decided, and a decided one never goes back to open.

Whyspace is the one judge of clashes. While a decision is logged, the connector asks Whyspace's `duet` function to check it against every decided one in the project, and the answer goes back with `log_decision`: the decided one it goes against, how the two clash in one sentence, and what to do next. The tool never judges a clash itself, and it never depends on the tool remembering to look. The tool stops, tells the person, and saves what they choose with `answer_clash`:

- `use_theirs`: they follow the decision already made. Their decision is reworded to follow it (`new_title`), or dropped. Nothing shows as a clash.
- `use_mine`: they keep theirs, with their reason. The decision gets the ▲ Clash mark, and both people see it in Whyspace until they settle it there.
- `ask_why`: they want to ask their teammate first. Whyspace brings the two of them into a chat with both decisions, and both see the clash.
- `not_a_clash`: the two don't really conflict. Nothing shows as a clash, it counts as a wrong alarm, and Whyspace doesn't raise the pair again unless one of the decisions changes.

Until the person answers, only they see the clash: it waits under Needs you in Whyspace too, in case the chat ends first. When the check can't run (the workspace's owner switched AI off, or it didn't answer in time), the decision is logged without it.

Whyspace holds the newest version of every doc kept there, whichever tool or person saved it. A doc that lives only in a chat is saved as a copy, with its whole Markdown; work that has a home of its own, like a Figma file or a Google Doc, is saved as a link. Every change to a copy is a new version, saved with who saved it, through which tool and a short note, so the team sees each one in the doc's drawer.

A doc is saved exactly as it was written, never as a summary: its tables as Markdown tables, its links as links, and its pictures. A tool sends a picture in `pictures` beside the text, as an SVG drawing or a PNG, JPEG, WebP or GIF in base64, and puts `![what it shows](name)` where it goes. A picture already on the web (`![..](https://...)`) or written into the text as a `data:` link is copied too. Whyspace keeps each picture in the private Storage bucket `doc-pictures`, at `<project id>/<sha256>.<ext>`, so the same picture is one file, and the text says `![..](pictures/<project id>/<sha256>.<ext>)`. Only people in the project see them. A tool's token can't write to Storage by itself: `connector_reserve_pictures` checks the project as the member, and gives that one tool ten minutes to upload those exact paths (`private.picture_uploads`, `supabase/migrations/20261206070000_doc_pictures.sql`). An SVG with anything that could run or reach elsewhere is turned away, and so is a web address that isn't https or points inside a network. A web picture that can't be copied stays a link, and the answer says so. At most 12 pictures in a call, 5 MB each and 3 MB sent in all (`src/pictures.ts`).

An AI tool always works from the newest version. `get_artifact` gives it the doc's text and its version number, and `update_artifact` takes the whole new text with the version it started from (`based_on`). If someone saved a newer version in between, nothing is saved: the answer is `stale`, with the newest text, and the tool redoes its change on that. Every answer says what to do next, so this never depends on the tool remembering the rules.

## How it's built

- `api/mcp.ts` is the address. It checks the token, then hands the request to the tools.
- `api/resource.ts` tells a tool where to sign in: Supabase's sign-in server.
- `src/server.ts` has the seventeen tools.
- `src/words.ts` has everything an AI tool reads: when to log, when to ask, when to fetch a doc and how to save it, and what each tool is for. This is the capture model, so change it with care.
- `src/pictures.ts` checks and stores the pictures a doc carries.
- `src/whyspace.ts` has every call to Whyspace: the database's functions, and the clash check.

The connector holds no key that can read anything by itself. Each call goes to one of the database's `connector_...` functions with the token the member's tool sent, so the database's access rules decide what comes back. A tool's token can call those functions and nothing else in the database (`supabase/migrations`, `connector_for_ai_tools` and `connector_request_check`). The clash check runs in the Edge Function `supabase/functions/duet`, which takes the tool's token for that one job and reads through the same `connector_...` functions (`whyspace_judges_clashes`).

## How a tool connects

1. In Whyspace, Settings › Connectors › Connect adds this address to the tool in one click where it has an install link (Claude, Grok Build's desktop app, VS Code), shows it to paste where it doesn't (ChatGPT, Gemini, grok.com, Grok Build's cloud agents, Perplexity), and shows the command to run for Codex.
2. The tool registers itself with Supabase's sign-in server and sends the member to `app.whyspace.app/oauth/consent`. They sign in and press Allow (`src/renderer/src/screens/allow-tool.tsx`). Only the tools `lib/tools.ts` knows by their maker's own address (Claude, ChatGPT, Gemini, Grok Build, Grok and Perplexity) and apps on the member's own computer, like Codex, can be allowed.
3. The tool calls the connector with its token. The first time, the member gets the email "Claude can now use your Whyspace": the connector asks the Edge Function `supabase/functions/tool-connected` for it, once for each connection.
4. What the tool logs shows in Whyspace on Today, under "From your AI tools", one card a chat, where the member can edit or archive what it logged. A doc it saves shows in the project's artifacts straight away, with the tool's logo in its corner.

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

The clash check needs the Edge Function `duet` deployed, with its migrations in. Until it is there, decisions are logged without a check.

The email comes from the Edge Function `tool-connected`. It is deployed with JWT verification off, because it checks the tool's token itself, the way the connector does. It sends through Resend, so it needs the `RESEND_API_KEY` secret (Supabase › Edge Functions › Secrets). Until that is there it answers 503, marks nothing as sent, and the email goes out the next time the tool says hello.

## See that it's live

- `https://mcp.whyspace.app` in a browser shows a short page that says what this is.
- `https://mcp.whyspace.app/.well-known/oauth-protected-resource` names Supabase's sign-in server.
- In `npm run dev`, the app's testing page (`#/test`) says whether sign-in for AI tools is on, lists your connected tools and shows what they logged.
