-- Any member confirms a decision whose author left (Keller, Nov 18).
-- Only whoever logged a decision could confirm their guess, decide their open question or add
-- the why it's missing. Once they left its project, nobody could, so those waited forever. Now
-- any member of the workspace can do those three things for them:
-- * confirm a guess,
-- * decide an open question, which takes the answer as its title and confirms it in one go,
-- * add the why when it has none.
-- Someone with limited access can't. The decision keeps the name of whoever made it ("Decided
-- by"), and "Confirmed by" says who confirmed it. Nothing else about it changes for anyone but
-- its author: not a title once it's decided, its thread, what it replaced, or whether it's
-- withdrawn. A withdrawn decision stays withdrawn.

create policy "Members settle decisions whose author left" on public.decisions
  for update to authenticated
  using (
    withdrawn_at is null
    and private.is_full_member(private.project_workspace(project_id))
    and not private.in_project(project_id, author_id)
  )
  with check (
    private.is_full_member(private.project_workspace(project_id))
    and private.is_project_member(project_id)
  );

-- What someone other than its author can change on a decision, checked as it's saved. The rest
-- of this guard is as it was.
create or replace function private.guard_decision() returns trigger
language plpgsql set search_path = ''
as $$
declare
  -- Settling a decision changes these. The other triggers write who confirmed it and when, and
  -- when it last changed, and search is made from the title and why.
  v_settles constant text[] :=
    array['state', 'title', 'why', 'confirmed_by', 'confirmed_at', 'updated_at', 'search'];
begin
  if current_user in ('authenticated', 'anon') then
    if new.project_id is distinct from old.project_id then
      raise exception 'A decision stays in the project it was logged in.' using errcode = '42501';
    end if;
    if old.author_id is distinct from private.my_profile_id()
       and ((to_jsonb(new) - v_settles) is distinct from (to_jsonb(old) - v_settles)
         or (new.state is distinct from old.state
             and not (old.state in ('inferred', 'open') and new.state = 'confirmed'))
         or (new.title is distinct from old.title
             and not (old.state = 'open' and new.state = 'confirmed'))
         or (new.why is distinct from old.why
             and char_length(btrim(coalesce(old.why, ''))) > 0)) then
      raise exception 'Only whoever made a decision can change it. Once they''ve left, a member can confirm it, decide it or add its why.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;
