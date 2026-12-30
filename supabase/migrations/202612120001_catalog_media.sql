begin;

create or replace function lifeatlas_internal.media_ids(body jsonb) returns setof text
language sql immutable set search_path = '' as $$
  select body #>> '{cover_image,id}' where body #>> '{cover_image,id}' is not null
  union
  select item->>'id' from jsonb_array_elements(
    case when jsonb_typeof(body->'gallery') = 'array' then body->'gallery' else '[]'::jsonb end
  ) item where item->>'id' is not null
  union
  select item->>'id' from jsonb_array_elements(
    case when jsonb_typeof(body #> '{catalog,images}') = 'array' then body #> '{catalog,images}' else '[]'::jsonb end
  ) item where item->>'id' is not null;
$$;

create function public.lifeatlas_catalog_import_ready() returns boolean
language sql immutable security definer set search_path = '' as $$
  select exists (
    select 1 from lifeatlas_internal.media_ids('{"catalog":{"images":[{"id":"probe"}]}}'::jsonb) as id
    where id = 'probe'
  );
$$;

revoke all on function public.lifeatlas_catalog_import_ready() from public, anon, authenticated;
grant execute on function public.lifeatlas_catalog_import_ready() to service_role;

commit;
