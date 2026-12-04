-- Gemini and Grok Build by their own addresses (Dec 4 2026).
-- The database names an AI tool by where its sign-in sends people back to, never by the name it
-- registered under, since anyone can register as "Claude". Claude and ChatGPT come back on hosts
-- their makers keep for themselves. Gemini and Grok Build come back on hosts their makers share
-- with other products, so for them the path counts too:
--   Gemini: https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-<id>-<host>, one
--   address per person and connector. Google's relay passes /r/<id> on to the Google Cloud project
--   with that id, and no project's id can hold an underscore, so only Gemini answers there.
--   Grok Build (Cursor until Nov 30 2026): its cloud agents and Grok Bot at
--   https://www.cursor.com/agents/mcp/oauth/callback and /bot/mcp/oauth/callback. The same client
--   also lists its desktop app's addresses on the person's own computer, and grok.com's exchange
--   page, which count as its own only beside one of those two.
-- private.address_maker holds the rules, kept in step with MAKERS in the app's lib/tools.ts, and
-- private.tool_name uses it. A tool from anywhere else can't take any of the four names, and its
-- own name loses invisible characters before it's shown.
--
-- Nothing else changes: the same function, with the same arguments, answers for the same callers
-- (connector_enter, connected_tools, and the decisions and versions an AI tool writes). It changes
-- no row, and takes nothing away.

-- The tool whose maker an address belongs to, or nothing. Only https, with no user name or
-- password in it. The host counts whole for a maker that keeps it for itself, and with its path for
-- one that shares it.
create function private.address_maker(p_address text) returns text
language sql immutable set search_path = ''
as $$
  select case
           when parts.host in ('claude.ai', 'claude.com') then 'Claude'
           when parts.host in ('chatgpt.com', 'chat.openai.com') then 'ChatGPT'
           when parts.host = 'oauth-redirect.googleusercontent.com'
                and parts.path ~ '^/r/user_bound_custom-mcp-[A-Za-z0-9._~-]+$' then 'Gemini'
           when parts.host = 'www.cursor.com'
                and parts.path ~ '^/(agents|bot)/mcp/oauth/callback$' then 'Grok Build'
         end
  from (
    select case when m[1] like '%@%' then null else regexp_replace(lower(m[1]), ':[0-9]+$', '') end as host,
           m[2] as path
    from (select regexp_match(p_address, '^https://([^/?#]+)([^?#]*)') as m) found
  ) parts
$$;
comment on function private.address_maker(text) is 'Which AI tool an address it sends people back to belongs to: Claude, ChatGPT, Gemini or Grok Build, or nothing. Kept in step with MAKERS in the app''s lib/tools.ts.';

create or replace function private.tool_name(p_client_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
           when n.total > 0 and n.claude = n.total then 'Claude'
           when n.total > 0 and n.chatgpt = n.total then 'ChatGPT'
           when n.total > 0 and n.gemini = n.total then 'Gemini'
           -- Its cloud side, alone or with the other addresses its own registrations list.
           when n.grok_web > 0 and n.grok_web + n.grok_also = n.total then 'Grok Build'
           -- Their names stay theirs: a tool from anywhere else can't take them.
           when lower(own.name) in ('', 'claude', 'chatgpt', 'gemini', 'grok build') then 'AI tool'
           else own.name
         end
  from auth.oauth_clients c
  cross join lateral (
    -- The name it registered, as the app shows one: nothing invisible, one line, 40 letters.
    select btrim(left(btrim(regexp_replace(
             regexp_replace(coalesce(c.client_name, ''),
                            '[[:cntrl:]\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]', '', 'g'),
             '[[:space:]]+', ' ', 'g')), 40)) as name
  ) own
  cross join lateral (
    select count(*) as total,
           count(*) filter (where maker = 'Claude') as claude,
           count(*) filter (where maker = 'ChatGPT') as chatgpt,
           count(*) filter (where maker = 'Gemini') as gemini,
           count(*) filter (where maker = 'Grok Build') as grok_web,
           count(*) filter (where uri in ('http://localhost:8787/callback',
                                          'http://127.0.0.1:8787/callback',
                                          'cursor://anysphere.cursor-mcp/oauth/callback',
                                          'https://grok.com/connectors-oauth-exchange-code/')) as grok_also
    from (
      select uri, private.address_maker(uri) as maker
      from regexp_split_to_table(translate(coalesce(c.redirect_uris, ''), '[]"', ''), '[[:space:],]+') as uri
      where uri <> ''
    ) addresses
  ) n
  where c.id = p_client_id
$$;
comment on function private.tool_name(uuid) is 'Claude, ChatGPT or Gemini when every address the tool returns people to is that maker''s. Grok Build when its cloud address is there and the rest are other addresses its own registrations list. Otherwise the name the tool registered with, like Claude Code, and never one of those four.';
