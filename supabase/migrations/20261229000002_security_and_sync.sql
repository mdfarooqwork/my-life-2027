-- MY LIFE 2027: row level security, sync functions and grants

create function public.synced_tables() returns text[]
language sql immutable set search_path = ''
as $$ select array['profiles','weeks','goals','milestones','projects','tasks','scheduled_tasks','habits','habit_logs','mood_logs','time_entries','books','fitness_logs','expenses','savings_goals','savings_entries','learning_items','travel_items','journal_entries'] $$;

-- Sets owner, version and seq on every write. The browser cannot choose these.
create function public.stamp_row() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.id := old.id;
    new.version := old.version + 1;
  else
    new.user_id := coalesce((select auth.uid()), new.user_id);
    new.version := 1;
  end if;
  new.updated_at := now();
  insert into public.sync_state as s (user_id, seq) values (new.user_id, 1)
    on conflict (user_id) do update set seq = s.seq + 1
    returning seq into new.seq;
  return new;
end $$;
revoke all on function public.stamp_row() from public;

alter table public.sync_state enable row level security;
revoke all on public.sync_state from anon, authenticated;
grant select on public.sync_state to authenticated;
create policy "read own" on public.sync_state for select to authenticated
  using ((select auth.uid()) = user_id);

-- Same rules for every table: signed-in people only, own rows only, no hard deletes.
do $$
declare t text;
begin
  foreach t in array public.synced_tables() loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('create policy "read own" on public.%I for select to authenticated using ((select auth.uid()) = user_id)', t);
    execute format('create policy "add own" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id)', t);
    execute format('create policy "change own" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('create trigger stamp before insert or update on public.%I for each row execute function public.stamp_row()', t);
    execute format('create index on public.%I (user_id, seq)', t);
  end loop;
end $$;

-- Everything that changed since p_since, across all tables, in one request.
create function public.pull_changes(p_since bigint, p_limit integer default 500) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare q text; result jsonb;
begin
  if (select auth.uid()) is null then raise exception 'not signed in' using errcode = '42501'; end if;
  p_limit := least(greatest(p_limit, 1), 1000);
  select string_agg(format(
    '(select %L::text as t, x.seq as s, to_jsonb(x) - ''user_id'' as r from public.%I x where x.user_id = $3 and x.seq > $1 order by x.seq limit $2)', n, n), ' union all ')
    into q from unnest(public.synced_tables()) n;
  execute 'select coalesce(jsonb_agg(jsonb_build_object(''table'', t, ''row'', r) order by s), ''[]'') from (select * from ('
    || q || ') a order by s limit $2) b'
    into result using p_since, p_limit, (select auth.uid());
  return result;
end $$;

-- Applies a batch of edits. An edit made against an old version is not applied:
-- the current row is returned so the app can merge or ask.
create function public.push_changes(p_changes jsonb) returns jsonb
language plpgsql volatile security invoker set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c jsonb; t text; rid uuid; base integer; cur jsonb; res jsonb; cols text; results jsonb := '[]';
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if jsonb_array_length(p_changes) > 200 then raise exception 'too many changes in one request'; end if;
  for c in select * from jsonb_array_elements(p_changes) loop
    begin
      t := c->>'table'; rid := (c->>'id')::uuid; base := (c->>'base')::integer;
      if not (t = any (public.synced_tables())) then raise exception 'unknown table'; end if;
      select string_agg(quote_ident(a.attname), ', ') into cols
        from pg_catalog.pg_attribute a
        where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped
          and c->'patch' ? a.attname::text
          and a.attname not in ('id','user_id','version','seq','updated_at');
      if cols is null then raise exception 'nothing to change'; end if;
      execute format('select to_jsonb(x) - ''user_id'' from public.%I x where user_id = $1 and id = $2 for update', t)
        into cur using me, rid;
      if cur is null and base > 0 then
        res := jsonb_build_object('status', 'missing');
      elsif cur is null then
        execute format('insert into public.%1$I as x (user_id, id, %2$s) select $1, $2, %2$s from jsonb_populate_record(null::public.%1$I, $3) returning to_jsonb(x) - ''user_id''', t, cols)
          into cur using me, rid, c->'patch';
        res := jsonb_build_object('status', 'ok', 'row', cur);
      elsif (cur->>'version')::integer <> base then
        res := jsonb_build_object('status', 'conflict', 'row', cur);
      else
        execute format('update public.%1$I as x set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $3)) where user_id = $1 and id = $2 returning to_jsonb(x) - ''user_id''', t, cols)
          into cur using me, rid, c->'patch';
        res := jsonb_build_object('status', 'ok', 'row', cur);
      end if;
    exception when others then
      res := jsonb_build_object('status', 'error', 'code', sqlstate, 'message', sqlerrm);
    end;
    results := results || jsonb_build_array(res);
  end loop;
  return results;
end $$;

-- Database size, so the app can warn before the free limit.
create function public.storage_used() returns bigint
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.pg_database_size(pg_catalog.current_database()) $$;

revoke all on function public.synced_tables(), public.pull_changes(bigint, integer), public.push_changes(jsonb), public.storage_used() from public, anon;
grant execute on function public.synced_tables(), public.pull_changes(bigint, integer), public.push_changes(jsonb), public.storage_used() to authenticated;

-- Live "something changed" signal between devices.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.sync_state;
  end if;
end $$;
