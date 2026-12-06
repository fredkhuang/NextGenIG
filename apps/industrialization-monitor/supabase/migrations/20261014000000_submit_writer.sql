-- Least-privilege access for the public submission form: a `submit_writer` login that can only
-- (1) read a narrow lookup schema used to match submissions to tracked companies and sites,
-- (2) count a visitor's recent submissions, and (3) insert pending submissions and proposals.
-- It cannot read back, edit or delete anything. Password set out-of-band (never committed).

create schema if not exists intake;
revoke all on schema intake from public, anon, authenticated;

create view intake.companies as
  select id, name, normalized_name from public.companies;
create view intake.company_aliases as
  select company_id, normalized_alias from public.company_aliases;
create view intake.sites as
  select id, company_id, address, city, state, country, status::text as status, mfg_type::text as mfg_type,
         site_type::text as site_type, sqft, cost_mm, full_time_jobs
  from public.sites;

-- Returns only a number, so the role never sees other submissions.
create function intake.recent_submissions(ip_hash text) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.submissions
  where submitter_ip_hash = ip_hash and created_at > now() - interval '1 hour'
$$;

revoke all on all tables in schema intake from public, anon, authenticated;
revoke execute on function intake.recent_submissions(text) from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'submit_writer') then
    create role submit_writer nologin noinherit;
  end if;
end $$;
alter role submit_writer set statement_timeout = '10s';

grant usage on schema intake to submit_writer;
grant select on intake.companies, intake.company_aliases, intake.sites to submit_writer;
grant execute on function intake.recent_submissions(text) to submit_writer;

-- Insert-only on the two intake tables (no RETURNING, so no SELECT needed; ids come from the app).
grant usage on schema public to submit_writer;
grant insert on public.submissions, public.proposed_changes to submit_writer;

create policy submit_writer_insert on public.submissions
  for insert to submit_writer
  with check (status = 'pending' and reviewed_by is null and reviewed_at is null);
create policy submit_writer_insert on public.proposed_changes
  for insert to submit_writer
  with check (status = 'pending' and source = 'submission' and reviewed_by is null and reviewed_at is null);
