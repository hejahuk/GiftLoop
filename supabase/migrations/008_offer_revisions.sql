begin;

-- A conversation can reopen under the same ID. Bind consent to its current
-- terms, independently of clock precision, chat activity and other votes.
alter table giftloop.items add column revision integer not null default 1;
alter table giftloop.pairs add column revision integer not null default 1;

create function giftloop.increment_revision() returns trigger
language plpgsql set search_path='' as $$
begin
  new.revision:=old.revision+1;
  return new;
end $$;
revoke all on function giftloop.increment_revision() from public, anon, authenticated, service_role;

-- The save operation writes these fields. An unrelated exact-item request
-- changes only wantedItemIds and updatedAt and leaves existing offers intact.
create trigger giftloop_listing_revision
before update of name, description, category, condition, photo, wants on giftloop.items
for each row execute function giftloop.increment_revision();
create trigger giftloop_offer_revision
before update of status on giftloop.pairs
for each row when (old.status<>'pending' and new.status='pending')
execute function giftloop.increment_revision();

-- Take the same lock as saves, requests and reservations before comparing
-- versions. Older clients can still act on untouched, first-version offers.
create or replace function public.giftloop_act(op text,args jsonb default '{}') returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
  actor uuid:=auth.uid(); current_pair pairs; replacement uuid; target uuid;
  versions jsonb; offer_revision integer;
begin
  if op not in ('loop','accept','counter') then return giftloop.exchange_action(actor,op,args); end if;
  if actor is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(71820340);
  if op='loop' then
    if jsonb_typeof(args->'itemIds') is distinct from 'array'
       or jsonb_array_length(args->'itemIds')<>3 then raise exception 'Choose three listings'; end if;
    select jsonb_agg(i.revision order by n) into versions
      from jsonb_array_elements_text(args->'itemIds') with ordinality q(item_id,n)
      join items i on i.id=q.item_id::uuid and i.status='active'
        and is_demo(i."ownerId")=is_demo(actor);
    if versions is distinct from coalesce(args->'itemRevisions','[1,1,1]'::jsonb) then
      raise exception 'A listing changed. Review the loop again.' using errcode='GL409';
    end if;
    return giftloop.exchange_action(actor,op,args);
  end if;

  select * into current_pair from pairs p
    where p.id=(args->>'id')::uuid and p.status='pending'
      and actor=any(p."userIds") and same_catalog(p."userIds",actor);
  if not found then raise exception 'Match unavailable'; end if;
  if current_pair.revision<>coalesce((args->>'revision')::integer,1) then
    raise exception 'The offer changed. Reopen it to review the updated items.' using errcode='GL409';
  end if;
  if op='accept' then return giftloop.exchange_action(actor,op,args); end if;

  if op is distinct from 'counter' or cardinality(current_pair."itemIds")<>2 then
    raise exception 'Match unavailable';
  end if;
  replacement:=(args->>'offerId')::uuid;
  target:=current_pair."itemIds"[3-array_position(current_pair."userIds",actor)];
  select revision into offer_revision from items
    where id=replacement and "ownerId"=actor and status='active';
  if not found or replacement=any(current_pair."itemIds")
    then raise exception 'Choose a different active item you own'; end if;
  if offer_revision<>coalesce((args->>'offerRevision')::integer,1) then
    raise exception 'The replacement item changed. Choose it again.' using errcode='GL409';
  end if;
  if exists(select from pairs where status in ('pending','confirmed')
    and "itemIds"=array[least(replacement,target),greatest(replacement,target)])
    then raise exception 'Those items already have a match'; end if;
  perform giftloop.act_as(actor,'decline',jsonb_build_object('id',current_pair.id));
  return giftloop.act_as(actor,'request',jsonb_build_object('id',replacement,'targetId',target));
end $$;

revoke all on function public.giftloop_act(text,jsonb) from public,anon;
grant execute on function public.giftloop_act(text,jsonb) to authenticated;
commit;
