begin;

-- Switching an offer closes its original thread and opens a distinct
-- item pair through the usual exact request flow. A failed replacement
-- rolls back the decline, protecting the original match and approvals.
create or replace function public.giftloop_act(op text,args jsonb default '{}') returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
  actor uuid:=auth.uid(); current_pair pairs; replacement uuid; target uuid;
begin
  if op is distinct from 'counter' then return giftloop.exchange_action(actor,op,args); end if;
  if actor is null then raise exception 'Sign in first'; end if;
  perform pg_advisory_xact_lock(71820340);
  select * into current_pair from pairs p
    where p.id=(args->>'id')::uuid and p.status='pending'
      and cardinality(p."itemIds")=2 and actor=any(p."userIds")
      and same_catalog(p."userIds",actor);
  if not found then raise exception 'Match unavailable'; end if;
  replacement:=(args->>'offerId')::uuid;
  target:=current_pair."itemIds"[3-array_position(current_pair."userIds",actor)];
  if replacement is null or replacement=any(current_pair."itemIds")
    or not exists(select from items where id=replacement and "ownerId"=actor and status='active')
    then raise exception 'Choose a different active item you own'; end if;
  if exists(select from pairs where status in ('pending','confirmed')
    and "itemIds"=array[least(replacement,target),greatest(replacement,target)])
    then raise exception 'Those items already have a match'; end if;
  perform giftloop.act_as(actor,'decline',jsonb_build_object('id',current_pair.id));
  return giftloop.act_as(actor,'request',jsonb_build_object('id',replacement,'targetId',target));
end $$;

revoke all on function public.giftloop_act(text,jsonb) from public,anon;
grant execute on function public.giftloop_act(text,jsonb) to authenticated;
commit;
