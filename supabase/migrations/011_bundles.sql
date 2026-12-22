begin;
-- Store every listing on one trade so edits, deletes, reservation conflicts,
-- completion, chat membership and presenter reset apply to the entire set.
alter function public.giftloop_act(text,jsonb) set schema giftloop;
alter function giftloop.giftloop_act(text,jsonb) rename to act_v8;
revoke all on function giftloop.act_v8(text,jsonb) from public,anon,authenticated,service_role;

create function giftloop.bundle_action(actor uuid,op text,args jsonb) returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
  t bigint; trade pairs; previous pairs; ids uuid[]; owners uuid[]; versions jsonb;
  n_given int; total int; affected int; result uuid; broadcast boolean:=false;
begin
  if actor is null then raise exception 'Sign in first'; end if;
  if op not in ('bundle','accept','rate') then return giftloop.act_v8(op,args); end if;
  perform pg_advisory_xact_lock(71820340);
  t:=floor(extract(epoch from clock_timestamp())*1000);
  if op='bundle' then
    total:=jsonb_array_length(args->'itemIds');
    if total is null or total not between 2 and 8 then raise exception 'Choose 2 to 8 items'; end if;
    select array_agg(distinct i.id order by i.id),array_agg(distinct i."ownerId" order by i."ownerId"),
      jsonb_agg(i.revision order by q.n),count(*) filter(where i."ownerId"=actor)
      into ids,owners,versions,n_given
      from jsonb_array_elements_text(args->'itemIds') with ordinality q(key,n)
      join items i on i.id=q.key::uuid and i.status='active';
    if cardinality(ids) is distinct from total or cardinality(owners)<>2
       or not same_catalog(owners,actor) or n_given not between 1 and 4
       or total-n_given not between 1 and 4 then
      raise exception 'Choose 1 to 4 active items each from two people'; end if;
    if versions is distinct from args->'itemRevisions' then
      raise exception 'A listing changed. Review the bundle again.' using errcode='GL409'; end if;
    select * into trade from pairs where "itemIds"=ids;
    if trade.status in ('pending','confirmed','completed') then
      raise exception 'These items already have a trade together'; end if;
    if args->>'id' is not null then
      select * into previous from pairs where id=(args->>'id')::uuid
        and status='pending' and cardinality("userIds")=2 and "userIds" @> owners;
      if not found or previous.revision is distinct from (args->>'revision')::int then
        raise exception 'The offer changed. Review it again.' using errcode='GL409'; end if;
      perform act_as(actor,'decline',jsonb_build_object('id',previous.id));
    end if;
    -- A table reduced to one item each is an ordinary exact request.
    if total=2 then
      return act_as(actor,'request',jsonb_build_object(
        'id',(select id from items where id=any(ids) and "ownerId"=actor),
        'targetId',(select id from items where id=any(ids) and "ownerId"<>actor)));
    end if;
    insert into pairs("itemIds","userIds","requestedBy","createdAt","updatedAt")
      values(ids,owners,actor,t,t)
      on conflict("itemIds") do update set status='pending',accepted='{}',
        "requestedBy"=actor,"createdAt"=t,"updatedAt"=t returning id into result;
  else
    select * into trade from pairs where id=(args->>'id')::uuid
      and actor=any("userIds") and same_catalog("userIds",actor)
      and cardinality("userIds")=2 and cardinality("itemIds")>2;
    if not found then return giftloop.act_v8(op,args); end if;
    if op='rate' then return act_as(actor,op,args); end if;
    if trade.status<>'pending' or actor=any(trade.accepted) then raise exception 'Action unavailable'; end if;
    if trade.revision is distinct from (args->>'revision')::integer then
      raise exception 'The bundle changed. Review it again.' using errcode='GL409'; end if;
    result:=trade.id;
    owners:=trade."userIds";
    trade.accepted:=array_append(trade.accepted,actor);
    if trade.accepted @> owners then
      update items set status='reserved',"swapId"=result,"updatedAt"=t
        where id=any(trade."itemIds") and status='active' and "ownerId"=any(owners);
      get diagnostics affected=row_count;
      if affected<>cardinality(trade."itemIds") then raise exception 'Items no longer available'; end if;
      trade.status:='confirmed';
      update pairs set status='cancelled',accepted='{}',"updatedAt"=t
        where id<>result and status='pending' and "itemIds" && trade."itemIds";
      broadcast:=true;
    end if;
    update pairs set accepted=trade.accepted,status=trade.status,"updatedAt"=t where id=result;
  end if;
  if broadcast and not is_demo(actor) then
    update public.giftloop_catalog set revision=gen_random_uuid() where id=1;
  end if;
  insert into public.giftloop_updates(id,revision)
    select p.id,gen_random_uuid() from people p where p.id=any(owners)
       or (broadcast and is_demo(actor) and is_demo(p.id))
    on conflict(id) do update set revision=excluded.revision;
  return result;
end $$;

create function public.giftloop_act(op text,args jsonb default '{}') returns uuid
language sql security definer set search_path='' as $$
 select giftloop.bundle_action(auth.uid(),op,args)
$$;
revoke all on function giftloop.bundle_action(uuid,text,jsonb),public.giftloop_act(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.giftloop_act(text,jsonb) to authenticated;
commit;
