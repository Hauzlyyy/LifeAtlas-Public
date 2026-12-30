-- Run read-only in the confirmed production project's SQL Editor after the four migrations.
-- Fresh state should have no admissions, atlas entries, import receipts or media objects.
with expected_tables(name, authenticated_read) as (
  values ('lifeatlas_entries', true), ('lifeatlas_links', true), ('lifeatlas_seed_metadata', true),
    ('lifeatlas_shares', true), ('lifeatlas_access_config', false), ('lifeatlas_members', false),
    ('lifeatlas_media_removals', false), ('lifeatlas_import_receipts', true)
), app_tables as (
  select c.oid, c.relrowsecurity, t.authenticated_read
  from expected_tables t
  join pg_class c on c.oid = to_regclass('public.' || t.name) and c.relkind = 'r'
), expected_functions(signature, authenticated_execute, anon_execute, admin_execute) as (
  values ('public.lifeatlas_has_access()', true, false, false),
    ('public.lifeatlas_save_entry(text,public.lifeatlas_kind,jsonb,text[],timestamptz)', true, false, false),
    ('public.lifeatlas_delete_entry(text,timestamptz)', true, false, false),
    ('public.lifeatlas_publish(text,text,text)', true, false, false),
    ('public.lifeatlas_unpublish(text)', true, false, false),
    ('public.lifeatlas_public_share(uuid)', true, true, false),
    ('public.lifeatlas_claim_media_removal(uuid)', true, false, false),
    ('public.lifeatlas_media_write_allowed(text,boolean)', true, false, false),
    ('public.lifeatlas_admit(uuid)', false, false, true),
    ('public.lifeatlas_revoke_access(uuid)', false, false, true),
    ('public.lifeatlas_set_access_mode(text)', false, false, true),
    ('public.lifeatlas_import_snapshot(uuid,text,jsonb,boolean)', false, false, true),
    ('public.lifeatlas_catalog_import_ready()', false, false, true)
), app_functions as (
  select f.*, to_regprocedure(signature)::oid as oid from expected_functions f
), indexes(name) as (
  values ('lifeatlas_entries_active'), ('lifeatlas_chapter_items'),
    ('lifeatlas_links_incoming'), ('lifeatlas_import_receipts_recent')
)
select
  (select count(*)::int from app_tables) as tables_present,
  (select count(*)::int from app_tables where relrowsecurity) as tables_with_rls,
  (select count(*)::int from pg_constraint where contype = 'f' and convalidated and conrelid in (select oid from app_tables)) as foreign_keys,
  (select count(*)::int from pg_constraint where contype = 'c' and convalidated and conrelid in (select oid from app_tables)) as validated_checks,
  (select count(*)::int from indexes i join pg_index p on p.indexrelid = to_regclass('public.' || i.name) and p.indisvalid) as explicit_indexes,
  (select count(*)::int from app_functions where oid is not null) as public_functions_present,
  (select count(*) = 8 from app_tables where
    has_table_privilege('authenticated', oid, 'SELECT') = authenticated_read
    and not has_table_privilege('authenticated', oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_table_privilege('anon', oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    and has_table_privilege('service_role', oid, 'SELECT')) as table_grants_ok,
  (select count(*) = 13 from app_functions where oid is not null
    and has_function_privilege('authenticated', oid, 'EXECUTE') = authenticated_execute
    and has_function_privilege('anon', oid, 'EXECUTE') = anon_execute
    and (not admin_execute or has_function_privilege('service_role', oid, 'EXECUTE'))) as function_grants_ok,
  (select count(*)::int from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname in ('lifeatlas_media_select', 'lifeatlas_media_insert', 'lifeatlas_media_delete')) as storage_policies_present,
  exists (select 1 from storage.buckets where id = 'lifeatlas-media'
    and not public and file_size_limit = 8388608 and allowed_mime_types = array['image/webp']) as private_bucket_ok,
  (select mode from public.lifeatlas_access_config where singleton) as access_mode,
  (select count(*)::int from public.lifeatlas_members) as admitted_rows,
  (select count(*)::int from public.lifeatlas_entries) as entry_rows,
  (select count(*)::int from public.lifeatlas_import_receipts) as import_rows,
  (select count(*)::int from storage.objects where bucket_id = 'lifeatlas-media') as media_rows;
