begin;

-- In a loop, member i gives item i and receives item (i+1) modulo 3.
-- IDs remain parallel arrays, so the existing reservation, reset, chat and
-- competing-match logic can operate on the whole exchange in one transaction.
create function giftloop.same_catalog(members uuid[], viewer uuid) returns boolean
language sql stable set search_path=giftloop,pg_temp as $$
  select not exists (
    select from unnest(members) m where m is null or is_demo(m)<>is_demo(viewer)
  )
$$;

-- Older clients understand only pairs. Give both clients the same visibility
-- rules and restrict legacy conversations to two participants.
create function giftloop.snapshot(include_loops boolean) returns jsonb
language sql stable security definer set search_path=giftloop,pg_temp as $$
  with me as (
    select p.*, d.username as demo_name from people p
    left join demo_accounts d on d.id = p.id where p.id=auth.uid()
  ),
  mine as (
    select p.* from pairs p, me where me.id = any(p."userIds")
      and (include_loops or cardinality(p."itemIds")=2)
      and same_catalog(p."userIds",me.id)
  ),
  visible_items as (
    select i.*, have_tags(i.category) as "haveTags",
           array(select lower(w) from unnest(i.wants) w) as "wantTags"
    from items i, me
    where is_demo(i."ownerId")=(me.demo_name is not null)
    and i.status <> 'deleted' and (
      i.status = 'active' or i."ownerId" = me.id
      or exists (select from mine m where i.id = any(m."itemIds"))
    )
  )
  select jsonb_build_object(
    'uid', me.id, 'seen', me.seen,
    'demoUsername', me.demo_name,
    'demoReady', (select count(*)=4 from demo_accounts)
      and exists(select from demo_settings where id=1 and ready),
    'profiles', coalesce((
      select jsonb_agg(
        (case when p.id = me.id then to_jsonb(p) - 'seen'
              else jsonb_build_object('id', p.id, 'name', p.name, 'location', p.location, 'photo', p.photo)
         end)
        || jsonb_build_object(
          'ratingCount', (select count(*) from ratings where "toId" = p.id),
          'ratingTotal', (select coalesce(sum(stars), 0) from ratings where "toId" = p.id))
      )
      from people p where p.id = me.id
        or p.id in (select "ownerId" from visible_items)
        or exists (select from mine m where p.id = any(m."userIds"))
    ), '[]'),
    'listings', coalesce((
      select jsonb_agg(case
        when i."ownerId" = me.id then to_jsonb(i)
        when i."swapId" in (select id from mine) then to_jsonb(i) - 'wantedItemIds'
        else to_jsonb(i) - 'wantedItemIds' - 'swapId'
      end) from visible_items i
    ), '[]'),
    'matches', coalesce((select jsonb_agg(m) from mine m), '[]'),
    'messages', coalesce((
      select jsonb_agg(m order by m."createdAt") from messages m where m."matchId" in (select id from mine)
    ), '[]'),
    'ratings', coalesce((select jsonb_agg(r) from ratings r where r."fromId" = me.id
      and r."matchId" in (select id from mine)), '[]')
  )
  from me
$$;

create or replace function public.giftloop_snapshot() returns jsonb
language sql stable security definer set search_path='' as $$ select giftloop.snapshot(false) $$;

create function public.giftloop_snapshot_v2() returns jsonb
language sql stable security definer set search_path='' as $$ select giftloop.snapshot(true) $$;

create or replace function public.giftloop_file_allowed(path text,writing boolean) returns boolean
language sql stable security definer set search_path=giftloop,pg_temp as $$
  select exists(
    select from people owner
    where auth.uid() is not null
      and owner.id::text=split_part(path,'/',1)
      and is_demo(owner.id)=is_demo(auth.uid())
      and (not writing or owner.id=auth.uid())
      and (
        split_part(path,'/',2)='items'
        or (split_part(path,'/',2)='profiles' and (
          not writing or not is_demo(owner.id)
          or (path=owner.photo and exists(select from demo_settings where id=1 and not ready))
        ))
        or (split_part(path,'/',2)='chats' and exists(
          select from pairs p where p.id::text=split_part(path,'/',3)
            and auth.uid()=any(p."userIds") and owner.id=any(p."userIds")
            and same_catalog(p."userIds",auth.uid())
            and (not writing or p.status in ('pending','confirmed'))
        ))
      )
  )
$$;

-- No new participant is added to a private conversation. A loop always has
-- its own identity, separate from any two-person match between the members.
create function giftloop.exchange_action(actor uuid, op text, args jsonb) returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
  ids uuid[]; members uuid[]; pivot integer; target uuid;
  trade pairs; t bigint; affected integer; broadcast boolean:=false;
begin
  if actor is null then raise exception 'Sign in first'; end if;
  if op not in ('loop','accept','rate','decline','message','complete','read') or
     (op='read' and args->>'key'='alerts') then
    return giftloop.act_as(actor,op,args);
  end if;
  perform pg_advisory_xact_lock(71820340);
  t:=floor(extract(epoch from clock_timestamp())*1000);

  if op='loop' then
    if jsonb_typeof(args->'itemIds') is distinct from 'array'
       or jsonb_array_length(args->'itemIds')<>3 then
      raise exception 'Choose three listings';
    end if;
    ids:=array(select jsonb_array_elements_text(args->'itemIds')::uuid);

    -- Verify every edge using current public category preferences. Exact
    -- requests are private and cannot be used to infer loop eligibility.
    select array_agg(i."ownerId" order by n) into members
      from generate_series(1,3) n
      join items i on i.id=ids[n] and i.status='active'
      join items wanted on wanted.id=ids[n%3+1] and wanted.category=any(i.wants)
      join people p on p.id=i."ownerId"
      having count(distinct i."ownerId")=3;
    if members[1] is distinct from actor or not same_catalog(members,actor) then
      raise exception 'These items no longer form an available loop';
    end if;

    -- Rotate rather than sort: reversing the direction is a different deal.
    pivot:=array_position(ids,least(ids[1],ids[2],ids[3]));
    ids:=ids[pivot:3] || ids[1:pivot-1];
    members:=members[pivot:3] || members[1:pivot-1];
    select * into trade from pairs where "itemIds"=ids;
    if found then
      if trade."userIds"<>members or trade.status not in ('pending','cancelled') then
        raise exception 'Loop unavailable';
      end if;
      if trade.status='pending' then return trade.id; end if;
      -- Edits cancelled an earlier invitation. Require all approvals again.
      update pairs set status='pending',accepted=array[actor],"requestedBy"=actor,
        "createdAt"=t,"updatedAt"=t where id=trade.id returning * into trade;
    else
      insert into pairs("itemIds","userIds","requestedBy",accepted,"createdAt","updatedAt")
        values(ids,members,actor,array[actor],t,t) returning * into trade;
    end if;
  else
    select * into trade from pairs p where
      p.id=(case when op='read' then args->>'key' else args->>'id' end)::uuid
      and actor=any(p."userIds") and same_catalog(p."userIds",actor);
    if not found then raise exception 'Match unavailable'; end if;
    if cardinality(trade."itemIds")=2 or op not in ('accept','rate') then
      return giftloop.act_as(actor,op,args);
    end if;
    members:=trade."userIds";
    if op='rate' and trade.status='completed' then
      target:=members[array_position(members,actor)%3+1];
      insert into ratings values(trade.id,actor,target,(args->>'stars')::integer);
      broadcast:=true;
    elsif op='accept' and trade.status='pending' and not actor=any(trade.accepted) then
      trade.accepted:=array_append(trade.accepted,actor);
      if trade.accepted @> members then
        update items set status='reserved',"swapId"=trade.id,"updatedAt"=t
          where id=any(trade."itemIds") and status='active';
        get diagnostics affected=row_count;
        if affected<>3 then raise exception 'Items no longer available'; end if;
        update pairs set status='cancelled',accepted='{}',"updatedAt"=t
          where id<>trade.id and status='pending' and "itemIds" && trade."itemIds";
        trade.status:='confirmed';
        broadcast:=true;
      end if;
      update pairs set accepted=trade.accepted,status=trade.status,"updatedAt"=t where id=trade.id;
    else
      raise exception 'Action unavailable';
    end if;
  end if;

  -- A proposal and each vote invalidate only the three member snapshots.
  -- Reservations also remove all three items from the appropriate catalog.
  if broadcast and not is_demo(actor) then
    update public.giftloop_catalog set revision=gen_random_uuid() where id=1;
  end if;
  insert into public.giftloop_updates(id,revision)
    select p.id,gen_random_uuid() from people p where p.id=any(members)
       or (broadcast and is_demo(actor) and is_demo(p.id))
    on conflict(id) do update set revision=excluded.revision;
  return trade.id;
end $$;

create or replace function public.giftloop_act(op text,args jsonb default '{}') returns uuid
language sql security definer set search_path='' as $$
 select giftloop.exchange_action(auth.uid(),op,args)
$$;

revoke all on function giftloop.same_catalog(uuid[],uuid), giftloop.snapshot(boolean),
  giftloop.exchange_action(uuid,text,jsonb), public.giftloop_snapshot_v2()
  from public, anon, authenticated, service_role;
grant execute on function public.giftloop_snapshot_v2() to authenticated;
commit;
