-- Gemini, by every address it registers (Dec 5 2026).
-- Gemini's first live connection showed as "Google" in Settings > Connectors. Its registration
-- lists six addresses, not one: Google's sign-in relay at oauth-redirect.googleusercontent.com,
-- and the same relay's two testing hosts, oauth-redirect-sandbox and oauth-redirect-test, each
-- with /r/ and /a/ in front of the same user_bound_custom-mcp-<id>. It only ever sends people back
-- to the first, which the allow page lets through, but private.tool_name wanted every address
-- to be that one, so it fell back to the name the tool registered with.
-- Now the other five count as Gemini's own beside that one, the way Grok Build's desktop
-- addresses count beside its cloud one. Alone, they don't. Only Google's relay answers on those
-- hosts, and no Google Cloud project's id can hold an underscore, so only Gemini answers at
-- user_bound_ there. The allow page doesn't change: it still lets Gemini through only at
-- oauth-redirect.googleusercontent.com/r/.
--
-- Nothing else changes: the same function, with the same arguments, answers for the same callers,
-- so a Gemini already connected shows as Gemini at once. It changes no row, and takes nothing away.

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
           count(*) filter (where maker is distinct from 'Gemini' and uri ~
             '^https://oauth-redirect(-sandbox|-test)?\.googleusercontent\.com/[ar]/user_bound_custom-mcp-[A-Za-z0-9._~-]+$') as gemini_also,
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
comment on function private.tool_name(uuid) is 'Claude or ChatGPT when every address the tool returns people to is that maker''s. Gemini and Grok Build when their own address is there and the rest are other addresses their own registrations list. Otherwise the name the tool registered with, like Claude Code, and never one of those four.';
