-- A clash asks a short question (Keller, Dec 9 2026, "Redesign the Needs you card").
--
-- A possible misalignment in Today's Needs you is settled by pressing one of its two decisions, so its
-- title is now the question that choice answers, like "Which register should the 15 use?", instead of
-- the sentence of why. The clash check writes it in the same read that writes the why, so it costs
-- nothing more, and saves it on the clash. Clashes found before get theirs once, the first time Needs you
-- shows them (below); until then, or when AI is off, the app shows their sentence of why.
--
-- Nothing here changes what a check finds or who sees a clash. The two steps the duet function saves a
-- check with take the question as one more argument, which an older duet function leaves out.

alter table public.clashes add column question text
  check (question is null or char_length(question) <= 200);
comment on column public.clashes.question is 'The short question choosing between the two decisions answers, like "Which register should the 15 use?", written by the clash check with its why, or later for a clash found before Dec 9 2026. Until then the app shows its note.';

-- Saves the question on the clash this check recorded. Only a clash Whyspace found, on the check that
-- found it, and every save writes it anew, so a clash found again on new words never keeps the old one.
create function private.clash_set_question(p_clash_id uuid, p_check_id uuid, p_question text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.from_whyspace();
  update public.clashes
  set question = nullif(left(btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')), 200), '')
  where id = p_clash_id and check_id = p_check_id and by_whyspace;
end;
$$;
comment on function private.clash_set_question(uuid, uuid, text) is 'Saves the short question a clash check wrote on the clash that check recorded. Only the duet function, through clash_judged and connector_clash_judged.';
revoke all on function private.clash_set_question(uuid, uuid, text) from public, anon;
grant execute on function private.clash_set_question(uuid, uuid, text) to authenticated, service_role;

-- The two steps, each with p_question. Their old forms go, so a call without it still finds one.

drop function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer);
create function public.clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_outcome text,
  p_against_id uuid default null,
  p_note text default null,
  p_standing integer default 0,
  p_read integer default 0,
  p_listed integer default 0,
  p_ms integer default null,
  p_question text default null
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_saved jsonb;
begin
  perform private.from_whyspace();
  v_saved := private.clash_judged(p_check_id, p_decision_id, p_words, null, p_outcome, p_against_id, p_note,
                                  p_standing, p_read, p_listed, p_ms);
  if v_saved -> 'clash' ->> 'id' is not null then
    perform private.clash_set_question((v_saved -> 'clash' ->> 'id')::uuid, (v_saved ->> 'check_id')::uuid, p_question);
  end if;
  return v_saved;
end;
$$;
comment on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text) is 'For the duet function: saves what the clash check found for a decision made in Whyspace, with its short question. A clash is recorded at once.';
revoke all on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text) to authenticated, service_role;

drop function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer);
create function public.connector_clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_outcome text,
  p_against_id uuid default null,
  p_note text default null,
  p_standing integer default 0,
  p_read integer default 0,
  p_listed integer default 0,
  p_ms integer default null,
  p_question text default null
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_saved jsonb;
begin
  perform private.from_whyspace();
  select * into v_client, v_tool, v_me from private.connector_enter();
  if not private.connector_owns_decision(p_decision_id, v_client, v_me) then
    raise exception 'An AI tool can only check a decision it logged for you.' using errcode = '42501';
  end if;
  v_saved := private.clash_judged(p_check_id, p_decision_id, p_words, v_tool, p_outcome, p_against_id, p_note,
                                  p_standing, p_read, p_listed, p_ms);
  if v_saved -> 'clash' ->> 'id' is not null then
    perform private.clash_set_question((v_saved -> 'clash' ->> 'id')::uuid, (v_saved ->> 'check_id')::uuid, p_question);
  end if;
  return v_saved;
end;
$$;
comment on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text) is 'For the duet function, when the connector asks: saves what the clash check found for a decision this AI tool just logged, with its short question. A clash is held until the tool''s person answers.';
revoke all on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text) from public, anon;
grant execute on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text) to authenticated, service_role;

-- Clashes found before Dec 9 get their question too (Keller: "Let's apply it everywhere"). When the
-- app shows an open clash with no question, it asks the duet function once, which reads the two
-- decisions and the why through clash_question_read, as the caller, and saves the question with
-- clash_question_saved. A clash that has one is never asked again, so each costs one short read.

create function public.clash_question_read(p_clash_id uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'clash_id', c.id,
    'workspace_id', p.workspace_id,
    'ai_on', w.ai_on,
    'note', c.note,
    'new', jsonb_build_object('title', d.title, 'why', d.why),
    'earlier', jsonb_build_object('title', e.title, 'why', e.why)
  )
  from public.clashes c
  join public.decisions d on d.id = c.decision_id
  join public.decisions e on e.id = c.clashes_with_id
  join public.projects p on p.id = c.project_id
  join public.workspaces w on w.id = p.workspace_id
  where c.id = p_clash_id and c.question is null and c.state = 'open'
$$;
comment on function public.clash_question_read(uuid) is 'For the duet function: an open clash with no short question yet, with its two decisions and its why, as the caller sees it. Nothing when it has one or the caller can''t see it.';
revoke all on function public.clash_question_read(uuid) from public, anon;
grant execute on function public.clash_question_read(uuid) to authenticated, service_role;

create function private.clash_add_question(p_clash_id uuid, p_question text) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_line text := nullif(left(btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')), 200), '');
  v_done integer;
begin
  perform private.from_whyspace();
  if v_line is null then
    return false;
  end if;
  update public.clashes c
  set question = v_line
  where c.id = p_clash_id
    and c.question is null
    and c.state = 'open'
    and private.is_project_member(c.project_id)
    and (not c.held or exists (
      select 1 from public.decisions d
      where d.id = c.decision_id and d.author_id = private.my_profile_id()
    ));
  get diagnostics v_done = row_count;
  return v_done > 0;
end;
$$;
comment on function private.clash_add_question(uuid, text) is 'Saves the short question on an open clash found before clashes had one: only someone who sees the clash, only once. Only the duet function, through clash_question_saved.';
revoke all on function private.clash_add_question(uuid, text) from public, anon;
grant execute on function private.clash_add_question(uuid, text) to authenticated, service_role;

create function public.clash_question_saved(p_clash_id uuid, p_question text) returns boolean
language plpgsql volatile set search_path = ''
as $$
begin
  perform private.from_whyspace();
  return private.clash_add_question(p_clash_id, p_question);
end;
$$;
comment on function public.clash_question_saved(uuid, text) is 'For the duet function: saves the short question on an open clash found before clashes had one. Only someone who sees the clash, only once.';
revoke all on function public.clash_question_saved(uuid, text) from public, anon;
grant execute on function public.clash_question_saved(uuid, text) to authenticated, service_role;
