-- Grok and Perplexity, by their own addresses (Dec 5 2026).
-- Settings > Connectors shows one row per company (Keller, Dec 5): Grok, with grok.com beside
-- Grok Build's desktop app and cloud agents, and a new row for Perplexity. Both come back on hosts
-- their makers share with the rest of their websites, so the path counts too:
--   Grok on grok.com: https://grok.com/connectors-oauth-exchange-code/, with its trailing slash.
--   Perplexity: https://www.perplexity.ai/rest/connections/oauth_callback, and the same path on
--   enterprise.perplexity.ai for organizations there.
-- private.address_maker learns the two, kept in step with MAKERS in the app's lib/tools.ts, and
-- private.tool_name names a tool Grok or Perplexity when every address it registered is that
-- maker's. A tool from anywhere else can't take either name. Grok Build keeps its own rule: its
-- cloud address, with its desktop app's and grok.com's beside it.
--
-- Nothing else changes: the same functions, with the same arguments, answer for the same callers,
-- so a tool already connected keeps its name. It changes no row, and takes nothing away.

create or replace function private.address_maker(p_address text) returns text
language sql immutable set search_path = ''
as $$
  select case
           when parts.host in ('claude.ai', 'claude.com') then 'Claude'
           when parts.host in ('chatgpt.com', 'chat.openai.com') then 'ChatGPT'
           when parts.host = 'oauth-redirect.googleusercontent.com'
                and parts.path ~ '^/r/user_bound_custom-mcp-[A-Za-z0-9._~-]+$' then 'Gemini'
           when parts.host = 'www.cursor.com'
                and parts.path ~ '^/(agents|bot)/mcp/oauth/callback$' then 'Grok Build'
           when parts.host = 'grok.com'
                and parts.path = '/connectors-oauth-exchange-code/' then 'Grok'
           when parts.host in ('www.perplexity.ai', 'enterprise.perplexity.ai')
                and parts.path = '/rest/connections/oauth_callback' then 'Perplexity'
         end
  from (
    select case when m[1] like '%@%' then null else regexp_replace(lower(m[1]), ':[0-9]+$', '') end as host,
           m[2] as path
    from (select regexp_match(p_address, '^https://([^/?#]+)([^?#]*)') as m) found
  ) parts
$$;
comment on function private.address_maker(text) is 'Which AI tool an address it sends people back to belongs to: Claude, ChatGPT, Gemini, Grok Build, Grok or Perplexity, or nothing. Kept in step with MAKERS in the app''s lib/tools.ts.';

create or replace function private.tool_name(p_client_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select case
           when n.total > 0 and n.claude = n.total then 'Claude'
           when n.total > 0 and n.chatgpt = n.total then 'ChatGPT'
           -- Its own address, alone or with the relay's other addresses its registration lists.
           when n.gemini > 0 and n.gemini + n.gemini_also = n.total then 'Gemini'
           -- Its cloud side, alone or with the other addresses its own registrations list.
           when n.grok_web > 0 and n.grok_web + n.grok_also = n.total then 'Grok Build'
           when n.total > 0 and n.grok = n.total then 'Grok'
           when n.total > 0 and n.perplexity = n.total then 'Perplexity'
           -- Their names stay theirs: a tool from anywhere else can't take them.
           when lower(own.name) in ('', 'claude', 'chatgpt', 'gemini', 'grok build', 'grok', 'perplexity') then 'AI tool'
           else own.name
         end
  from auth.oauth_clients c
  cross join lateral (
    -- The name it registered, as the app shows one: nothing invisible, one line, 40 letters.
    select btrim(left(btrim(regexp_replace(
             regexp_replace(coalesce(c.client_name, ''),
                            '[[:cntrl:]­؜᠎​-‏ -‮⁠-⁯﻿]', '', 'g'),
             '[[:space:]]+', ' ', 'g')), 40)) as name
  ) own
  cross join lateral (
    select count(*) as total,
           count(*) filter (where maker = 'Claude') as claude,
           count(*) filter (where maker = 'ChatGPT') as chatgpt,
           count(*) filter (where maker = 'Gemini') as gemini,
           count(*) filter (where maker is distinct from 'Gemini' and uri ~
             '^https://oauth-redirect(-sandbox|-test)?\.googleusercontent\.com/[ar]/user_bound_custom-mcp-[A-Za-z0-9._~-]+$') as gemini_also,
           count(*) filter (where maker = 'Grok Build') as grok_web,
           count(*) filter (where uri in ('http://localhost:8787/callback',
                                          'http://127.0.0.1:8787/callback',
                                          'cursor://anysphere.cursor-mcp/oauth/callback',
                                          'https://grok.com/connectors-oauth-exchange-code/')) as grok_also,
           count(*) filter (where maker = 'Grok') as grok,
           count(*) filter (where maker = 'Perplexity') as perplexity
    from (
      select uri, private.address_maker(uri) as maker
      from regexp_split_to_table(translate(coalesce(c.redirect_uris, ''), '[]"', ''), '[[:space:],]+') as uri
      where uri <> ''
    ) addresses
  ) n
  where c.id = p_client_id
$$;
comment on function private.tool_name(uuid) is 'Claude, ChatGPT, Grok or Perplexity when every address the tool returns people to is that maker''s. Gemini and Grok Build when their own address is there and the rest are other addresses their own registrations list. Otherwise the name the tool registered with, like Claude Code, and never one of those six.';
