begin;
alter table giftloop.items add column angles text[] not null default '{}';

-- Publish the cover, ordered photos and any resulting matches in one transaction.
create function public.giftloop_publish(args jsonb) returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare actor uuid:=auth.uid(); result uuid; photos text[];
begin
  photos:=array(select jsonb_array_elements_text(args->'angles'));
  if actor is null or cardinality(photos)>11 or exists(
    select from unnest(photos) path where path is null or split_part(path,'/',1)<>actor::text
    or path !~ '^[0-9a-f-]+/items/[0-9a-f-]+[.]jpg$'
  ) then raise exception 'Invalid item photos'; end if;
  result:=public.giftloop_act('save',args);
  update items set angles=photos where id=result and "ownerId"=actor;
  return result;
end $$;
revoke all on function public.giftloop_publish(jsonb) from public,anon;
grant execute on function public.giftloop_publish(jsonb) to authenticated;
commit;
