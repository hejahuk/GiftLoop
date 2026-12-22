begin;
-- All writes already take the catalog lock. Catch simultaneous posts and
-- older clients too, without rewriting a single existing trade or message.
create function giftloop.check_demo_listing() returns trigger
language plpgsql set search_path=giftloop,pg_temp as $$
begin
  if new.status='active' and new.mystery is null and is_demo(new."ownerId") then
    perform pg_advisory_xact_lock(71820340);
    if exists (
      select from items i where i."ownerId"=new."ownerId" and i.id<>new.id
        and i.status in ('active','reserved') and i.mystery is null and i.category=new.category
        and (i.photo=new.photo or
          lower(regexp_replace(trim(i.name),'[[:space:]]+',' ','g')) =
          lower(regexp_replace(trim(new.name),'[[:space:]]+',' ','g')))
    ) then raise exception 'This demo item is already active or arranged. Choose a different item.'; end if;
  end if;
  return new;
end $$;
revoke all on function giftloop.check_demo_listing() from public,anon,authenticated,service_role;
create trigger check_demo_listing before insert or update of name, category, photo on giftloop.items
  for each row execute function giftloop.check_demo_listing();
commit;
