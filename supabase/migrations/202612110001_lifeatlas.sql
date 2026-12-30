create type public.lifeatlas_kind as enum (
  'international', 'indonesia', 'goals', 'wishlist', 'experiences', 'skills',
  'timeline', 'achievements', 'wishes', 'careers', 'quotes', 'vision',
  'journal', 'letters', 'chapter', 'profile', 'settings'
);

create table public.lifeatlas_entries (
  owner_id uuid not null references auth.users(id) on delete cascade,
  id text not null check (id ~ '^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$'),
  kind public.lifeatlas_kind not null,
  payload jsonb not null,
  chapter_id text generated always as (case when kind = 'timeline' then payload->>'chapter_id' end) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  primary key (owner_id, id),
  foreign key (owner_id, chapter_id) references public.lifeatlas_entries (owner_id, id),
  check (jsonb_typeof(payload) = 'object' and payload ? 'title' and payload ? 'status'),
  check (length(btrim(payload->>'title')) between 1 and 500),
  check (payload->>'status' in ('unconfirmed','planned','in_progress','completed','reported','paused')),
  check (payload->>'status' <> 'reported' or kind = 'achievements'),
  check (kind not in ('profile','settings') or id = kind::text),
  check (kind <> 'timeline' or chapter_id is not null),
  check (kind <> 'chapter' or (
    payload->>'age' is not null and payload->>'start_date' is not null and
    payload->>'end_date_exclusive' is not null and
    (payload->>'start_date')::date < (payload->>'end_date_exclusive')::date
  )),
  check (not jsonb_path_exists(payload, '$.keyvalue() ? (@.key == "price_idr" || @.key == "saved_idr" || @.key == "budget_idr") ? (@.value != null && (@.value.type() != "number" || @.value < 0 || @.value > 9007199254740991 || @.value.floor() != @.value))'))
);
create index lifeatlas_entries_active on public.lifeatlas_entries(owner_id, kind, created_at, id) where deleted_at is null;
create index lifeatlas_chapter_items on public.lifeatlas_entries(owner_id, chapter_id) where deleted_at is null;

create table public.lifeatlas_links (
  owner_id uuid not null,
  source_id text not null,
  target_id text not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, source_id, target_id),
  constraint lifeatlas_links_source foreign key (owner_id, source_id) references public.lifeatlas_entries on delete cascade,
  constraint lifeatlas_links_target foreign key (owner_id, target_id) references public.lifeatlas_entries on delete cascade,
  check (source_id <> target_id)
);
create index lifeatlas_links_incoming on public.lifeatlas_links(owner_id, target_id);

create table public.lifeatlas_seed_metadata (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table public.lifeatlas_shares (
  token uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  entry_id text not null,
  public_title text not null check (length(btrim(public_title)) between 1 and 180),
  public_summary text check (length(public_summary) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (owner_id, entry_id) references public.lifeatlas_entries on delete cascade,
  unique (owner_id, entry_id)
);

alter table public.lifeatlas_entries enable row level security;
alter table public.lifeatlas_links enable row level security;
alter table public.lifeatlas_seed_metadata enable row level security;
alter table public.lifeatlas_shares enable row level security;

revoke all on public.lifeatlas_entries, public.lifeatlas_links, public.lifeatlas_seed_metadata, public.lifeatlas_shares from public, anon, authenticated;
grant select on public.lifeatlas_entries, public.lifeatlas_links, public.lifeatlas_seed_metadata, public.lifeatlas_shares to authenticated;
grant all on public.lifeatlas_entries, public.lifeatlas_links, public.lifeatlas_seed_metadata, public.lifeatlas_shares to service_role;

create policy entries_read on public.lifeatlas_entries for select to authenticated using (owner_id = (select auth.uid()) and deleted_at is null);
create policy links_read on public.lifeatlas_links for select to authenticated using (owner_id = (select auth.uid()));
create policy metadata_read on public.lifeatlas_seed_metadata for select to authenticated using (owner_id = (select auth.uid()));
create policy shares_read on public.lifeatlas_shares for select to authenticated using (owner_id = (select auth.uid()));

create function public.lifeatlas_save_entry(entry_id text, entry_kind public.lifeatlas_kind, body jsonb, targets text[], expected timestamptz)
returns public.lifeatlas_entries language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  existing public.lifeatlas_entries;
begin
  if owner is null then raise exception using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text, 0));
  select * into existing from public.lifeatlas_entries e where e.owner_id = owner and e.id = entry_id;
  if (found and (existing.deleted_at is not null or existing.kind <> entry_kind)) or existing.updated_at is distinct from expected then
    raise exception using errcode = 'LA409';
  end if;
  if (entry_kind = 'timeline' and not exists (
      select 1 from public.lifeatlas_entries e where e.owner_id = owner and e.id = body->>'chapter_id' and e.kind = 'chapter' and e.deleted_at is null
    )) or (entry_kind = 'chapter' and exists (
      select 1 from public.lifeatlas_entries e where e.owner_id = owner and e.id <> entry_id and e.kind = 'chapter' and e.deleted_at is null
      and e.payload->>'start_date' < body->>'end_date_exclusive' and body->>'start_date' < e.payload->>'end_date_exclusive'
    )) or coalesce(cardinality(targets), 0) > 100 or exists (
      select 1 from unnest(targets) t(id) where t.id = entry_id or not exists (
        select 1 from public.lifeatlas_entries e where e.owner_id = owner and e.id = t.id and e.deleted_at is null
      )
    ) then raise exception using errcode = 'LA400'; end if;
  insert into public.lifeatlas_entries as e (owner_id, id, kind, payload)
    values (owner, entry_id, entry_kind, body)
    on conflict (owner_id, id) do update set payload = excluded.payload, updated_at = clock_timestamp()
    returning * into existing;
  delete from public.lifeatlas_links l where l.owner_id = owner and l.source_id = entry_id;
  insert into public.lifeatlas_links (owner_id, source_id, target_id)
    select distinct owner, entry_id, t.id from unnest(targets) t(id);
  return existing;
end;
$$;

create function public.lifeatlas_delete_entry(entry_id text, expected timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  existing public.lifeatlas_entries;
begin
  if owner is null then raise exception using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text, 0));
  select * into existing from public.lifeatlas_entries e where e.owner_id = owner and e.id = entry_id and e.deleted_at is null;
  if not found then raise exception using errcode = 'LA404'; end if;
  if existing.updated_at is distinct from expected then raise exception using errcode = 'LA409'; end if;
  if exists (select 1 from public.lifeatlas_entries e where e.owner_id = owner and e.chapter_id = entry_id and e.deleted_at is null) then
    raise exception using errcode = 'LA400';
  end if;
  update public.lifeatlas_entries e set deleted_at = clock_timestamp(), updated_at = clock_timestamp()
    where e.owner_id = owner and e.id = entry_id;
  update public.lifeatlas_entries e set updated_at = clock_timestamp() where e.owner_id = owner and exists (
    select 1 from public.lifeatlas_links l where l.owner_id = owner and l.target_id = entry_id and l.source_id = e.id
  );
  delete from public.lifeatlas_links l where l.owner_id = owner and (l.source_id = entry_id or l.target_id = entry_id);
  delete from public.lifeatlas_shares s where s.owner_id = owner and s.entry_id = lifeatlas_delete_entry.entry_id;
end;
$$;

create function public.lifeatlas_publish(item_id text, title text, summary text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  share_token uuid;
begin
  if owner is null then raise exception using errcode = '42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner::text, 0));
  if not exists (
    select 1 from public.lifeatlas_entries e where e.owner_id = owner and e.id = item_id and e.deleted_at is null
      and e.kind in ('international','indonesia','goals','experiences','skills','achievements','vision')
  ) then raise exception using errcode = 'LA404'; end if;
  insert into public.lifeatlas_shares(owner_id, entry_id, public_title, public_summary)
    values (owner, item_id, title, summary)
    on conflict (owner_id, entry_id) do update set public_title = excluded.public_title,
      public_summary = excluded.public_summary, updated_at = clock_timestamp()
    returning token into share_token;
  return share_token;
end;
$$;

create function public.lifeatlas_unpublish(item_id text) returns void
language sql security definer set search_path = '' as $$
  delete from public.lifeatlas_shares s where s.owner_id = auth.uid() and s.entry_id = item_id;
$$;

create function public.lifeatlas_public_share(share_token uuid)
returns table (title text, summary text)
language sql stable security definer set search_path = '' as $$
  select s.public_title, s.public_summary from public.lifeatlas_shares s where s.token = share_token;
$$;

revoke all on function public.lifeatlas_save_entry(text, public.lifeatlas_kind, jsonb, text[], timestamptz),
  public.lifeatlas_delete_entry(text, timestamptz), public.lifeatlas_publish(text, text, text),
  public.lifeatlas_unpublish(text), public.lifeatlas_public_share(uuid) from public, anon, authenticated;
grant execute on function public.lifeatlas_save_entry(text, public.lifeatlas_kind, jsonb, text[], timestamptz),
  public.lifeatlas_delete_entry(text, timestamptz), public.lifeatlas_publish(text, text, text),
  public.lifeatlas_unpublish(text) to authenticated;
grant execute on function public.lifeatlas_public_share(uuid) to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lifeatlas-media', 'lifeatlas-media', false, 8388608, array['image/webp']);

create policy lifeatlas_media_select on storage.objects for select to authenticated
  using (bucket_id = 'lifeatlas-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy lifeatlas_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'lifeatlas-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy lifeatlas_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'lifeatlas-media' and (storage.foldername(name))[1] = (select auth.uid())::text);
