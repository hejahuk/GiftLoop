begin;

alter table giftloop.rooms drop constraint rooms_capacity_check, add check (capacity between 2 and 100);
alter table giftloop.seats drop constraint seats_plot_check, add check (plot between 0 and 99);
alter table public.giftloop_steps
 drop constraint giftloop_steps_x_check, add check (abs(x)<=36),
 drop constraint giftloop_steps_z_check, add check (abs(z)<=32);

create or replace function giftloop.assign_plot() returns trigger language plpgsql set search_path=giftloop,pg_temp as $$
begin
 select min(k) into new.plot from generate_series(0,99) k where not exists(
  select from seats where room=new.room and plot=k and not banned);
 if new.plot is null then raise exception 'This room is full.';end if;
 return new;
end $$;

-- Each person still gives and receives in one ring of 2–8. Keep the exact solver
-- for small exchanges. For larger ones, joining two half paths bounds the search
-- to 3+9+27+81 paths per offer, even if every player has three choices.
alter function giftloop.room_routes(text) rename to room_routes_v21;
create function giftloop.room_routes(room_code text) returns jsonb language plpgsql stable
set search_path=giftloop,pg_temp as $$
declare
 active int; ring uuid[]; used uuid[]:='{}'; result jsonb:='{}'; n int;
begin
 select count(*) into active from seats where room=room_code and not banned and gift<>'';
 if active<=8 then return room_routes_v21(room_code);end if;
 for ring in
  with recursive players as (
   select seat,wants from seats where room=room_code and not banned and gift<>'' and cardinality(wants)>0
  ), edges as (
   select p.seat src, q.seat dst, 4-array_position(p.wants,q.seat) points
   from players p join players q on q.seat=any(p.wants)
  ), paths(src,dst,ids,points,len) as (
   select src,dst,array[src],points,1 from edges
   union all
   select p.src,e.dst,p.ids||p.dst,p.points+e.points,p.len+1
   from paths p join edges e on p.dst=e.src where p.len<4 and not e.dst=any(p.ids)
  )
  select a.ids||b.ids from paths a join paths b on a.src=b.dst and a.dst=b.src
  where a.len between b.len and b.len+1 and not a.ids && b.ids
    and a.src<=all(a.ids) and a.src<all(b.ids)
  order by a.len+b.len desc,a.points+b.points desc,a.ids,b.ids
 loop
  if used && ring then continue;end if;
  n:=cardinality(ring);
  used:=used||ring;
  for i in 1..n loop
   result:=result||jsonb_build_object(ring[i],ring[i%n+1]);
  end loop;
  exit when cardinality(used)=active;
 end loop;
 return result;
end $$;
revoke all on function giftloop.room_routes(text) from public,anon,authenticated,service_role;

-- Large rooms read a single batch of movements instead of delivering every
-- individual step to every listener. Authorize the entire read once.
create function public.giftloop_walkers(channel_id uuid,since_stamp bigint default 0)
 returns table(seat uuid,x real,z real,heading real,stamp bigint)
 language plpgsql stable security definer set search_path=giftloop,pg_temp as $$
begin
 if not public.giftloop_in_village(channel_id) then raise exception 'Room unavailable';end if;
 return query select m.seat,m.x,m.z,m.heading,m.stamp
  from public.giftloop_steps m join seats s on s.seat=m.seat
  where m.stream=channel_id and m.stamp>since_stamp and s.actor<>auth.uid() and not s.banned;
end $$;
revoke all on function public.giftloop_walkers(uuid,bigint) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_walkers(uuid,bigint) to authenticated;

create or replace function public.giftloop_walk(channel_id uuid,px real,pz real,facing real) returns boolean
 language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare who uuid; ms bigint:=floor(extract(epoch from clock_timestamp())*1000); gap int;
begin
 select s.seat,case when (select count(*) from seats where room=r.code and not banned)>8 then 400 else 140 end
 into who,gap from rooms r join seats s on s.room=r.code
 where r.stream=channel_id and s.actor=auth.uid() and not s.banned;
 if who is null or not public.giftloop_in_village(channel_id) then raise exception 'Room unavailable';end if;
 insert into public.giftloop_steps as old values(who,channel_id,px,pz,facing,ms)
 on conflict(seat) do update set x=excluded.x,z=excluded.z,heading=excluded.heading,stamp=excluded.stamp
 where old.stamp+gap<=ms;
 return found;
end $$;

-- Old clients only have eight stall locations. Leave their existing rooms intact.
alter function public.giftloop_room(text,jsonb) set schema giftloop;
alter function giftloop.giftloop_room(text,jsonb) rename to room_v22;
revoke all on function giftloop.room_v22(text,jsonb) from public,anon,authenticated,service_role;
create function public.giftloop_room(op text,args jsonb default '{}') returns jsonb
 language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare obj jsonb;
begin
 if args->>'village'='2' then
  return room_v22(op,args||'{"village":1}'::jsonb);
 end if;
 obj:=room_v22(op,args);
 if op='list' then
  return jsonb_build_object('rooms',jsonb_path_query_array(obj,'$.rooms[*] ? (@.capacity <= 8)'));
 end if;
 if (obj->>'capacity')::int>8 then raise exception 'Update GiftLoop to enter a larger town.';end if;
 return obj;
end $$;
revoke all on function public.giftloop_room(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_room(text,jsonb) to authenticated;
commit;
