-- AI tools get where each project stands (Keller, Dec 8 2026, UX audit fix 9: "The connector hands
-- over the context doc with the brief").
--
-- An AI tool that lists a person's projects got each one's name, brief and threads, and nothing on
-- where the work stands, so it advised from the brief alone. Now each project comes with its context
-- doc as where_it_stands: what the work is for, where it stands and what's still open, as Whyspace
-- keeps it and as people edited it, the same text as Where it stands on the project's Home. A project
-- whose doc isn't written yet has none. It's read as the person, like the rest of the list, so a
-- project's doc only goes to people in it. No table, row or rule changes here: the connector's list
-- gains one field.

create or replace function public.connector_projects() returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  v_me uuid;
  v_projects jsonb;
begin
  select o_profile into v_me from private.connector_enter();

  select coalesce(jsonb_agg(listed.project order by listed.name), '[]'::jsonb) into v_projects
  from (
    select p.name,
           jsonb_strip_nulls(jsonb_build_object(
             'id', p.id,
             'name', p.name,
             'workspace', w.name,
             'brief', nullif(btrim(p.brief), ''),
             -- The project's own doc, the one with no thread: one for each project.
             'where_it_stands', (
               select nullif(btrim(c.body), '')
               from public.context_docs c
               where c.project_id = p.id and c.thread_id is null
             ),
             'threads', coalesce((
               select jsonb_agg(
                 jsonb_strip_nulls(jsonb_build_object('id', t.id, 'name', t.name, 'about', nullif(btrim(t.intent), '')))
                 order by t.position, t.name)
               from public.threads t
               where t.project_id = p.id and t.archived_at is null
             ), '[]'::jsonb),
             'archived_threads', (
               select jsonb_agg(
                 jsonb_build_object('id', t.id, 'name', t.name, 'archived_on', to_char(t.archived_at, 'YYYY-MM-DD'))
                 order by t.archived_at desc, t.name)
               from public.threads t
               where t.project_id = p.id and t.archived_at is not null
             )
           )) as project
    from public.projects p
    left join public.workspaces w on w.id = p.workspace_id
    where p.archived_at is null
  ) listed;

  return jsonb_strip_nulls(jsonb_build_object(
    'member', (select pr.name from public.profiles pr where pr.id = v_me),
    'workspaces', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', w.id,
               'name', w.name,
               'access', case when w.owner_id = v_me then 'owner' when m.limited then 'limited' else 'member' end
             ) order by w.name, w.id), '[]'::jsonb)
      from public.workspace_members m
      join public.workspaces w on w.id = m.workspace_id
      where m.profile_id = v_me and m.left_at is null
    ),
    'projects', v_projects,
    'archived', (
      select jsonb_agg(private.project_for_tools(a) order by a.archived_at desc, a.id)
      from (
        select p.* from public.projects p
        where p.archived_at is not null
        order by p.archived_at desc, p.id
        limit 50
      ) a
    )
  ));
end;
$$;
comment on function public.connector_projects() is 'For the connector: the member''s workspaces with their access in each, their projects with each one''s brief, where it stands (its context doc), threads and archived threads, so the AI tool picks the right place and knows where the work stands, and their archived projects apart, latest first.';
