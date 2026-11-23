-- "Not a clash" runs in the private schema, like the rest of the clash judge.
--
-- A wrong alarm is saved with who said so and the words both decisions had then, and nobody
-- writes those by hand: the guard on clashes keeps them as they were. So closing a clash
-- this way runs with its owner's rights, and checks who is asking itself. That part moves to
-- the private schema, which the API doesn't serve, and public.dismiss_clash passes the call
-- on, the way public.clash_judged and public.clash_meanings do. Supabase's security advisor
-- warns about a function in the public schema that runs with its owner's rights for anyone
-- signed in, and this was the only one.
--
-- Nothing changes for people: the same people can say "Not a clash", and it does the same.

create function private.dismiss_clash(p_clash_id uuid) returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.my_profile_id();
  v_c public.clashes;
begin
  select x.* into v_c from public.clashes x where x.id = p_clash_id;
  if v_me is null or not found or not private.is_project_member(v_c.project_id)
     or (v_c.held and not private.is_decision_author(v_c.decision_id)) then
    raise exception 'This clash isn''t in your projects.' using errcode = 'P0002';
  end if;
  if not (
    private.is_decision_author(v_c.decision_id)
    or private.is_decision_author(v_c.clashes_with_id)
    or not private.in_project(v_c.project_id, (select d.author_id from public.decisions d where d.id = v_c.decision_id))
  ) then
    raise exception 'Only the two people whose decisions clash can say it isn''t one.' using errcode = '42501';
  end if;
  update public.clashes x
  set state = 'resolved', dismissed_by = v_me, dismissed_at = now(), resolved_by = v_me,
      dismissed_words = private.decision_words(d.title, d.why),
      dismissed_against_words = private.decision_words(o.title, o.why)
  from public.decisions d, public.decisions o
  where x.id = p_clash_id and x.state = 'open' and d.id = x.decision_id and o.id = x.clashes_with_id;
end;
$$;
comment on function private.dismiss_clash(uuid) is 'Closes a clash as a wrong alarm, for public.dismiss_clash. It runs with its owner''s rights, because nobody writes by hand who dismissed a clash or on which words. So it checks who is asking itself: one of the two people whose decisions clash, or any member once the person whose decision clashes has left.';

-- The same name, arguments and result, so its comment and who may call it stay as they were.
create or replace function public.dismiss_clash(p_clash_id uuid) returns void
language sql volatile security invoker set search_path = ''
as $$
  select private.dismiss_clash(p_clash_id)
$$;

grant execute on all functions in schema private to authenticated, service_role;
