create schema lifeatlas_internal;
revoke all on schema lifeatlas_internal from public, anon, authenticated;

create table public.lifeatlas_access_config (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'single_owner' check (mode in ('single_owner', 'invited'))
);
insert into public.lifeatlas_access_config default values;

create table public.lifeatlas_members (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  admitted_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.lifeatlas_media_removals (
  owner_id uuid not null references auth.users(id) on delete cascade,
  media_id uuid not null,
  claimed_at timestamptz not null default now(),
  primary key (owner_id, media_id)
);

alter table public.lifeatlas_access_config enable row level security;
alter table public.lifeatlas_members enable row level security;
alter table public.lifeatlas_media_removals enable row level security;
revoke all on public.lifeatlas_access_config, public.lifeatlas_members, public.lifeatlas_media_removals from public, anon, authenticated;
grant select on public.lifeatlas_access_config, public.lifeatlas_members, public.lifeatlas_media_removals to service_role;

create function public.lifeatlas_has_access() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lifeatlas_members m where m.owner_id = auth.uid() and m.revoked_at is null);
$$;

create function lifeatlas_internal.require_member() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.lifeatlas_has_access() then raise exception using errcode = '42501'; end if;
  return auth.uid();
end;
$$;

create function public.lifeatlas_admit(account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  access_mode text;
begin
  select c.mode into strict access_mode from public.lifeatlas_access_config c where c.singleton for update;
  if exists (select 1 from public.lifeatlas_members m where m.owner_id = account_id and m.revoked_at is null) then return; end if;
  if access_mode = 'single_owner' and exists (select 1 from public.lifeatlas_members m where m.revoked_at is null) then
    raise exception using errcode = 'LA409';
  end if;
  insert into public.lifeatlas_members (owner_id) values (account_id)
    on conflict (owner_id) do update set revoked_at = null, admitted_at = clock_timestamp();
end;
$$;

create function public.lifeatlas_set_access_mode(access_mode text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.lifeatlas_access_config c where c.singleton for update;
  if access_mode = 'single_owner' and (select count(*) from public.lifeatlas_members where revoked_at is null) > 1 then
    raise exception using errcode = 'LA409';
  end if;
  update public.lifeatlas_access_config c set mode = access_mode where c.singleton;
end;
$$;

create function public.lifeatlas_revoke_access(account_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.lifeatlas_access_config c where c.singleton for update;
  update public.lifeatlas_members m set revoked_at = clock_timestamp() where m.owner_id = account_id and m.revoked_at is null;
end;
$$;

alter policy entries_read on public.lifeatlas_entries using (
  (select public.lifeatlas_has_access()) and owner_id = (select auth.uid()) and deleted_at is null
);
alter policy links_read on public.lifeatlas_links using ((select public.lifeatlas_has_access()) and owner_id = (select auth.uid()));
alter policy metadata_read on public.lifeatlas_seed_metadata using ((select public.lifeatlas_has_access()) and owner_id = (select auth.uid()));
alter policy shares_read on public.lifeatlas_shares using ((select public.lifeatlas_has_access()) and owner_id = (select auth.uid()));

create function lifeatlas_internal.media_ids(body jsonb) returns setof text
language sql immutable set search_path = '' as $$
  select body #>> '{cover_image,id}' where body #>> '{cover_image,id}' is not null
  union
  select item->>'id' from jsonb_array_elements(
    case when jsonb_typeof(body->'gallery') = 'array' then body->'gallery' else '[]'::jsonb end
  ) item where item->>'id' is not null;
$$;

create function lifeatlas_internal.require_media(atlas_owner uuid, body jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from lifeatlas_internal.media_ids(body) as i(id)
    where i.id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or exists (select 1 from public.lifeatlas_media_removals r where r.owner_id = atlas_owner and r.media_id::text = i.id)
      or (select count(*) from storage.objects o where o.bucket_id = 'lifeatlas-media' and
        o.name in (atlas_owner::text || '/' || i.id || '.webp', atlas_owner::text || '/' || i.id || '-thumb.webp')) <> 2
  ) then raise exception using errcode = 'LA422'; end if;
end;
$$;

create function public.lifeatlas_claim_media_removal(asset uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  atlas_owner uuid := lifeatlas_internal.require_member();
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(atlas_owner::text, 0));
  if exists (
    select 1 from public.lifeatlas_entries e cross join lateral lifeatlas_internal.media_ids(e.payload) as i(id)
    where e.owner_id = atlas_owner and e.deleted_at is null and i.id = asset::text
  ) then raise exception using errcode = 'LA409'; end if;
  insert into public.lifeatlas_media_removals (owner_id, media_id) values (atlas_owner, asset) on conflict do nothing;
end;
$$;

create function public.lifeatlas_media_write_allowed(path text, removing boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.lifeatlas_has_access()
    and split_part(path, '/', 1) = auth.uid()::text
    and split_part(path, '/', 2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(-thumb)?\.webp$'
    and path = split_part(path, '/', 1) || '/' || split_part(path, '/', 2)
    and removing = exists (
      select 1 from public.lifeatlas_media_removals r where r.owner_id = auth.uid()
        and r.media_id::text = left(split_part(path, '/', 2), 36)
    );
$$;

alter policy lifeatlas_media_select on storage.objects using (
  bucket_id = 'lifeatlas-media' and (select public.lifeatlas_has_access()) and (storage.foldername(name))[1] = (select auth.uid())::text
);
alter policy lifeatlas_media_insert on storage.objects with check (
  bucket_id = 'lifeatlas-media' and public.lifeatlas_media_write_allowed(name, false)
);
alter policy lifeatlas_media_delete on storage.objects using (
  bucket_id = 'lifeatlas-media' and public.lifeatlas_media_write_allowed(name, true)
);

-- Keep the previous CRUD implementation behind access-checked RPC entry points.
alter function public.lifeatlas_save_entry(text, public.lifeatlas_kind, jsonb, text[], timestamptz) set schema lifeatlas_internal;
alter function public.lifeatlas_delete_entry(text, timestamptz) set schema lifeatlas_internal;
alter function public.lifeatlas_publish(text, text, text) set schema lifeatlas_internal;
alter function public.lifeatlas_unpublish(text) set schema lifeatlas_internal;
revoke all on function lifeatlas_internal.lifeatlas_save_entry(text, public.lifeatlas_kind, jsonb, text[], timestamptz),
  lifeatlas_internal.lifeatlas_delete_entry(text, timestamptz), lifeatlas_internal.lifeatlas_publish(text, text, text),
  lifeatlas_internal.lifeatlas_unpublish(text), lifeatlas_internal.require_member(),
  lifeatlas_internal.media_ids(jsonb), lifeatlas_internal.require_media(uuid, jsonb) from public, anon, authenticated;

create function public.lifeatlas_save_entry(entry_id text, entry_kind public.lifeatlas_kind, body jsonb, targets text[], expected timestamptz)
returns public.lifeatlas_entries language plpgsql security definer set search_path = '' as $$
declare
  atlas_owner uuid := lifeatlas_internal.require_member();
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(atlas_owner::text, 0));
  perform lifeatlas_internal.require_media(atlas_owner, body);
  return lifeatlas_internal.lifeatlas_save_entry(entry_id, entry_kind, body, targets, expected);
end;
$$;

create function public.lifeatlas_delete_entry(entry_id text, expected timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform lifeatlas_internal.require_member();
  perform lifeatlas_internal.lifeatlas_delete_entry(entry_id, expected);
end;
$$;

create function public.lifeatlas_publish(item_id text, title text, summary text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform lifeatlas_internal.require_member();
  return lifeatlas_internal.lifeatlas_publish(item_id, title, summary);
end;
$$;

create function public.lifeatlas_unpublish(item_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform lifeatlas_internal.require_member();
  perform lifeatlas_internal.lifeatlas_unpublish(item_id);
end;
$$;

create or replace function public.lifeatlas_public_share(share_token uuid) returns table (title text, summary text)
language sql stable security definer set search_path = '' as $$
  select s.public_title, s.public_summary from public.lifeatlas_shares s
  join public.lifeatlas_members m on m.owner_id = s.owner_id and m.revoked_at is null where s.token = share_token;
$$;

revoke all on function public.lifeatlas_has_access(), public.lifeatlas_admit(uuid), public.lifeatlas_set_access_mode(text), public.lifeatlas_revoke_access(uuid),
  public.lifeatlas_claim_media_removal(uuid), public.lifeatlas_media_write_allowed(text, boolean),
  public.lifeatlas_save_entry(text, public.lifeatlas_kind, jsonb, text[], timestamptz),
  public.lifeatlas_delete_entry(text, timestamptz), public.lifeatlas_publish(text, text, text),
  public.lifeatlas_unpublish(text) from public, anon, authenticated;
grant execute on function public.lifeatlas_has_access(), public.lifeatlas_claim_media_removal(uuid),
  public.lifeatlas_media_write_allowed(text, boolean), public.lifeatlas_save_entry(text, public.lifeatlas_kind, jsonb, text[], timestamptz),
  public.lifeatlas_delete_entry(text, timestamptz), public.lifeatlas_publish(text, text, text),
  public.lifeatlas_unpublish(text) to authenticated;
grant execute on function public.lifeatlas_admit(uuid), public.lifeatlas_set_access_mode(text), public.lifeatlas_revoke_access(uuid) to service_role;
