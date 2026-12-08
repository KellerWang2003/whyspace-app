-- Only Bobbin saves Bobbin's work (Keller, Dec 8 2026, from the engineering audit).
--
-- Whyspace's AI runs in the duet Edge Function, which reads and writes as the person asking, so the
-- access rules decide what Claude is given. That also meant the steps it saves with were open to
-- that person directly: anyone signed in could call duet_reply_saved, context_written or
-- log_ai_usage themselves, with their own words, and it would be kept as Bobbin's answer, a context
-- doc Whyspace wrote, or AI use that never happened.
--
-- Now the function shows a proof. Before a job runs, the function asks for one with the secret key
-- (duet_proof, which only the server can call), for the person it has just checked is signed in.
-- It sends that proof along with everything it does for them, as the request header
-- x-whyspace-proof. Each of the fourteen save steps looks for it first and turns the call away
-- without it. The person never sees the proof: it stays between the function and the database,
-- works only for them, and ends after ten minutes.
--
-- The request check also turns away a request for any part of the database but the public one, in
-- case another part is ever opened to the API by mistake.

-- The proofs ------------------------------------------------------------------------------------

create table private.duet_proofs (
  id uuid not null default gen_random_uuid(),
  -- The sign-in it was made for (auth.users). No one else's request can use it.
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '10 minutes',
  primary key (id, user_id)
);
comment on table private.duet_proofs is 'Proofs the duet Edge Function shows the database, so the steps that save Bobbin''s work only run for it. One per call, for one person, for ten minutes.';
create index duet_proofs_expires_idx on private.duet_proofs (expires_at);
alter table private.duet_proofs enable row level security;
revoke all on table private.duet_proofs from public, anon, authenticated;

create function private.duet_proof(p_user_id uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_user_id is null then
    raise exception 'A proof is for someone.' using errcode = '22023';
  end if;
  delete from private.duet_proofs where expires_at < now();
  insert into private.duet_proofs (user_id) values (p_user_id) returning id into v_id;
  return v_id;
end;
$$;

create function public.duet_proof(p_user_id uuid) returns uuid
language sql volatile set search_path = ''
as $$
  select private.duet_proof(p_user_id)
$$;
comment on function public.duet_proof(uuid) is 'A proof for one call of the duet Edge Function, for the person it checked is signed in. Only the function asks, with the secret key.';
revoke all on function private.duet_proof(uuid) from public, anon, authenticated;
revoke all on function public.duet_proof(uuid) from public, anon, authenticated;
grant execute on function private.duet_proof(uuid) to service_role;
grant execute on function public.duet_proof(uuid) to service_role;

-- What one of a request's headers says, or nothing when there are none (SQL run outside the API).
create function private.request_header(p_name text) returns text
language sql stable set search_path = ''
as $$
  select case when pg_catalog.pg_input_is_valid(h.v, 'jsonb') then h.v::jsonb ->> lower(p_name) end
  from (select nullif(current_setting('request.headers', true), '') as v) h
$$;
grant execute on function private.request_header(text) to authenticated, service_role;

-- Every step that saves Bobbin's work starts here.
create function private.from_whyspace() returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_sent text := private.request_header('x-whyspace-proof');
  v_proof uuid;
begin
  if pg_catalog.pg_input_is_valid(v_sent, 'uuid') then
    v_proof := v_sent::uuid;
  end if;
  if v_me is null or v_proof is null or not exists (
    select 1 from private.duet_proofs p
    where p.id = v_proof and p.user_id = v_me and p.expires_at > now()
  ) then
    raise exception 'Only Whyspace saves this.' using errcode = '42501';
  end if;
end;
$$;
comment on function private.from_whyspace() is 'Stops unless the request carries a proof the duet Edge Function was given for this person. Every step that saves Bobbin''s work starts with it.';
grant execute on function private.from_whyspace() to authenticated, service_role;

-- The fourteen steps ----------------------------------------------------------------------------
-- Each keeps its name, what it takes and who may call it. Only its first line is new.

create or replace function public.log_ai_usage(
  p_workspace_id uuid,
  p_job text,
  p_model text,
  p_prompt_version text,
  p_input_tokens integer default 0,
  p_cache_write_tokens integer default 0,
  p_cache_read_tokens integer default 0,
  p_output_tokens integer default 0,
  p_requests integer default 1,
  p_cost_usd numeric default 0,
  p_outcome text default 'end',
  p_run_id uuid default null
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
begin
  perform private.from_whyspace();
  if v_me is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  return private.log_ai_usage(
    p_workspace_id, v_me, p_job, p_model, p_prompt_version,
    p_input_tokens, p_cache_write_tokens, p_cache_read_tokens, p_output_tokens,
    p_requests, p_cost_usd, p_outcome, p_run_id
  );
end;
$$;

create or replace function public.connector_log_ai_usage(
  p_workspace_id uuid,
  p_job text,
  p_model text,
  p_prompt_version text,
  p_input_tokens integer,
  p_cache_write_tokens integer,
  p_cache_read_tokens integer,
  p_output_tokens integer,
  p_requests integer,
  p_cost_usd numeric,
  p_outcome text,
  p_run_id uuid
) returns uuid
language plpgsql set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
begin
  perform private.from_whyspace();
  select * into v_client, v_tool, v_me from private.connector_enter();
  if p_job is distinct from 'clash' then
    raise exception 'An AI tool only asks for the clash check.' using errcode = '42501';
  end if;
  return private.log_ai_usage(
    p_workspace_id, v_me, p_job, p_model, p_prompt_version,
    p_input_tokens, p_cache_write_tokens, p_cache_read_tokens, p_output_tokens,
    p_requests, p_cost_usd, p_outcome, p_run_id
  );
end;
$$;

create or replace function public.clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_outcome text,
  p_against_id uuid default null,
  p_note text default null,
  p_standing integer default 0,
  p_read integer default 0,
  p_listed integer default 0,
  p_ms integer default null
) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.clash_judged(p_check_id, p_decision_id, p_words, null, p_outcome, p_against_id, p_note,
                              p_standing, p_read, p_listed, p_ms);
end;
$$;

create or replace function public.connector_clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_outcome text,
  p_against_id uuid default null,
  p_note text default null,
  p_standing integer default 0,
  p_read integer default 0,
  p_listed integer default 0,
  p_ms integer default null
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
begin
  perform private.from_whyspace();
  select * into v_client, v_tool, v_me from private.connector_enter();
  if not private.connector_owns_decision(p_decision_id, v_client, v_me) then
    raise exception 'An AI tool can only check a decision it logged for you.' using errcode = '42501';
  end if;
  return private.clash_judged(p_check_id, p_decision_id, p_words, v_tool, p_outcome, p_against_id, p_note,
                              p_standing, p_read, p_listed, p_ms);
end;
$$;

create or replace function public.clash_meanings(p_rows jsonb) returns integer
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.save_meanings(p_rows);
end;
$$;

create or replace function public.connector_clash_meanings(p_rows jsonb) returns integer
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  perform private.connector_enter();
  return private.save_meanings(p_rows);
end;
$$;

create or replace function public.context_claim(p_project_id uuid, p_thread_id uuid default null)
returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.context_claim(p_project_id, p_thread_id);
end;
$$;

create or replace function public.context_release(p_doc_id uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  perform private.context_release(p_doc_id);
end;
$$;

create or replace function public.context_written(
  p_doc_id uuid,
  p_based_on integer,
  p_body text,
  p_covers_at timestamptz,
  p_note text default null
) returns integer
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.context_written(p_doc_id, p_based_on, p_body, p_covers_at, p_note);
end;
$$;

create or replace function public.duet_reply_saved(
  p_message_id uuid,
  p_outcome text,
  p_text text default null,
  p_decisions uuid[] default null,
  p_sure public.duet_sure default null,
  p_about text default null,
  p_project_id uuid default null,
  p_usage_id uuid default null
) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.duet_reply_saved(p_message_id, p_outcome, p_text, p_decisions, p_sure, p_about, p_project_id, p_usage_id);
end;
$$;

create or replace function public.duet_log_saved(
  p_message_id uuid,
  p_decided boolean,
  p_title text,
  p_why text default null,
  p_project_id uuid default null,
  p_thread_id uuid default null,
  p_by uuid[] default null,
  p_usage_id uuid default null
) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.duet_log_saved(p_message_id, p_decided, p_title, p_why, p_project_id, p_thread_id, p_by, p_usage_id);
end;
$$;

create or replace function public.duet_meetings_start(p_workspace_id uuid) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.duet_meetings_start(p_workspace_id);
end;
$$;

create or replace function public.duet_meetings_saved(
  p_workspace_id uuid,
  p_meeting_id text,
  p_title text,
  p_meeting_at timestamptz default null,
  p_people text default null,
  p_asks jsonb default '[]'::jsonb,
  p_usage_id uuid default null
) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.duet_meetings_saved(p_workspace_id, p_meeting_id, p_title, p_meeting_at, p_people, p_asks, p_usage_id);
end;
$$;

create or replace function public.duet_save_answer(
  p_workspace_id uuid,
  p_chat_id uuid,
  p_question text,
  p_answer text,
  p_sure public.duet_sure default null,
  p_refs jsonb default '[]'::jsonb,
  p_usage_id uuid default null,
  p_asked_at timestamptz default null
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_chat uuid := p_chat_id;
  v_now timestamptz := clock_timestamp();
  v_asked timestamptz;
  v_question uuid;
  v_answer uuid;
begin
  perform private.from_whyspace();
  if private.my_profile_id() is null then
    raise exception 'Sign in first.' using errcode = '42501';
  end if;
  if v_chat is null then
    insert into public.duet_chats (workspace_id, title) values (p_workspace_id, null)
      returning id into v_chat;
  elsif not exists (
    select 1 from public.duet_chats c where c.id = v_chat and c.workspace_id = p_workspace_id
  ) then
    raise exception 'That chat isn''t here anymore.' using errcode = 'P0002';
  end if;

  -- The question comes before its answer, at the time it was asked, give or take: never after
  -- the answer and never long before it.
  v_asked := least(
    greatest(coalesce(p_asked_at, v_now), v_now - interval '10 minutes'),
    v_now - interval '1 millisecond'
  );
  insert into public.duet_messages (chat_id, role, body, created_at)
    values (v_chat, 'member', btrim(p_question), v_asked)
    returning id into v_question;
  insert into public.duet_messages (chat_id, role, body, sure, usage_id, created_at)
    values (v_chat, 'duet', btrim(p_answer), p_sure, p_usage_id, v_now)
    returning id into v_answer;

  -- What the answer cites, in order. Only what the person can see is kept.
  insert into public.duet_message_refs (message_id, decision_id, artifact_id, version, position)
  select v_answer, x.decision_id, x.artifact_id,
         case when x.artifact_id is not null and x.version >= 1 then x.version end,
         (row_number() over (order by x.ord))::integer - 1
  from (
    select (r.value ->> 'decision_id')::uuid as decision_id,
           (r.value ->> 'artifact_id')::uuid as artifact_id,
           (r.value ->> 'version')::integer as version,
           r.ord
    from jsonb_array_elements(
           case when jsonb_typeof(p_refs) = 'array' then p_refs else '[]'::jsonb end
         ) with ordinality as r (value, ord)
  ) x
  where num_nonnulls(x.decision_id, x.artifact_id) = 1
    and (x.decision_id is null or exists (select 1 from public.decisions d where d.id = x.decision_id))
    and (x.artifact_id is null or exists (select 1 from public.artifacts a where a.id = x.artifact_id))
  order by x.ord
  limit 20;

  update public.duet_chats set updated_at = v_now where id = v_chat;
  return jsonb_build_object('chat_id', v_chat, 'question_id', v_question, 'answer_id', v_answer);
end;
$$;

-- The request check -----------------------------------------------------------------------------
-- As before, a token from a connected AI tool reaches the connector's functions and nothing else.
-- New: a request for any part of the database but the public one is turned away, whoever asks.

create or replace function public.check_request() returns void
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_headers text := nullif(current_setting('request.headers', true), '');
  v_part text;
begin
  if ((select auth.jwt()) ->> 'client_id') is not null
     and coalesce(current_setting('request.path', true), '') !~ '(^|/)rpc/connector_[a-z_]+$' then
    raise exception 'AI tools reach Whyspace through its connector only.' using errcode = '42501';
  end if;
  -- Read here and not through a helper: this runs for everyone, signed in or not.
  if pg_catalog.pg_input_is_valid(v_headers, 'jsonb') then
    v_part := coalesce(v_headers::jsonb ->> 'accept-profile', v_headers::jsonb ->> 'content-profile');
  end if;
  if v_part is not null and v_part not in ('public', 'graphql_public') then
    raise exception 'That isn''t open to the API.' using errcode = '42501';
  end if;
end;
$$;
comment on function public.check_request() is 'Runs before every API request. A token from a connected AI tool can call the connector''s functions (connector_...) and nothing else, and nobody reaches a part of the database other than the public one. Don''t drop or rename it: the API calls it by name, and every request fails without it.';
