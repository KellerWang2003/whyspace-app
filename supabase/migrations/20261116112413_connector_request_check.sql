-- Switch on the check that runs before every API request.
--
-- Supabase's API reads this setting from the authenticator role and then calls
-- public.check_request() first on every request, so a token from a connected AI
-- tool gets the connector's functions and nothing else. It is its own migration
-- so the function could be tried on the live database before every request
-- started to depend on it.
--
-- To switch it off again:
--   alter role authenticator reset pgrst.db_pre_request;
--   notify pgrst, 'reload config';

do $$
begin
  -- A plain local Postgres has no authenticator role, so there is nothing to set.
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    execute 'alter role authenticator set pgrst.db_pre_request = ''public.check_request''';
  end if;
end;
$$;
notify pgrst, 'reload config';
