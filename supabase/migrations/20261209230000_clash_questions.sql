-- A clash asks a short question (Keller, Dec 9 2026, "Redesign the Needs you card").
--
-- A possible misalignment in Today's Needs you is settled by pressing one of its two decisions, so its
-- title is now the question that choice answers, like "Which register should the 15 use?", instead of
-- the sentence of why. The clash check writes it in the same read that writes the why, so it costs
-- nothing more, and saves it on the clash. Clashes found before keep no question: the app shows their
-- sentence of why, as it did (Keller: "then that fallback is fine").
--
-- Nothing here changes what a check finds or who sees a clash. The two steps the duet function saves a
-- check with take the question as one more argument, which an older duet function leaves out.

alter table public.clashes add column question text
  check (question is null or char_length(question) <= 200);
comment on column public.clashes.question is 'The short question choosing between the two decisions answers, like "Which register should the 15 use?", written by the clash check with its why. Empty for clashes found before Dec 9 2026, which show their note instead.';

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
