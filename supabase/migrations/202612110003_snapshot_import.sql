create table public.lifeatlas_import_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  imported_at timestamptz not null default now(),
  entry_count integer not null check (entry_count >= 0),
  image_count integer not null check (image_count >= 0),
  synthetic boolean not null,
  primary key (owner_id, digest)
);
create index lifeatlas_import_receipts_recent on public.lifeatlas_import_receipts(owner_id, imported_at desc);
alter table public.lifeatlas_import_receipts enable row level security;
revoke all on public.lifeatlas_import_receipts from public, anon, authenticated;
grant select on public.lifeatlas_import_receipts to authenticated, service_role;
create policy import_receipts_read on public.lifeatlas_import_receipts for select to authenticated using (
  owner_id = (select auth.uid()) and (select public.lifeatlas_has_access())
);

create function public.lifeatlas_import_snapshot(account_id uuid, snapshot_digest text, snapshot jsonb, synthetic_data boolean)
returns public.lifeatlas_import_receipts language plpgsql security definer set search_path = '' as $$
declare
  receipt public.lifeatlas_import_receipts;
  entry jsonb;
  ordered_at timestamptz := clock_timestamp();
  total_images integer;
begin
  if not exists (select 1 from public.lifeatlas_members m where m.owner_id = account_id and m.revoked_at is null) then
    raise exception using errcode = '42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(account_id::text, 0));
  select * into receipt from public.lifeatlas_import_receipts r where r.owner_id = account_id and r.digest = snapshot_digest;
  if found then return receipt; end if;
  if snapshot->>'schema_version' is distinct from '1' or jsonb_typeof(snapshot->'entries') is distinct from 'array'
    or jsonb_array_length(snapshot->'entries') > 10000 then raise exception using errcode = 'LA400'; end if;

  if exists (
    select 1 from jsonb_array_elements(snapshot->'entries') e
    join public.lifeatlas_entries stored on stored.owner_id = account_id and stored.id = e->>'id'
    where stored.deleted_at is not null or stored.kind::text is distinct from e->>'kind' or stored.payload is distinct from e->'data'
      or array(select l.target_id from public.lifeatlas_links l where l.owner_id = account_id and l.source_id = stored.id order by l.target_id)
        <> array(select t.id from jsonb_array_elements_text(e->'related') t(id) order by t.id)
  ) or exists (
    select 1 from public.lifeatlas_seed_metadata m where m.owner_id = account_id
    and jsonb_typeof(snapshot->'seed_metadata') = 'object' and m.payload is distinct from snapshot->'seed_metadata'
  ) then raise exception using errcode = 'LA409'; end if;

  for entry in select value from jsonb_array_elements(snapshot->'entries') loop
    if jsonb_typeof(entry->'related') is distinct from 'array' or jsonb_array_length(entry->'related') > 100 then
      raise exception using errcode = 'LA400';
    end if;
    perform lifeatlas_internal.require_media(account_id, entry->'data');
  end loop;

  insert into public.lifeatlas_entries (owner_id, id, kind, payload, created_at, updated_at)
  select account_id, e.value->>'id', (e.value->>'kind')::public.lifeatlas_kind, e.value->'data',
    ordered_at + e.ordinality * interval '1 microsecond', coalesce((e.value->>'updatedAt')::timestamptz, ordered_at)
  from jsonb_array_elements(snapshot->'entries') with ordinality as e(value, ordinality)
  on conflict (owner_id, id) do nothing;

  if exists (
    select 1 from jsonb_array_elements(snapshot->'entries') e
    join public.lifeatlas_entries item on item.owner_id = account_id and item.id = e->>'id'
    where (item.kind = 'timeline' and not exists (
      select 1 from public.lifeatlas_entries c where c.owner_id = account_id and c.id = item.chapter_id
        and c.kind = 'chapter' and c.deleted_at is null
    )) or (item.kind = 'chapter' and exists (
      select 1 from public.lifeatlas_entries c where c.owner_id = account_id and c.kind = 'chapter' and c.deleted_at is null
        and c.id <> item.id and c.payload->>'start_date' < item.payload->>'end_date_exclusive'
        and item.payload->>'start_date' < c.payload->>'end_date_exclusive'
    ))
  ) or exists (
    select 1 from jsonb_array_elements(snapshot->'entries') e
    cross join lateral jsonb_array_elements_text(e->'related') t(id)
    where t.id = e->>'id' or not exists (
      select 1 from public.lifeatlas_entries stored where stored.owner_id = account_id and stored.id = t.id and stored.deleted_at is null
    )
  ) then raise exception using errcode = 'LA400'; end if;

  insert into public.lifeatlas_links (owner_id, source_id, target_id)
  select account_id, e->>'id', t.id from jsonb_array_elements(snapshot->'entries') e
    cross join lateral jsonb_array_elements_text(e->'related') t(id)
  on conflict do nothing;

  if jsonb_typeof(snapshot->'seed_metadata') = 'object' then
    insert into public.lifeatlas_seed_metadata (owner_id, payload) values (account_id, snapshot->'seed_metadata') on conflict do nothing;
  end if;

  select count(distinct i.id) into total_images from jsonb_array_elements(snapshot->'entries') e
    cross join lateral lifeatlas_internal.media_ids(e->'data') i(id);
  insert into public.lifeatlas_import_receipts(owner_id, digest, entry_count, image_count, synthetic)
    values (account_id, snapshot_digest, jsonb_array_length(snapshot->'entries'), total_images, synthetic_data)
    returning * into receipt;
  return receipt;
end;
$$;

revoke all on function public.lifeatlas_import_snapshot(uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.lifeatlas_import_snapshot(uuid, text, jsonb, boolean) to service_role;
