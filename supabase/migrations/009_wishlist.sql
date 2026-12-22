begin;

-- Only the caller's profile is serialized in full by giftloop.snapshot.
alter table giftloop.people add column saved uuid[] not null default '{}';
create function public.giftloop_wishlist(item_id uuid, saving boolean) returns void
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare actor uuid:=auth.uid();
begin
  if actor is null or item_id is null or saving is null then raise exception 'Invalid request'; end if;
  perform pg_advisory_xact_lock(71820340);
  if saving and not exists (select from items where id=item_id and status='active'
    and "ownerId"<>actor and is_demo("ownerId")=is_demo(actor)) then
    raise exception 'This listing is unavailable';
  end if;
  update people set saved=case when saving then array_prepend(item_id,array_remove(saved,item_id))
                         else array_remove(saved,item_id) end where id=actor;
  insert into public.giftloop_updates(id,revision) values(actor,gen_random_uuid())
    on conflict(id) do update set revision=excluded.revision;
end $$;
revoke all on function public.giftloop_wishlist(uuid,boolean) from public,anon;
grant execute on function public.giftloop_wishlist(uuid,boolean) to authenticated;

create function giftloop.clear_save() returns trigger language plpgsql set search_path='' as $$
begin
  update giftloop.people set saved=array_remove(saved,old.id) where old.id=any(saved);
  return null;
end $$;
revoke all on function giftloop.clear_save() from public,anon,authenticated;
create trigger clear_save after update of status or delete on giftloop.items
for each row when (old.status='active') execute function giftloop.clear_save();
commit;
