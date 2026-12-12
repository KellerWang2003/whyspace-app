-- Changed decisions are versions, not clashes (Keller, Dec 8 2026; rebuilt on Dec 11 on top of the
-- Dec 9 clash questions and clash emails, shipped with Jev).
--
-- Whyspace flagged a clash every time someone changed their mind: "Launch the beta on April 7"
-- went against their own "Launch the beta on March 10". Those are the same decision, changed.
-- Now the judge (duet/clash, prompt clash-verdict-6) says one of three things about a new
-- decision and the closest earlier one, without knowing who made either:
--
-- * update: it answers the same question, so it takes the earlier one's place (it reverses it,
--   changes a date, number or choice, adds detail, or answers an open question).
-- * clash: it answers a different or narrower question, and goes against what the earlier one
--   settled (an exception to a rule, a plan that depends on a date). As before.
-- * none.
--
-- What an update becomes is decided here, from who made each one:
--
-- * Your own earlier decision, or an open question: the new decision becomes its next version at
--   once (V2), and the new one is archived into it (folded_into). The app says so in a toast
--   with Undo (unfold_decision). Nothing alerts.
-- * A teammate's: whoever made the new decision is asked first, "Update Ana's decision?", on a
--   held row in clashes with kind 'update' that only they see. Update it makes it Ana's next
--   version and tells her (a notice); Keep both records it as a clash; Not related closes it as a
--   wrong alarm (answer_update).
--
-- A decision that was already edited after it was logged isn't folded into anything: an update
-- there is recorded as a clash, as before.
--
-- The Dec 9 pieces stay as they are. Only a clash gets the short question the card asks (an update
-- saves none). Clash emails (still off) never go for an update: its row stays held until it's
-- answered, and Keep both turns it into a clash, which is owed one like any other.

-- What the check found can be an update --------------------------------------------------------

alter table public.clash_checks drop constraint clash_checks_outcome_check;
alter table public.clash_checks
  add constraint clash_checks_outcome_check check (outcome in ('clear', 'clash', 'update', 'failed'));
comment on column public.clash_checks.outcome is 'clear: it goes against nothing. clash: it goes against against_id. update: it answers the same question as against_id, so it takes its place. failed: the check couldn''t finish.';

-- A clash, or the question whether one decision takes another's place --------------------------

alter table public.clashes
  add column kind text not null default 'clash' check (kind in ('clash', 'update'));
comment on column public.clashes.kind is 'clash: the two decisions disagree. update: Whyspace asks whoever made decision_id whether it takes the place of a teammate''s decision (clashes_with_id), "Update Ana''s decision?". An update stays held, so only they see it, until they answer: Update it, Keep both (it becomes a clash) or Not related.';

-- A decision that became another one's next version ---------------------------------------------

alter table public.decisions
  add column folded_into uuid,
  add constraint decisions_folded_into_fkey foreign key (folded_into, project_id)
    references public.decisions (id, project_id) on delete set null (folded_into);
comment on column public.decisions.folded_into is 'The decision this one became the next version of. It''s archived from then on, and its link opens that decision. Undo (unfold_decision) brings it back as a decision of its own.';
create index decisions_folded_into_idx on public.decisions (folded_into);

alter table public.decision_versions
  add column folded_from uuid references public.decisions (id) on delete set null;
comment on column public.decision_versions.folded_from is 'The new decision this version came from, when Whyspace saw that it took this decision''s place.';
create index decision_versions_folded_from_idx on public.decision_versions (folded_from);

-- A folded decision stays folded until Undo. Nobody restores or edits it by hand.
create or replace function private.guard_decision() returns trigger
language plpgsql set search_path = ''
as $$
declare
  -- What a change can touch. The other triggers write who decided and archived it, when it last
  -- changed and its version, and search is made from the title and why.
  v_changes constant text[] := array[
    'title', 'why', 'state', 'thread_id', 'decide_by', 'replaces_id', 'withdrawn_at', 'withdrawn_by',
    'confirmed_by', 'confirmed_at', 'updated_at', 'version', 'search'
  ];
begin
  if current_user in ('authenticated', 'anon') then
    if new.project_id is distinct from old.project_id then
      raise exception 'A decision stays in the project it was logged in.' using errcode = '42501';
    end if;
    if old.folded_into is not null then
      raise exception 'It''s a version of another decision now. Undo brings it back.' using errcode = '42501';
    end if;
    if (to_jsonb(new) - v_changes) is distinct from (to_jsonb(old) - v_changes) then
      raise exception 'Who logged a decision, and where and when it came from, stay as they are.'
        using errcode = '42501';
    end if;
    if old.state <> 'open' and new.state = 'open' then
      raise exception 'A decision can''t go back to being an open question.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- Versions: a fold is always a version of its own, and Undo takes it away again ---------------

create or replace function private.number_decision_version() returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_last public.decision_versions;
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    return new;
  end if;
  -- Undoing a fold goes back to the version before it.
  if coalesce(current_setting('whyspace.unfolding', true), '') = 'on' then
    new.version := old.version - 1;
    return new;
  end if;
  new.version := old.version;
  if new.title is not distinct from old.title and new.why is not distinct from old.why
     and new.state is not distinct from old.state
     and coalesce(current_setting('whyspace.folding', true), '') = '' then
    return new;
  end if;
  select v.* into v_last from public.decision_versions v
  where v.decision_id = old.id and v.number = old.version;
  if found
     and coalesce(current_setting('whyspace.restoring', true), '') = ''
     and coalesce(current_setting('whyspace.folding', true), '') = ''
     and new.state = old.state
     and v_last.kind in ('logged', 'edited')
     and v_last.folded_from is null
     and v_last.saved_by = private.my_profile_id()
     and v_last.tool is not distinct from private.change_tool()
     and v_last.saved_at > now() - interval '10 minutes' then
    return new;
  end if;
  new.version := old.version + 1;
  return new;
end;
$$;

create or replace function private.keep_decision_version() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_restored integer := nullif(current_setting('whyspace.restoring', true), '')::integer;
  v_folding uuid := nullif(current_setting('whyspace.folding', true), '')::uuid;
  v_me uuid := private.my_profile_id();
  v_tool text := private.change_tool();
begin
  if tg_op = 'INSERT' then
    insert into public.decision_versions (decision_id, project_id, number, title, why, state, kind, saved_by, tool, saved_at)
    values (new.id, new.project_id, 1, new.title, new.why, new.state, 'logged',
            coalesce(v_me, new.author_id), coalesce(new.logged_by_tool, v_tool), new.created_at);
    return null;
  end if;
  if coalesce(current_setting('whyspace.unfolding', true), '') = 'on' then
    delete from public.decision_versions where decision_id = new.id and number = old.version;
    return null;
  end if;
  if new.version = old.version then
    if new.title is not distinct from old.title and new.why is not distinct from old.why
       and new.state is not distinct from old.state then
      return null;
    end if;
    update public.decision_versions
    set title = new.title, why = new.why, state = new.state
    where decision_id = new.id and number = new.version;
  else
    insert into public.decision_versions (decision_id, project_id, number, title, why, state, kind, restored_from, saved_by, tool, folded_from)
    values (new.id, new.project_id, new.version, new.title, new.why, new.state,
            case when v_restored is not null then 'restored'
                 when old.state = 'open' and new.state <> 'open' then 'decided'
                 else 'edited' end,
            v_restored, coalesce(v_me, new.author_id), v_tool, v_folding);
  end if;
  return null;
end;
$$;

-- Folding: the new decision becomes the earlier one's next version ------------------------------

create function private.fold_decision(p_new uuid, p_into uuid) returns public.decisions
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_new public.decisions;
  v_into public.decisions;
begin
  select d.* into v_new from public.decisions d where d.id = p_new for update;
  select d.* into v_into from public.decisions d where d.id = p_into for update;
  if v_new.id is null or v_into.id is null or v_new.project_id <> v_into.project_id
     or v_new.withdrawn_at is not null or v_into.withdrawn_at is not null then
    raise exception 'One of the two decisions was archived a moment ago.' using errcode = '22023';
  end if;
  perform set_config('whyspace.folding', v_new.id::text, true);
  update public.decisions
  set title = v_new.title,
      why = v_new.why,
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
comment on function private.fold_decision(uuid, uuid) is 'Makes a new decision the next version of an earlier one (or the answer to an open question): the earlier one takes its title and why as a version of its own (decision_versions.folded_from), and the new one is archived into it (folded_into). The callers decide who may.';

-- Undo: the two are apart again, and the pair isn't asked about again on these words.
create function private.unfold_decision(p_decision_id uuid) returns uuid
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
  where k.decision_id = v_new.id and k.against_id = v_into.id and k.outcome = 'update' and k.note is not null
  order by k.created_at desc limit 1;
  insert into public.clashes (
    project_id, decision_id, clashes_with_id, note, state, raised_by, by_whyspace, held, kind,
    resolved_by, resolved_at, dismissed_by, dismissed_at, dismissed_words, dismissed_against_words
  ) values (
    v_new.project_id, v_new.id, v_into.id, coalesce(v_note, 'Kept as a decision of its own.'), 'resolved', null, true, false, 'update',
    v_me, now(), v_me, now(), private.decision_words(v_new.title, v_new.why), private.decision_words(v_prev.title, v_prev.why)
  )
  on conflict (decision_id, clashes_with_id) do update
  set state = 'resolved', held = false, kind = 'update', resolved_by = v_me, resolved_at = now(),
      dismissed_by = v_me, dismissed_at = now(), dismissed_words = excluded.dismissed_words,
      dismissed_against_words = excluded.dismissed_against_words;
  return v_into.id;
end;
$$;
comment on function private.unfold_decision(uuid) is 'Undo for a fold, for public.unfold_decision: the earlier decision goes back to the version before, and the new one is a decision of its own again. Only whoever made the new version, or the new decision''s author, can, and only while nobody changed the earlier one since (PT409).';

create function public.unfold_decision(p_decision_id uuid) returns uuid
language sql volatile security invoker set search_path = ''
as $$
  select private.unfold_decision(p_decision_id)
$$;
comment on function public.unfold_decision(uuid) is 'Undo after Whyspace made a new decision the next version of an earlier one: both are decisions of their own again, and the pair isn''t raised again on these words. Answers with the earlier decision''s id.';
revoke all on function public.unfold_decision(uuid) from public, anon;
grant execute on function public.unfold_decision(uuid) to authenticated, service_role;

-- "Update Ana's decision?" ----------------------------------------------------------------------

create function private.answer_update(p_clash_id uuid, p_answer text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_c public.clashes;
  v_d public.decisions;
  v_o public.decisions;
  v_into public.decisions;
  v_name text;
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
    v_into := private.fold_decision(v_d.id, v_o.id);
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
comment on function private.answer_update(uuid, text) is 'Answers "Update Ana''s decision?", for public.answer_update and the connector. update_it makes the new decision the next version of the teammate''s one and tells them (a notice). keep_both records the two as a clash. not_related closes it as a wrong alarm. Only whoever made the new decision answers.';

create function public.answer_update(p_clash_id uuid, p_answer text) returns jsonb
language sql volatile security invoker set search_path = ''
as $$
  select private.answer_update(p_clash_id, p_answer)
$$;
comment on function public.answer_update(uuid, text) is 'Answers "Update Ana''s decision?": update_it (it becomes the next version of theirs, and they''re told), keep_both (both stand, as a clash) or not_related (a wrong alarm).';
revoke all on function public.answer_update(uuid, text) from public, anon;
grant execute on function public.answer_update(uuid, text) to authenticated, service_role;

-- What the check reads: open questions too ------------------------------------------------------

create or replace function private.clash_read(
  p_decision_id uuid,
  p_meaning extensions.vector,
  p_everything boolean,
  p_tool text
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  -- Past this many confirmed decisions it reads the thread, the linked ones and the
  -- closest in meaning. Meanings are saved from half that, so they're there by then.
  c_all constant integer := 1000;
  c_closest constant integer := 200;
  v_me uuid := private.my_profile_id();
  v_d public.decisions;
  v_words text;
  v_workspace uuid;
  v_standing integer;
  v_candidates jsonb;
  v_needs_meaning boolean;
  v_open jsonb;
  v_owed jsonb := '[]'::jsonb;
  v_again jsonb;
begin
  select d.* into v_d from public.decisions d where d.id = p_decision_id and d.withdrawn_at is null;
  if not found then
    raise exception 'That decision isn''t in your projects, or it was withdrawn.' using errcode = 'P0002';
  end if;
  v_words := private.decision_words(v_d.title, v_d.why);
  v_workspace := private.project_workspace(v_d.project_id);

  if (select count(*) from public.clash_checks k
      where k.asked_by = v_me and k.created_at > now() - interval '1 hour') >= 300 then
    raise exception 'That''s 300 checks in an hour. Try again later.' using errcode = '54000';
  end if;

  with standing as (
    select c.id, c.title, c.why, c.thread_id, c.author_id, c.state,
      coalesce(c.confirmed_at, c.decided_at) as at,
      case
        when v_d.thread_id is not null and c.thread_id = v_d.thread_id then 0
        -- It builds on this one, this one builds on it, or the same with the decision it replaces.
        when exists (
          select 1 from public.decision_links l
          where (l.decision_id in (v_d.id, v_d.replaces_id) and l.follows_id = c.id)
             or (l.decision_id = c.id and l.follows_id in (v_d.id, v_d.replaces_id))
        ) then 1
        -- They reach the same doc or the same knot.
        when exists (
          select 1 from public.decision_artifacts a
          join public.decision_artifacts b
            on b.artifact_id = a.artifact_id or b.knot_id = a.knot_id
          where a.decision_id in (v_d.id, v_d.replaces_id) and b.decision_id = c.id
        ) then 1
        -- They came from the same doc.
        when exists (
          select 1 from public.decision_sources a
          join public.decision_sources b on b.artifact_id = a.artifact_id
          where a.decision_id in (v_d.id, v_d.replaces_id) and b.decision_id = c.id
        ) then 1
        -- One reaches the knot the other made.
        when exists (
          select 1 from public.knots k
          join public.decision_artifacts a on a.knot_id = k.id
          where (k.decision_id in (v_d.id, v_d.replaces_id) and a.decision_id = c.id)
             or (k.decision_id = c.id and a.decision_id in (v_d.id, v_d.replaces_id))
        ) then 1
        else 2
      end as tier,
      case when p_meaning is not null then (
        select m.meaning operator(extensions.<=>) p_meaning
        from public.decision_meanings m
        where m.decision_id = c.id and m.words = private.decision_words(c.title, c.why)
      ) end as far
    from public.decisions c
    where c.project_id = v_d.project_id
      and c.id <> v_d.id
      -- Decided ones, and open questions: the new decision may answer one.
      and c.state in ('confirmed', 'open')
      and c.withdrawn_at is null
      -- The one it replaces on purpose, and any that a newer confirmed decision replaced, don't stand.
      and c.id is distinct from v_d.replaces_id
      and not exists (
        select 1 from public.decisions n
        where n.replaces_id = c.id and n.state = 'confirmed' and n.withdrawn_at is null
      )
      -- A pair its person already answered on these same words isn't asked again.
      and not exists (
        select 1 from public.clashes x
        where x.decision_id = v_d.id and x.clashes_with_id = c.id
          and private.clash_answered_on(x, v_words, private.decision_words(c.title, c.why))
      )
  ),
  ranked as (
    select s.*,
      count(*) over () as total,
      case when s.tier = 2 and s.far is not null then
        row_number() over (partition by (s.tier = 2 and s.far is not null) order by s.far)
      end as nearness
    from standing s
  ),
  kept as (
    -- Nothing is left out for having no meaning saved yet: it's read until it has one.
    select r.* from ranked r
    where r.total <= c_all or coalesce(p_everything, false)
       or r.tier < 2 or r.far is null or r.nearness <= c_closest
  )
  select
    coalesce((select max(r.total) from ranked r), 0),
    coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'id', k.id,
      'title', k.title,
      'why', nullif(btrim(k.why), ''),
      'thread', (select t.name from public.threads t where t.id = k.thread_id),
      'by', (select p.name from public.profiles p where p.id = k.author_id),
      'author_id', k.author_id,
      'on', to_char(k.at, 'YYYY-MM-DD'),
      'near', case k.tier when 0 then 'thread' when 1 then 'linked' else 'rest' end,
      'open', case when k.state = 'open' then true end
    )) order by k.tier, k.far nulls last, k.at desc), '[]'::jsonb)
  into v_standing, v_candidates
  from kept k;

  -- Too many to read whole, and no meaning to pick the closest by: say so, and send none.
  v_needs_meaning := v_standing > c_all and p_meaning is null and not coalesce(p_everything, false);
  if v_needs_meaning then
    v_candidates := '[]'::jsonb;
  end if;

  -- The clash it already has. One a member raised by hand stands as it is. One Whyspace
  -- found stands while both decisions say what they said and the other still stands.
  select jsonb_strip_nulls(jsonb_build_object(
    'id', x.id,
    'with', x.clashes_with_id,
    'against', jsonb_strip_nulls(jsonb_build_object(
      'id', o.id,
      'title', o.title,
      'why', nullif(btrim(o.why), ''),
      'thread', (select t.name from public.threads t where t.id = o.thread_id),
      'by', (select p.name from public.profiles p where p.id = o.author_id),
      'author_id', o.author_id,
      'on', to_char(coalesce(o.confirmed_at, o.decided_at), 'YYYY-MM-DD')
    )),
    'note', x.note,
    'held', x.held,
    'answer', x.answer,
    'kind', x.kind,
    'same_words', not x.by_whyspace or (
      (private.decision_stands(o.id) or (x.kind = 'update' and o.state = 'open' and o.withdrawn_at is null))
      and coalesce((
        select k.words = v_words and k.against_words = private.decision_words(o.title, o.why)
        from public.clash_checks k where k.id = x.check_id
      ), false)
    )
  ))
  into v_open
  from public.clashes x
  join public.decisions o on o.id = x.clashes_with_id
  where x.decision_id = v_d.id and x.state = 'open'
  order by x.created_at
  limit 1;

  -- Decisions with no meaning saved yet, this one first, for the check to fill in as it goes.
  if v_standing > c_all / 2 then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id,
      'words', private.decision_words(o.title, o.why),
      'text', o.title || coalesce(E'\n' || nullif(btrim(o.why), ''), '')
    )), '[]'::jsonb)
    into v_owed
    from (
      select c.id, c.title, c.why
      from public.decisions c
      where c.project_id = v_d.project_id and c.withdrawn_at is null
        and (c.state = 'confirmed' or c.id = v_d.id)
        and not exists (
          select 1 from public.decision_meanings m
          where m.decision_id = c.id and m.words = private.decision_words(c.title, c.why)
        )
      order by (c.id = v_d.id) desc, c.decided_at desc
      limit 25
    ) o;
  end if;

  -- Decisions whose clash was found against this one as it used to read, or against the
  -- one it now replaces: they're read again.
  select coalesce(jsonb_agg(a.decision_id), '[]'::jsonb)
  into v_again
  from (
    select distinct x.decision_id
    from public.clashes x
    left join public.clash_checks k on k.id = x.check_id
    where x.project_id = v_d.project_id and x.state = 'open' and x.by_whyspace
      and x.decision_id <> v_d.id
      and (
        (x.clashes_with_id = v_d.id and k.against_words is distinct from v_words)
        or (x.clashes_with_id = v_d.replaces_id and v_d.state = 'confirmed')
      )
    limit 5
  ) a;

  return jsonb_build_object(
    'decision', jsonb_strip_nulls(jsonb_build_object(
      'id', v_d.id,
      'title', v_d.title,
      'why', nullif(btrim(v_d.why), ''),
      'state', v_d.state,
      'thread', (select t.name from public.threads t where t.id = v_d.thread_id),
      'by', (select p.name from public.profiles p where p.id = v_d.author_id),
      'author_id', v_d.author_id,
      'project', (select pj.name from public.projects pj where pj.id = v_d.project_id),
      'project_id', v_d.project_id,
      'replaces', (
        select jsonb_strip_nulls(jsonb_build_object('title', o.title, 'why', nullif(btrim(o.why), '')))
        from public.decisions o where o.id = v_d.replaces_id
      ),
      'builds_on', (
        select jsonb_agg(f.title order by f.decided_at)
        from public.decision_links l
        join public.decisions f on f.id = l.follows_id
        where l.decision_id = v_d.id and f.withdrawn_at is null
      )
    )),
    'words', v_words,
    'workspace_id', v_workspace,
    'ai_on', coalesce(private.ai_on(v_workspace), false),
    'asked_by', v_me,
    'tool', p_tool,
    'standing', v_standing,
    'needs_meaning', v_needs_meaning,
    'narrowed', v_standing > c_all and jsonb_array_length(v_candidates) < v_standing,
    'candidates', v_candidates,
    'open', v_open,
    'owed', v_owed,
    'again', v_again
  );
end;
$$;
comment on function private.clash_read(uuid, extensions.vector, boolean, text) is 'What the clash check reads for one decision: the decision, and every decided decision in its project that still stands and every open question, closest first (the same thread, then the linked ones, then the rest). Past 1,000 it asks for the decision''s meaning, then keeps the thread, the linked ones, the 200 closest in meaning and any with no meaning saved yet. Nothing is left out for not sharing a word.';

-- What the check found: an update folds, asks, or is recorded as a clash -------------------------

create or replace function private.clash_judged(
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
  p_ms integer
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_note text := nullif(left(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), 500), '');
  v_outcome text := p_outcome;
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
    outcome, against_id, against_words, note, ms
  ) values (
    coalesce(p_check_id, gen_random_uuid()), v_d.project_id, v_d.id, coalesce(p_words, ''), v_me, p_tool,
    greatest(coalesce(p_standing, 0), 0), greatest(coalesce(p_read, 0), 0), greatest(coalesce(p_listed, 0), 0),
    v_outcome,
    case when v_outcome in ('clash', 'update') then v_other.id end,
    case when v_outcome in ('clash', 'update') then v_against_words end,
    case when v_outcome in ('clash', 'update') then v_note end,
    case when p_ms >= 0 then p_ms end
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
      v_into := private.fold_decision(v_d.id, v_other.id);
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

  -- An AI tool's person gets asked first. In Whyspace there's no moment to ask a clash, but an
  -- update of a teammate's decision is always asked.
  v_hold := p_tool is not null or v_kind = 'update';

  select x.* into v_old from public.clashes x
  where x.decision_id = v_d.id and x.clashes_with_id = v_other.id;
  if found and v_old.state = 'open' and v_old.kind = v_kind then
    -- Already known. One Whyspace found now stands on these words.
    update public.clashes set check_id = v_check, note = v_note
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
        answer = null, answer_note = null, asked_at = null, dismissed_by = null, dismissed_at = null,
        dismissed_words = null, dismissed_against_words = null, created_at = now()
    where id = v_old.id
    returning * into v_clash;
    v_state := 'new';
  else
    insert into public.clashes (project_id, decision_id, clashes_with_id, note, raised_by, by_whyspace, held, check_id, kind)
    values (v_d.project_id, v_d.id, v_other.id, v_note, null, true, v_hold, v_check, v_kind)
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
      'kind', v_clash.kind
    )) end
  ));
end;
$$;
comment on function private.clash_judged(uuid, uuid, text, text, text, uuid, text, integer, integer, integer, integer) is 'Saves what a clash check found. Clear closes a clash Whyspace had found before one of the two decisions changed. A clash is recorded at once for a decision made in Whyspace, and held for its person to answer when an AI tool logged it. An update of the author''s own decision, or of an open question, makes the new decision its next version (fold_decision); an update of a teammate''s is asked first (kind update, held). An update of a decision edited since it was logged is recorded as a clash.';

-- Nobody changes what kind a row is by hand, or raises a question in Whyspace's name ------------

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
    -- "Update Ana's decision?" is answered through answer_update, never by hand.
    if old.kind = 'update' then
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

-- Confirming a decision records the clash an AI tool was still asking about, never the question
-- whether it updates a teammate's.
create or replace function private.clashes_follow_decision() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.state = 'confirmed' and old.state is distinct from 'confirmed' then
    update public.clashes set held = false
    where decision_id = new.id and held and state = 'open' and kind = 'clash';
  end if;
  -- A withdrawn decision clashes with nothing, and nothing clashes with it.
  if new.withdrawn_at is not null and old.withdrawn_at is null then
    update public.clashes set state = 'resolved'
    where state = 'open' and (decision_id = new.id or clashes_with_id = new.id);
  end if;
  return null;
end;
$$;

-- AI tools answer the question too -----------------------------------------------------------
-- answer_clash takes update_it, keep_both (or use_mine) and not_a_clash when the clash waiting is
-- the question whether the decision takes a teammate's place.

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

comment on function public.connector_answer_clash(uuid, text, text, text, text) is 'For the connector: what the member told their AI tool when it passed a clash on. use_theirs changes the decision to follow the other one (with a new title), unless someone changed it in Whyspace since, or archives it, and no clash is recorded. use_mine records the clash, with their reason. ask_why records it and opens their DM with the other person. not_a_clash closes it as a wrong alarm. When it''s the question whether the decision updates a teammate''s: update_it makes it the next version of theirs (they''re told), keep_both records the clash, not_a_clash closes it.';

-- Only the three new private functions are granted, by name: a grant on the whole schema would
-- also hand back what an earlier migration took away on purpose (the duet function's proof).
revoke all on function private.fold_decision(uuid, uuid) from public, anon;
revoke all on function private.unfold_decision(uuid) from public, anon;
revoke all on function private.answer_update(uuid, text) from public, anon;
grant execute on function private.fold_decision(uuid, uuid) to authenticated, service_role;
grant execute on function private.unfold_decision(uuid) to authenticated, service_role;
grant execute on function private.answer_update(uuid, text) to authenticated, service_role;
