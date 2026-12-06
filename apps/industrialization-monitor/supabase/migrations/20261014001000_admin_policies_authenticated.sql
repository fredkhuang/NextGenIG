-- Admin policies only concern signed-in users. Scoping them to `authenticated` keeps other roles
-- (e.g. submit_writer, which can't execute is_admin()) from evaluating them.
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public' and policyname like 'admin\_%'
  loop
    execute format('alter policy %I on %I.%I to authenticated', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;
