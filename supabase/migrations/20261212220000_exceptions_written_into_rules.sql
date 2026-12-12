-- Exceptions written into your rule, and new versions that keep the rest (Keller, Dec 12 2026).
--
-- The Dec 12 update tests found two gaps in "changed decisions are versions" (20261211140000, which
-- this needs first):
--
-- * A change to one part of a decision dropped the rest. "Home shows today's goal as a bar, not a
--   ring" took the place of the whole home screen decision, and what it said about the rest of the
--   screen was gone. Now the judge (duet/clash, prompt clash-verdict-8) also writes the decision the
--   two make together, the earlier decision with the change made, and its next version reads that
--   way. A version has the why it came with, as before: the earlier why stays in the version before.
-- * An exception someone makes to their own rule ("Tasks are always shared", then "HR's tasks are
--   private") was a clash they settled with "Use this one", which replaced the whole rule. Keller
--   picked: ask first, "Add this exception to your rule?". The judge writes the rule with the
--   exception in it. Add it makes that the rule's next version, keeping the rule's why with the
--   exception's after it, and the exception is archived into it (folded_into), with Undo, like an
--   update. Keep both leaves the two as they are and doesn't ask about them again on these words,
--   and Keep my rule archives the exception.
--
-- Only an exception to a rule of your own (you made it or its newest version), in a decision as it
-- was logged, is asked about, the way an update of your own decision is folded. One to a teammate's
-- rule is a clash, as before, and so is one whose rule and exception don't fit in one title (200
-- characters). Neither question is ever a clash email: both are one person's.

-- The decision the two make together -------------------------------------------------------------

alter table public.clash_checks add column together text
  check (together is null or char_length(together) between 1 and 200);
comment on column public.clash_checks.together is 'The decision the two make together, as the check wrote it: for an update, the earlier decision with the change made, so a change to one part keeps the rest; for a clash that is an exception to a rule, the rule with the exception written in. Empty when they don''t make one.';

alter table public.clashes add column together text
  check (together is null or char_length(together) between 1 and 200);
comment on column public.clashes.together is 'What the decision it''s asked about would read, as the check wrote it: for an update, the teammate''s decision with the change made; for an exception, the rule with the exception written in. Only Whyspace writes it.';

-- The question whether to write an exception into your own rule ----------------------------------

alter table public.clashes drop constraint clashes_kind_check;
alter table public.clashes
  add constraint clashes_kind_check check (kind in ('clash', 'update', 'exception'));
comment on column public.clashes.kind is 'clash: the two decisions disagree. update: Whyspace asks whoever made decision_id whether it takes the place of a teammate''s decision (clashes_with_id), "Update Ana''s decision?". exception: decision_id makes an exception to a rule of its author''s own (clashes_with_id), and Whyspace asks them "Add this exception to your rule?". Both questions stay held, so only that person sees them, until they answer: answer_update and answer_exception.';

alter policy "Members raise clashes" on public.clashes
  with check (
    private.is_project_member(project_id)
    and raised_by = private.my_profile_id()
    and not by_whyspace
    and not held
    and check_id is null
    and asked_at is null
    and dismissed_at is null
    and kind = 'clash'
    and together is null
  );

create or replace function private.guard_clash() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    -- What Whyspace found stays as it found it.
    new.by_whyspace := old.by_whyspace;
    new.check_id := old.check_id;
    new.kind := old.kind;
    new.together := old.together;
    new.dismissed_by := old.dismissed_by;
    new.dismissed_at := old.dismissed_at;
    new.dismissed_words := old.dismissed_words;
    new.dismissed_against_words := old.dismissed_against_words;
    if old.by_whyspace then
      new.decision_id := old.decision_id;
      new.clashes_with_id := old.clashes_with_id;
      new.note := old.note;
      new.raised_by := old.raised_by;
    end if;
    -- A wrong alarm stays closed until Whyspace finds the pair again on new words.
    if old.dismissed_at is not null then
      new.state := old.state;
    end if;
    -- "Update Ana's decision?" is answered through answer_update, and "Add this exception to your
    -- rule?" through answer_exception, never by hand.
    if old.kind in ('update', 'exception') then
      new.state := old.state;
      new.held := old.held;
      new.answer := old.answer;
      new.asked_at := old.asked_at;
    end if;
    if new.held is distinct from old.held or new.asked_at is distinct from old.asked_at then
      if not private.is_decision_author(old.decision_id) then
        raise exception 'Only the person whose decision clashes can do that.' using errcode = '42501';
      end if;
      -- A held clash can be recorded, never held again. Once asked, it stays asked.
      new.held := old.held and new.held;
      new.asked_at := case when new.asked_at is null then old.asked_at else coalesce(old.asked_at, now()) end;
    end if;
  end if;
  -- Keeping theirs, or asking the other person why, records a held clash.
  if new.held and new.state = 'open' and new.kind = 'clash' and (new.answer = 'kept_mine' or new.asked_at is not null) then
    new.held := false;
  end if;
  return new;
end;
$$;

-- Folding: the next version reads as the two together --------------------------------------------

drop function private.fold_decision(uuid, uuid);
create function private.fold_decision(
  p_new uuid,
  p_into uuid,
  p_title text default null,
  p_exception boolean default false
) returns public.decisions
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_new public.decisions;
  v_into public.decisions;
  v_title text := nullif(btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g')), '');
begin
  select d.* into v_new from public.decisions d where d.id = p_new for update;
  select d.* into v_into from public.decisions d where d.id = p_into for update;
  if v_new.id is null or v_into.id is null or v_new.project_id <> v_into.project_id
     or v_new.withdrawn_at is not null or v_into.withdrawn_at is not null then
    raise exception 'One of the two decisions was archived a moment ago.' using errcode = '22023';
  end if;
  if char_length(v_title) > 200 then
    v_title := null;
  end if;
  if p_exception and v_title is null then
    raise exception 'There''s no rule with the exception written in.' using errcode = '22023';
  end if;
  perform set_config('whyspace.folding', v_new.id::text, true);
  update public.decisions
  set title = coalesce(v_title, v_new.title),
      -- An exception keeps the rule's why, with its own after it. A change has the why it came
      -- with, and the earlier why stays in the version before.
      why = case when p_exception
              then nullif(left(concat_ws(E'\n\n', nullif(btrim(v_into.why), ''), nullif(btrim(v_new.why), '')), 2000), '')
              else v_new.why end,
      state = 'confirmed',
      confirmed_by = case when v_into.state = 'open' then coalesce(v_me, v_new.author_id) else confirmed_by end,
      confirmed_at = case when v_into.state = 'open' then now() else confirmed_at end
  where id = v_into.id
  returning * into v_into;
  perform set_config('whyspace.folding', '', true);
  update public.decisions
  set withdrawn_at = now(), withdrawn_by = coalesce(v_me, v_new.author_id), folded_into = v_into.id
  where id = v_new.id;
  return v_into;
end;
$$;
comment on function private.fold_decision(uuid, uuid, text, boolean) is 'Makes a new decision the next version of an earlier one (or the answer to an open question): the earlier one takes p_title, the two as one decision the check wrote, or else the new one''s title, as a version of its own (decision_versions.folded_from), and the new one is archived into it (folded_into). Its why is the new one''s, or with p_exception (an exception written into a rule) the rule''s and then the exception''s. The callers decide who may.';

-- Undo: an exception stays one, and its sentence is found on the check that found it.
create or replace function private.unfold_decision(p_decision_id uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_new public.decisions;
  v_into public.decisions;
  v_v public.decision_versions;
  v_prev public.decision_versions;
  v_note text;
begin
  select d.* into v_new from public.decisions d where d.id = p_decision_id for update;
  if v_me is null or not found or not private.is_project_member(v_new.project_id) or v_new.folded_into is null then
    raise exception 'That decision isn''t a version of another one.' using errcode = 'P0002';
  end if;
  select d.* into v_into from public.decisions d where d.id = v_new.folded_into for update;
  select v.* into v_v from public.decision_versions v
  where v.decision_id = v_into.id and v.folded_from = v_new.id
  order by v.number desc limit 1;
  if not found then
    raise exception 'That decision isn''t a version of another one.' using errcode = 'P0002';
  end if;
  if v_me is distinct from v_v.saved_by and v_me is distinct from v_new.author_id then
    raise exception 'Only whoever made the new version can undo it.' using errcode = '42501';
  end if;
  if v_v.number <> v_into.version or v_into.withdrawn_at is not null then
    raise exception 'Someone changed that decision since. Open it to change it back.' using errcode = 'PT409';
  end if;
  select v.* into v_prev from public.decision_versions v
  where v.decision_id = v_into.id and v.number = v_v.number - 1;

  perform set_config('whyspace.unfolding', 'on', true);
  update public.decisions
  set title = v_prev.title, why = v_prev.why, state = v_prev.state,
      confirmed_by = case when v_prev.state = 'open' then null else confirmed_by end,
      confirmed_at = case when v_prev.state = 'open' then null else confirmed_at end
  where id = v_into.id;
  perform set_config('whyspace.unfolding', '', true);

  update public.decisions set withdrawn_at = null, withdrawn_by = null, folded_into = null
  where id = v_new.id;

  select k.note into v_note from public.clash_checks k
  where k.decision_id = v_new.id and k.against_id = v_into.id and k.outcome in ('update', 'clash') and k.note is not null
  order by k.created_at desc limit 1;
  insert into public.clashes (
    project_id, decision_id, clashes_with_id, note, state, raised_by, by_whyspace, held, kind,
    resolved_by, resolved_at, dismissed_by, dismissed_at, dismissed_words, dismissed_against_words
  ) values (
    v_new.project_id, v_new.id, v_into.id, coalesce(v_note, 'Kept as a decision of its own.'), 'resolved', null, true, false, 'update',
    v_me, now(), v_me, now(), private.decision_words(v_new.title, v_new.why), private.decision_words(v_prev.title, v_prev.why)
  )
  on conflict (decision_id, clashes_with_id) do update
  set state = 'resolved', held = false, resolved_by = v_me, resolved_at = now(),
      kind = case when public.clashes.kind = 'exception' then 'exception' else 'update' end,
      dismissed_by = v_me, dismissed_at = now(), dismissed_words = excluded.dismissed_words,
      dismissed_against_words = excluded.dismissed_against_words;
  return v_into.id;
end;
$$;

-- "Update Ana's decision?": Update it makes hers read as the two together.
create or replace function private.answer_update(p_clash_id uuid, p_answer text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_c public.clashes;
  v_d public.decisions;
  v_o public.decisions;
  v_into public.decisions;
  v_name text;
  v_words text;
begin
  select x.* into v_c from public.clashes x where x.id = p_clash_id for update;
  if v_me is null or not found or not private.is_project_member(v_c.project_id) or v_c.kind <> 'update'
     or (v_c.held and not private.is_decision_author(v_c.decision_id)) then
    raise exception 'That question isn''t in your projects.' using errcode = 'P0002';
  end if;
  if not private.is_decision_author(v_c.decision_id) then
    raise exception 'Only whoever made the new decision answers this.' using errcode = '42501';
  end if;
  if v_c.state <> 'open' then
    raise exception 'It''s been answered.' using errcode = '22023';
  end if;
  select d.* into v_d from public.decisions d where d.id = v_c.decision_id;
  select o.* into v_o from public.decisions o where o.id = v_c.clashes_with_id;

  if p_answer = 'update_it' then
    if v_o.withdrawn_at is not null or (v_o.state = 'confirmed' and not private.decision_stands(v_o.id)) then
      raise exception 'Their decision was archived or replaced since.' using errcode = '22023';
    end if;
    update public.clashes set state = 'resolved', held = false, resolved_by = v_me, resolved_at = now()
    where id = v_c.id;
    -- The two together were written for their decision as it read then.
    select k.against_words into v_words from public.clash_checks k where k.id = v_c.check_id;
    v_into := private.fold_decision(v_d.id, v_o.id,
      case when v_words = private.decision_words(v_o.title, v_o.why) then v_c.together end);
    -- Their decision changed, so they're told.
    if v_o.author_id is distinct from v_me and private.in_project(v_o.project_id, v_o.author_id) then
      select p.name into v_name from public.profiles p where p.id = v_me;
      insert into public.notices (project_id, recipient_id, sender_id, by_whyspace, kind, summary, body, source, decision_id)
      values (
        v_o.project_id, v_o.author_id, v_me, false, 'change',
        left(coalesce(v_name, 'A teammate') || ' updated your decision: ' || v_into.title, 200),
        left('It was: ' || v_o.title, 1000),
        'Whyspace', v_o.id
      );
    end if;
    return jsonb_build_object('did', 'updated', 'into', jsonb_build_object(
      'id', v_into.id, 'title', v_into.title, 'version', v_into.version));
  elsif p_answer = 'keep_both' then
    -- Both stand, and they go against each other.
    update public.clashes set kind = 'clash', held = false, answer = 'kept_mine', answered_by = v_me
    where id = v_c.id;
    insert into public.clash_views (clash_id, profile_id, done_at) values (v_c.id, v_me, now())
    on conflict (clash_id, profile_id) do update set done_at = coalesce(public.clash_views.done_at, now());
    return jsonb_build_object('did', 'kept');
  elsif p_answer = 'not_related' then
    perform private.dismiss_clash(v_c.id);
    return jsonb_build_object('did', 'dismissed');
  end if;
  raise exception 'Answer update_it, keep_both or not_related.' using errcode = '22023';
end;
$$;

-- What the check found: it saves the two together, and asks about an exception to your own rule ----

drop function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text);
drop function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text);
drop function private.clash_judged(uuid, uuid, text, text, text, uuid, text, integer, integer, integer, integer);

create function private.clash_judged(
  p_check_id uuid,
  p_decision_id uuid,
  p_words text,
  p_tool text,
  p_outcome text,
  p_against_id uuid,
  p_note text,
  p_standing integer,
  p_read integer,
  p_listed integer,
  p_ms integer,
  p_together text default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_note text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), 500), '');
  v_outcome text := p_outcome;
  -- The decision the two make together: one that doesn't fit in a title is left out, never cut.
  v_together text := nullif(btrim(regexp_replace(coalesce(p_together, ''), '\s+', ' ', 'g')), '');
  v_d public.decisions;
  v_other public.decisions;
  v_against_words text;
  v_old public.clashes;
  v_clash public.clashes;
  v_into public.decisions;
  v_check uuid;
  v_same boolean;
  v_hold boolean;
  v_kind text := 'clash';
  v_state text;
begin
  if char_length(v_together) > 200 then
    v_together := null;
  end if;
  select d.* into v_d from public.decisions d where d.id = p_decision_id;
  if v_me is null or not found or not private.is_project_member(v_d.project_id) then
    raise exception 'That decision isn''t in your projects.' using errcode = 'P0002';
  end if;
  if v_outcome is null or v_outcome not in ('clear', 'clash', 'update', 'failed') then
    raise exception 'A check ends clear, clash, update or failed.' using errcode = '22023';
  end if;

  -- A clash is with a decided decision that stands in the same project, and an update is of one,
  -- or of an open question. Both come with their reason.
  if v_outcome in ('clash', 'update') then
    select o.* into v_other
    from public.decisions o
    where o.id = p_against_id and o.project_id = v_d.project_id and o.id <> v_d.id
      and o.id is distinct from v_d.replaces_id
      and (
        private.decision_stands(o.id)
        or (v_outcome = 'update' and o.state = 'open' and o.withdrawn_at is null)
      );
    if not found or v_note is null then
      v_outcome := 'failed';
    else
      v_against_words := private.decision_words(v_other.title, v_other.why);
    end if;
  end if;

  insert into public.clash_checks (
    id, project_id, decision_id, words, asked_by, tool, standing, read, listed,
    outcome, against_id, against_words, note, ms, together
  ) values (
    coalesce(p_check_id, gen_random_uuid()), v_d.project_id, v_d.id, coalesce(p_words, ''), v_me, p_tool,
    greatest(coalesce(p_standing, 0), 0), greatest(coalesce(p_read, 0), 0), greatest(coalesce(p_listed, 0), 0),
    v_outcome,
    case when v_outcome in ('clash', 'update') then v_other.id end,
    case when v_outcome in ('clash', 'update') then v_against_words end,
    case when v_outcome in ('clash', 'update') then v_note end,
    case when p_ms >= 0 then p_ms end,
    case when v_outcome in ('clash', 'update') then v_together end
  )
  returning id into v_check;

  -- Its words changed while it was read, or it was withdrawn: this finding is about the old ones.
  v_same := v_d.withdrawn_at is null and private.decision_words(v_d.title, v_d.why) = coalesce(p_words, '');
  if not v_same or v_outcome = 'failed' then
    return jsonb_build_object('check_id', v_check, 'outcome', v_outcome, 'state', case when v_same then 'failed' else 'stale' end);
  end if;

  -- A clash (or a question) Whyspace found before, and didn't find again now that one of the two
  -- decisions reads differently or the other no longer stands, is over.
  update public.clashes x set state = 'resolved'
  where x.decision_id = v_d.id and x.state = 'open' and x.by_whyspace
    and (v_outcome = 'clear' or x.clashes_with_id <> v_other.id)
    and (
      not (
        private.decision_stands(x.clashes_with_id)
        or (x.kind = 'update' and exists (
          select 1 from public.decisions q
          where q.id = x.clashes_with_id and q.state = 'open' and q.withdrawn_at is null
        ))
      )
      or not coalesce((
        select k.words = p_words and k.against_words = private.decision_words(o.title, o.why)
        from public.clash_checks k, public.decisions o
        where k.id = x.check_id and o.id = x.clashes_with_id
      ), false)
    );

  if v_outcome = 'clear' then
    return jsonb_build_object('check_id', v_check, 'outcome', v_outcome, 'state', 'clear');
  end if;

  -- An update. Only a decision as it was logged takes another's place, and only its author's own
  -- check decides what that becomes: one edited since, or read again on someone else's check, is
  -- recorded as a clash, as before.
  if v_outcome = 'update' and v_d.version = 1 and v_d.state = 'confirmed' and v_d.folded_into is null
     and v_me = v_d.author_id then
    if v_other.state = 'open'
       or v_other.author_id = v_d.author_id
       or exists (
         select 1 from public.decision_versions v
         where v.decision_id = v_other.id and v.number = v_other.version and v.saved_by = v_d.author_id
       ) then
      -- Their own decision (they made it, or made its newest version), or an open question: it
      -- becomes its next version now.
      -- It reads as the two together, so a change to one part keeps the rest.
      v_into := private.fold_decision(v_d.id, v_other.id, v_together);
      return jsonb_build_object(
        'check_id', v_check,
        'outcome', v_outcome,
        'state', 'folded',
        'folded', jsonb_build_object('id', v_into.id, 'title', v_into.title, 'version', v_into.version)
      );
    end if;
    -- A teammate's: whoever made the new one is asked first, and only they see it until then.
    v_kind := 'update';
  end if;

  -- An exception to a rule of their own (they made it or its newest version), made in a decision as
  -- it was logged: its author's own check asks them whether to write it into the rule (Keller,
  -- Dec 12), when the check wrote the rule with the exception in it.
  if v_outcome = 'clash' and v_together is not null and v_d.version = 1 and v_d.state = 'confirmed'
     and v_d.folded_into is null and v_me = v_d.author_id
     and (
       v_other.author_id = v_d.author_id
       or exists (
         select 1 from public.decision_versions v
         where v.decision_id = v_other.id and v.number = v_other.version and v.saved_by = v_d.author_id
       )
     ) then
    v_kind := 'exception';
  end if;

  -- An AI tool's person gets asked first. In Whyspace there's no moment to ask a clash, but an
  -- update of a teammate's decision, or an exception to your own rule, is always asked.
  v_hold := p_tool is not null or v_kind in ('update', 'exception');

  select x.* into v_old from public.clashes x
  where x.decision_id = v_d.id and x.clashes_with_id = v_other.id;
  if found and v_old.state = 'open' and v_old.kind = v_kind then
    -- Already known. One Whyspace found now stands on these words.
    update public.clashes set check_id = v_check, note = v_note, together = case when v_kind = 'clash' then null else v_together end
    where id = v_old.id and by_whyspace
    returning * into v_clash;
    if not found then
      v_clash := v_old;
    end if;
    v_state := 'known';
  elsif found and v_old.state <> 'open' and private.clash_answered_on(v_old, p_words, v_against_words) then
    -- Its person already answered this pair on these words.
    v_state := 'answered';
  elsif found then
    -- Answered on other words, or found as the other kind: both people see it anew.
    delete from public.clash_views where clash_id = v_old.id;
    update public.clashes
    set state = 'open', note = v_note, by_whyspace = true, held = v_hold, check_id = v_check, kind = v_kind,
        together = case when v_kind = 'clash' then null else v_together end,
        answer = null, answer_note = null, asked_at = null, dismissed_by = null, dismissed_at = null,
        dismissed_words = null, dismissed_against_words = null, created_at = now()
    where id = v_old.id
    returning * into v_clash;
    v_state := 'new';
  else
    insert into public.clashes (project_id, decision_id, clashes_with_id, note, raised_by, by_whyspace, held, check_id, kind, together)
    values (v_d.project_id, v_d.id, v_other.id, v_note, null, true, v_hold, v_check, v_kind,
            case when v_kind = 'clash' then null else v_together end)
    returning * into v_clash;
    v_state := 'new';
  end if;

  return jsonb_strip_nulls(jsonb_build_object(
    'check_id', v_check,
    'outcome', v_outcome,
    'state', v_state,
    'clash', case when v_clash.id is not null then jsonb_strip_nulls(jsonb_build_object(
      'id', v_clash.id,
      'with', v_clash.clashes_with_id,
      'note', v_clash.note,
      'held', v_clash.held,
      'answer', v_clash.answer,
      'kind', v_clash.kind,
      'together', v_clash.together
    )) end
  ));
end;
$$;
comment on function private.clash_judged(uuid, uuid, text, text, text, uuid, text, integer, integer, integer, integer, text) is 'Saves what a clash check found. Clear closes a clash Whyspace had found before one of the two decisions changed. A clash is recorded at once for a decision made in Whyspace, and held for its person to answer when an AI tool logged it. An update of the author''s own decision, or of an open question, makes the new decision its next version, reading as the two together (fold_decision); an update of a teammate''s is asked first (kind update, held). An exception to a rule of the author''s own is asked first too, with the rule as it would read (kind exception, held). An update of a decision edited since it was logged is recorded as a clash, and so is an exception.';

-- The two steps the duet function saves a check with, each with p_together. Their old forms went
-- above, so a call without it (an older duet function) still finds one.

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
  p_question text default null,
  p_together text default null
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_saved jsonb;
begin
  perform private.from_whyspace();
  v_saved := private.clash_judged(p_check_id, p_decision_id, p_words, null, p_outcome, p_against_id, p_note,
                                  p_standing, p_read, p_listed, p_ms, p_together);
  if v_saved -> 'clash' ->> 'id' is not null then
    perform private.clash_set_question((v_saved -> 'clash' ->> 'id')::uuid, (v_saved ->> 'check_id')::uuid, p_question);
  end if;
  return v_saved;
end;
$$;
comment on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text, text) is 'For the duet function: saves what the clash check found for a decision made in Whyspace, with its short question and the decision the two make together. A clash is recorded at once.';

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
  p_question text default null,
  p_together text default null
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
                                  p_standing, p_read, p_listed, p_ms, p_together);
  if v_saved -> 'clash' ->> 'id' is not null then
    perform private.clash_set_question((v_saved -> 'clash' ->> 'id')::uuid, (v_saved ->> 'check_id')::uuid, p_question);
  end if;
  return v_saved;
end;
$$;
comment on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text, text) is 'For the duet function, when the connector asks: saves what the clash check found for a decision this AI tool just logged, with its short question and the decision the two make together. A clash is held until the tool''s person answers.';

-- "Add this exception to your rule?" ---------------------------------------------------------------

create function private.answer_exception(p_clash_id uuid, p_answer text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_c public.clashes;
  v_d public.decisions;
  v_o public.decisions;
  v_into public.decisions;
  v_words text;
begin
  select x.* into v_c from public.clashes x where x.id = p_clash_id for update;
  if v_me is null or not found or not private.is_project_member(v_c.project_id) or v_c.kind <> 'exception'
     or not private.is_decision_author(v_c.decision_id) then
    raise exception 'That question isn''t in your projects.' using errcode = 'P0002';
  end if;
  if v_c.state <> 'open' then
    raise exception 'It''s been answered.' using errcode = '22023';
  end if;
  select d.* into v_d from public.decisions d where d.id = v_c.decision_id;
  select o.* into v_o from public.decisions o where o.id = v_c.clashes_with_id;

  if p_answer = 'add_it' then
    if v_d.withdrawn_at is not null or v_o.withdrawn_at is not null or not private.decision_stands(v_o.id) then
      raise exception 'One of the two was archived or replaced since.' using errcode = '22023';
    end if;
    -- The rule with the exception in it was written for both as they read then.
    select k.against_words into v_words from public.clash_checks k where k.id = v_c.check_id;
    if v_c.together is null or v_words is distinct from private.decision_words(v_o.title, v_o.why) then
      raise exception 'Your rule changed since. Open it to add the exception there.' using errcode = 'PT409';
    end if;
    update public.clashes set state = 'resolved', held = false, resolved_by = v_me, resolved_at = now()
    where id = v_c.id;
    v_into := private.fold_decision(v_d.id, v_o.id, v_c.together, true);
    return jsonb_build_object('did', 'added', 'into', jsonb_build_object(
      'id', v_into.id, 'title', v_into.title, 'version', v_into.version));
  elsif p_answer = 'keep_both' then
    -- Both stand as they are, and the pair isn't asked about again on these words.
    perform private.dismiss_clash(v_c.id);
    return jsonb_build_object('did', 'apart');
  elsif p_answer = 'keep_rule' then
    -- The rule stands as it is, and the exception is archived, as Use theirs archives a decision.
    update public.clashes
    set state = 'resolved', held = false, answer = 'took_theirs', answered_by = v_me, resolved_by = v_me, resolved_at = now()
    where id = v_c.id;
    update public.decisions set withdrawn_at = coalesce(withdrawn_at, now()), withdrawn_by = coalesce(withdrawn_by, v_me)
    where id = v_d.id;
    return jsonb_build_object('did', 'withdrawn');
  end if;
  raise exception 'Answer add_it, keep_both or keep_rule.' using errcode = '22023';
end;
$$;
comment on function private.answer_exception(uuid, text) is 'Answers "Add this exception to your rule?", for public.answer_exception and the connector. add_it makes the rule''s next version read as the check wrote it with the exception in it, and archives the exception into it (Undo is unfold_decision), unless the rule changed since (PT409). keep_both leaves both as they are, not asked again on these words. keep_rule archives the exception. Only whoever made the exception answers.';

create function public.answer_exception(p_clash_id uuid, p_answer text) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.answer_exception(p_clash_id, p_answer)
$$;
comment on function public.answer_exception(uuid, text) is 'Answers "Add this exception to your rule?": add_it (the rule''s next version says it, with Undo), keep_both (both stand as they are) or keep_rule (the exception is archived).';

-- AI tools answer the exception question too ----------------------------------------------------
-- answer_clash takes add_it, keep_both (or use_mine, or not_a_clash) and use_theirs (keep my rule)
-- when what waits is "Add this exception to your rule?".

create or replace function public.connector_answer_clash(
  p_decision_id uuid,
  p_answer text,
  p_reason text default null,
  p_title text default null,
  p_why text default null
) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_client uuid;
  v_tool text;
  v_me uuid;
  v_reason text := nullif(left(btrim(regexp_replace(coalesce(p_reason, ''), '\s+', ' ', 'g')), 500), '');
  v_title text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_d public.decisions;
  v_other public.decisions;
  v_c public.clashes;
  v_did text;
  v_chat uuid;
  v_upd jsonb;
begin
  select * into v_client, v_tool, v_me from private.connector_enter();
  if not private.connector_owns_decision(p_decision_id, v_client, v_me) then
    raise exception 'You can only answer for a decision this tool logged for you.' using errcode = '42501';
  end if;
  select d.* into v_d from public.decisions d where d.id = p_decision_id;

  select x.* into v_c from public.clashes x
  where x.decision_id = v_d.id and x.state = 'open'
  order by x.held desc, x.created_at desc
  limit 1;
  if not found then
    raise exception 'That decision has no clash waiting for an answer.' using errcode = '22023';
  end if;
  select o.* into v_other from public.decisions o where o.id = v_c.clashes_with_id;

  -- "Add this exception to your rule?": the person said whether to write it into their rule.
  if v_c.kind = 'exception' then
    if p_answer not in ('add_it', 'keep_both', 'use_mine', 'use_theirs', 'not_a_clash') then
      raise exception 'Answer add_it, keep_both or use_theirs.' using errcode = '22023';
    end if;
    v_upd := private.answer_exception(v_c.id, case p_answer
      when 'add_it' then 'add_it'
      when 'use_theirs' then 'keep_rule'
      else 'keep_both' end);
    if v_upd->>'did' = 'added' then
      select d.* into v_d from public.decisions d where d.id = v_other.id;
    else
      select d.* into v_d from public.decisions d where d.id = p_decision_id;
    end if;
    return jsonb_strip_nulls(jsonb_build_object(
      'did', v_upd->>'did',
      'decision', private.decision_for_tools(v_d),
      'with', private.decision_for_tools(v_other),
      'same_person', true
    ));
  end if;

  -- "Update Ana's decision?": the person said whether theirs takes Ana's place.
  if v_c.kind = 'update' then
    if p_answer not in ('update_it', 'keep_both', 'use_mine', 'not_a_clash') then
      raise exception 'Answer update_it, keep_both or not_a_clash.' using errcode = '22023';
    end if;
    v_upd := private.answer_update(v_c.id, case p_answer
      when 'update_it' then 'update_it'
      when 'not_a_clash' then 'not_related'
      else 'keep_both' end);
    if v_upd->>'did' = 'updated' then
      select d.* into v_d from public.decisions d where d.id = v_other.id;
    else
      select d.* into v_d from public.decisions d where d.id = p_decision_id;
    end if;
    return jsonb_strip_nulls(jsonb_build_object(
      'did', v_upd->>'did',
      'decision', private.decision_for_tools(v_d),
      'with', private.decision_for_tools(v_other),
      'same_person', false
    ));
  end if;

  if p_answer = 'use_theirs' then
    if v_title <> '' and lower(v_title) <> lower(v_d.title) then
      -- The decision changes to follow theirs, and builds on it.
      if not private.tool_still_owns(v_d, v_me, v_tool) then
        raise exception 'It changed in Whyspace since you logged it, so it changes there now.' using errcode = '42501';
      end if;
      if char_length(v_title) > 200 then
        raise exception 'Keep the title under 200 characters, and put the reasons in the why.' using errcode = '22023';
      end if;
      if char_length(v_why) > 2000 then
        raise exception 'Keep the why under 2,000 characters.' using errcode = '22023';
      end if;
      update public.clashes set answer = 'took_theirs' where id = v_c.id;
      update public.decisions set title = v_title, why = coalesce(v_why, why) where id = v_d.id;
      insert into public.decision_links (project_id, decision_id, follows_id)
      values (v_d.project_id, v_d.id, v_other.id)
      on conflict (decision_id, follows_id) do nothing;
      v_did := 'changed';
    else
      perform public.answer_clash(v_c.id, 'took_theirs', null);
      v_did := 'withdrawn';
    end if;
  elsif p_answer = 'use_mine' then
    perform public.answer_clash(v_c.id, 'kept_mine', v_reason);
    v_did := case when v_other.author_id = v_me then 'replaced' else 'kept' end;
  elsif p_answer = 'ask_why' then
    if v_other.author_id = v_me then
      raise exception 'It''s their own decision, so there''s nobody to ask.' using errcode = '22023';
    end if;
    v_chat := public.talk_about_clash(v_c.id);
    v_did := 'asked';
  elsif p_answer = 'not_a_clash' then
    perform public.dismiss_clash(v_c.id);
    v_did := 'dismissed';
  else
    raise exception 'Answer use_theirs, use_mine, ask_why or not_a_clash.' using errcode = '22023';
  end if;

  select d.* into v_d from public.decisions d where d.id = p_decision_id;
  return jsonb_strip_nulls(jsonb_build_object(
    'did', v_did,
    'decision', private.decision_for_tools(v_d),
    'with', private.decision_for_tools(v_other),
    'same_person', v_other.author_id = v_me,
    'chat_id', v_chat
  ));
end;
$$;

comment on function public.connector_answer_clash(uuid, text, text, text, text) is 'For the connector: what the member told their AI tool when it passed a clash on. use_theirs changes the decision to follow the other one (with a new title), unless someone changed it in Whyspace since, or archives it, and no clash is recorded. use_mine records the clash, with their reason. ask_why records it and opens their DM with the other person. not_a_clash closes it as a wrong alarm. When it''s the question whether the decision updates a teammate''s: update_it makes it the next version of theirs (they''re told), keep_both records the clash, not_a_clash closes it. When it''s an exception to their own rule: add_it makes the rule''s next version say it, keep_both (or use_mine, not_a_clash) leaves both as they are, use_theirs archives the exception.';

-- Only the functions this adds or changes are granted, by name: a grant on the whole schema would
-- also hand back what an earlier migration took away on purpose (the duet function's proof).
revoke all on function private.fold_decision(uuid, uuid, text, boolean) from public, anon;
revoke all on function private.answer_exception(uuid, text) from public, anon;
revoke all on function private.clash_judged(uuid, uuid, text, text, text, uuid, text, integer, integer, integer, integer, text) from public, anon;
revoke all on function public.answer_exception(uuid, text) from public, anon;
revoke all on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text, text) from public, anon;
revoke all on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text, text) from public, anon;
grant execute on function private.fold_decision(uuid, uuid, text, boolean) to authenticated, service_role;
grant execute on function private.answer_exception(uuid, text) to authenticated, service_role;
grant execute on function private.clash_judged(uuid, uuid, text, text, text, uuid, text, integer, integer, integer, integer, text) to authenticated, service_role;
grant execute on function public.answer_exception(uuid, text) to authenticated, service_role;
grant execute on function public.clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text, text) to authenticated, service_role;
grant execute on function public.connector_clash_judged(uuid, uuid, text, text, uuid, text, integer, integer, integer, integer, text, text) to authenticated, service_role;
