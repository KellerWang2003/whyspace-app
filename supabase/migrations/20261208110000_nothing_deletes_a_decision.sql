-- Nothing deletes a decision (Keller, Dec 8 2026, from the engineering audit).
--
-- Whyspace archives: nothing in the app deletes a decision, a clash or an artifact, and every
-- change to one is kept. Three access rules from before that still let someone delete them by
-- calling the API straight:
--
-- * a decision's author could delete it, with its versions, replies and clashes;
-- * whoever raised a clash could delete it, with what both people answered;
-- * whoever added or owns an artifact could delete it, with every version.
--
-- The first two go. The third is cut down to the one delete the app makes: taking back the
-- artifact it made a moment ago for an upload that then failed (addArtifactFile in lib/data.ts).
-- Tasks keep their rule, since the app deletes a task (an Undo right after adding one).

drop policy "Authors delete their decisions" on public.decisions;
drop policy "Raisers withdraw clashes" on public.clashes;

alter policy "Owners and adders remove artifacts" on public.artifacts
  rename to "Adders take back an upload that failed";
alter policy "Adders take back an upload that failed" on public.artifacts
  using (
    added_by = (select private.my_profile_id())
    and file_path is not null
    and body is null
    and created_at > now() - interval '10 minutes'
  );
