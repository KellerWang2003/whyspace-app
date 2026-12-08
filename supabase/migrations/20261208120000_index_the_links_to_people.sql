-- Indexes for the links that had none (Keller, Dec 8 2026, from the engineering audit).
--
-- When a row is removed (someone's profile, a decision, an artifact, a project), the database
-- looks through every table that points at it. Twelve of those links had no index of their own,
-- so each look read the whole table: fine with a few hundred rows, slow with many. Supabase's
-- advisor lists them as "unindexed foreign keys". One more is for the proofs table this week's
-- migration added.
--
-- Nothing else changes: no table, rule or function.

create index artifact_versions_artifact_project_fk_idx on public.artifact_versions (artifact_id, project_id);
create index artifacts_owner_fk_idx on public.artifacts (owner_id);
create index decision_deciders_profile_fk_idx on public.decision_deciders (profile_id);
create index decision_versions_decision_project_fk_idx on public.decision_versions (decision_id, project_id);
create index duet_actions_teammate_fk_idx on public.duet_actions (teammate_id);
create index invites_project_workspace_fk_idx on public.invites (project_id, workspace_id);
create index knot_assignees_profile_fk_idx on public.knot_assignees (profile_id);
create index knots_assignee_fk_idx on public.knots (assignee_id);
create index meeting_attendees_profile_fk_idx on public.meeting_attendees (profile_id);
create index meetings_host_fk_idx on public.meetings (host_id);
create index notices_sender_fk_idx on public.notices (sender_id);
create index past_project_members_profile_fk_idx on private.past_project_members (profile_id);
create index duet_proofs_user_fk_idx on private.duet_proofs (user_id);
