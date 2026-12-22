begin;
alter table giftloop.box_contents add column opened_by uuid;
create or replace function giftloop.can_see_box(listing_id uuid) returns boolean
language sql stable security definer set search_path=giftloop,pg_temp as $$
 select exists(select from items i where i.id=listing_id and (i."ownerId"=auth.uid() or exists (
   select from pairs p join box_contents b on b.listing=i.id
   where p.id=i."swapId" and p.status='completed' and b.opened_by=auth.uid()
   and auth.uid()=any(p."userIds") and same_catalog(p."userIds",auth.uid())
   and i.id=any(p."itemIds"))))
$$;

create function public.giftloop_unwrap(match_id uuid) returns void
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare actor uuid:=auth.uid();
begin
  perform pg_advisory_xact_lock(71820340);
  update box_contents b set opened_by=actor
  from items i join pairs p on p.id=i."swapId"
  where p.id=match_id and p.status='completed' and i.status='swapped'
    and i.id=b.listing and i.id=any(p."itemIds") and i."ownerId"<>actor
    and actor=any(p."userIds") and same_catalog(p."userIds",actor);
  if not found then raise exception 'Complete a mystery swap before opening your gift'; end if;
  insert into public.giftloop_updates(id,revision) values(actor,gen_random_uuid())
    on conflict(id) do update set revision=excluded.revision;
end $$;
revoke all on function public.giftloop_unwrap(uuid) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_unwrap(uuid) to authenticated;
commit;
