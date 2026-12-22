begin;
alter function public.giftloop_act(text,jsonb) set schema giftloop;
alter function giftloop.giftloop_act(text,jsonb) rename to act_v12;
revoke all on function giftloop.act_v12(text,jsonb) from public,anon,authenticated,service_role;
create function giftloop.signal(members uuid[],broadcast boolean) returns void language plpgsql set search_path=giftloop,pg_temp as $$
begin
 if broadcast and not is_demo(members[1]) then update public.giftloop_catalog set revision=gen_random_uuid() where id=1;end if;
 insert into public.giftloop_updates(id,revision)
 select p.id,gen_random_uuid() from people p where p.id=any(members) or (broadcast and is_demo(members[1]) and is_demo(p.id))
 on conflict(id) do update set revision=excluded.revision;
end $$;

create function public.giftloop_act(op text,args jsonb default '{}') returns uuid language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare actor uuid:=auth.uid(); ids uuid[]; members uuid[]; n int; pivot int; versions jsonb; trade pairs; t bigint; affected int; broadcast boolean:=false;
begin
 if actor is null then raise exception 'Sign in first';end if;
 if op not in ('loop','accept','rate') then return act_v12(op,args);end if;
 perform pg_advisory_xact_lock(71820340);
 t:=floor(extract(epoch from clock_timestamp())*1000);
 if op='loop' then
 ids:=array(select jsonb_array_elements_text(args->'itemIds')::uuid);
 n:=cardinality(ids);
 if n not between 3 and 8 then raise exception 'Choose 3 to 8 listings';end if;
 select array_agg(a."ownerId" order by k),jsonb_agg(a.revision order by k) into members,versions
 from generate_series(1,n) k
 join items a on a.id=ids[k] and a.status='active' and a.mystery is null
 join items b on b.id=ids[k%n+1] and b.category=any(a.wants)
 having count(distinct a."ownerId")=n;
 if members[1] is distinct from actor or not same_catalog(members,actor) then raise exception 'Loop unavailable';end if;
 if versions is distinct from coalesce(args->'itemRevisions',to_jsonb(array_fill(1,array[n]))) then raise exception 'A listing changed. Review the loop again.' using errcode='GL409';end if;
 pivot:=array_position(ids,(select min(x::text)::uuid from unnest(ids) x));
 ids:=ids[pivot:n]||ids[1:pivot-1];members:=members[pivot:n]||members[1:pivot-1];
 select * into trade from pairs where "itemIds"=ids;
 if found then
 if trade."userIds"<>members or trade.status not in ('pending','cancelled') then raise exception 'Loop unavailable';end if;
 if trade.status='pending' then return trade.id;end if;
 update pairs set status='pending',accepted=array[actor],"requestedBy"=actor,"createdAt"=t,"updatedAt"=t where id=trade.id returning * into trade;
 else
 insert into pairs("itemIds","userIds","requestedBy",accepted,"createdAt","updatedAt") values(ids,members,actor,array[actor],t,t) returning * into trade;
 end if;
 else
 select * into trade from pairs where id=(args->>'id')::uuid and actor=any("userIds") and same_catalog("userIds",actor);
 if not found then raise exception 'Match unavailable';end if;
 members:=trade."userIds";n:=cardinality(members);
 if n=2 then return act_v12(op,args);end if;
 if op='rate' and trade.status='completed' then
 insert into ratings values(trade.id,actor,members[array_position(members,actor)%n+1],(args->>'stars')::integer);
 broadcast:=true;
 elsif op='accept' and trade.status='pending' then
 if trade.revision<>coalesce((args->>'revision')::integer,1) then raise exception 'The offer changed. Review it again.' using errcode='GL409';end if;
 if actor=any(trade.accepted) then return trade.id;end if;
 trade.accepted:=array_append(trade.accepted,actor);
 if trade.accepted @> members then
 update items set status='reserved',"swapId"=trade.id,"updatedAt"=t where id=any(trade."itemIds") and status='active';
 get diagnostics affected=row_count;
 if affected<>n then raise exception 'Items no longer available';end if;
 update pairs set status='cancelled',accepted='{}',"updatedAt"=t where id<>trade.id and status='pending' and "itemIds" && trade."itemIds";
 trade.status:='confirmed';broadcast:=true;
 end if;
 update pairs set accepted=trade.accepted,status=trade.status,"updatedAt"=t where id=trade.id;
 else raise exception 'Action unavailable';end if;
 end if;
 perform signal(members,broadcast);
 return trade.id;
end $$;
revoke all on function giftloop.signal(uuid[],boolean),public.giftloop_act(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_act(text,jsonb) to authenticated;
commit;
