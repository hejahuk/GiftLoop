begin;

-- Permanent plots for this event. A departure must not move anybody else's stand.
alter table giftloop.rooms add column alignment jsonb not null default '{}',add column stream uuid unique not null default gen_random_uuid();
alter table giftloop.seats add column plot smallint check(plot between 0 and 7),
 add column details jsonb not null default '{}', add column preview text,
 add column share_photo boolean not null default false, add column arrange boolean not null default false,
 add column trade uuid references giftloop.pairs(id) on delete set null;
with existing as (select seat,row_number() over(partition by room order by joined)-1 n from giftloop.seats where not banned)
update giftloop.seats s set plot=e.n from existing e where s.seat=e.seat;
create unique index occupied_plot on giftloop.seats(room,plot) where not banned;
create function giftloop.assign_plot() returns trigger language plpgsql set search_path=giftloop,pg_temp as $$
begin
 select min(k) into new.plot from generate_series(0,7) k where not exists(
  select from seats where room=new.room and plot=k and not banned);
 return new;
end $$;
create trigger village_plot before insert on giftloop.seats for each row execute function giftloop.assign_plot();

-- Virtual coordinates only. No location, room code, account ID, images or gift text in Realtime.
create table public.giftloop_steps(
 seat uuid primary key references giftloop.seats on delete cascade,
 stream uuid not null references giftloop.rooms(stream) on delete cascade,
 x real not null check(abs(x)<=12),z real not null check(abs(z)<=9),
 heading real not null check(abs(heading)<=3.142),stamp bigint not null
);
create index steps_stream on public.giftloop_steps(stream);
alter table public.giftloop_steps enable row level security;
revoke all on public.giftloop_steps from public,anon,authenticated,service_role;
grant select on public.giftloop_steps to authenticated;
create function public.giftloop_in_village(channel_id uuid) returns boolean language sql stable security definer
 set search_path=giftloop,pg_temp as $$
 select exists(select from rooms r join seats s on s.room=r.code
  where r.stream=channel_id and r.expires>now() and s.actor=auth.uid() and not s.banned
  and not blocked_group(array(select actor from seats where room=r.code and not banned)))
$$;
create policy participant_view on public.giftloop_steps for select to authenticated
 using(public.giftloop_in_village(stream));
alter publication supabase_realtime add table public.giftloop_steps;

create function public.giftloop_walk(channel_id uuid,px real,pz real,facing real) returns boolean
 language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare who uuid;ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 select s.seat into who from rooms r join seats s on s.room=r.code
 where r.stream=channel_id and s.actor=auth.uid() and not s.banned;
 if who is null or not public.giftloop_in_village(channel_id) then raise exception 'Room unavailable';end if;
 insert into public.giftloop_steps as old values(who,channel_id,px,pz,facing,ms)
 on conflict(seat) do update set x=excluded.x,z=excluded.z,heading=excluded.heading,stamp=excluded.stamp
 where old.stamp+140<=ms;
 return found;
end $$;

-- Only small room-owned JPEG previews. No external URLs, EXIF or permanent storage objects.
create function public.giftloop_room_image(channel_id uuid,stand uuid,token uuid) returns text
 language sql stable security definer set search_path=giftloop,pg_temp as $$
 select s.preview from seats s join rooms r on s.room=r.code
 where r.stream=channel_id and public.giftloop_in_village(channel_id)
  and not s.banned and s.seat=stand and s.details->>'image'=token::text
$$;

-- A visual result never reserves a listing. Require a separate unanimous, post-reveal
-- agreement from the exact ring. Revalidate availability, terms and ownership under
-- the inventory lock used by the standard accept / handover flow.
create function giftloop.village_trade(r giftloop.rooms,who uuid,agree boolean) returns void
 language plpgsql set search_path=giftloop,pg_temp as $$
declare
 k uuid:=who;ring uuid[]:='{}';members uuid[]:='{}';ids uuid[]:='{}'; p seats; a items;
 pivot int;n int; updated int; m pairs; t bigint:=floor(extract(epoch from clock_timestamp())*1000);
begin
 if r.starts is null or r.starts+interval '3 seconds'>clock_timestamp() then raise exception 'Wait for results.';end if;
 loop
  select * into p from seats where seat=k and room=r.code and not banned and ready and trade is null;
  if not found or cardinality(ring)>=8 or not p.details ? 'listing' then raise exception 'Every gift must be an available listing.';end if;
  select * into a from items where id=(p.details->>'listing')::uuid and "ownerId"=p.actor and status='active'
   and revision=(p.details->>'version')::int and mystery is null;
  if not found then raise exception 'A listing changed. Start a new round.';end if;
  ids:=ids||a.id; members:=members||p.actor;ring:=ring||k;
  k:=(r.routes->>k::text)::uuid;
  exit when k=who;
 end loop;
 n:=cardinality(ids);
 if n<2 or not same_catalog(members,auth.uid()) or blocked_group(members) then raise exception 'Exchange unavailable.';end if;
 update seats set arrange=agree where seat=who;
 if exists(select from seats where seat=any(ring) and not arrange) then return;end if;
 pivot:=array_position(ids,(select min(x::text)::uuid from unnest(ids) x));
 ids:=ids[pivot:n]||ids[1:pivot-1];members:=members[pivot:n]||members[1:pivot-1];
 select * into m from pairs where "itemIds"=ids;
 if found then
  if m."userIds"<>members or m.status not in ('pending','cancelled') then raise exception 'Review existing exchange in Matches.';end if;
  -- Re-enter pending to run the regular reset and revision guards on a cancelled trade.
  if m.status='cancelled' then update pairs set status='pending',accepted='{}',"updatedAt"=t where id=m.id;end if;
  update pairs set status='confirmed',accepted=members,"updatedAt"=t where id=m.id;
 else
  insert into pairs("itemIds","userIds","requestedBy",accepted,status,"createdAt","updatedAt")
  values(ids,members,auth.uid(),members,'confirmed',t,t) returning * into m;
 end if;
 update items set status='reserved',"swapId"=m.id,"updatedAt"=t where id=any(ids) and status='active';
 get diagnostics updated=row_count;
 if updated<>n then raise exception 'Items no longer available.';end if;
 update pairs set status='cancelled',accepted='{}',"updatedAt"=t where id<>m.id and status='pending' and "itemIds" && ids;
 update seats set trade=m.id where seat=any(ring);
 perform signal(members,true);
end $$;

alter function public.giftloop_room(text,jsonb) set schema giftloop;
alter function giftloop.giftloop_room(text,jsonb) rename to room_v21;
revoke all on function giftloop.room_v21(text,jsonb),giftloop.assign_plot(),giftloop.village_trade(giftloop.rooms,uuid,boolean)
 from public,anon,authenticated,service_role;

create function public.giftloop_room(op text,args jsonb default '{}') returns jsonb language plpgsql security definer
 set search_path=giftloop,pg_temp as $$
declare
 u uuid:=auth.uid();c text:=upper(trim(args->>'code')); r rooms; mine seats; obj jsonb;
 info jsonb:='{}'; img text; a items; stale uuid[]; notify boolean:=false;
begin
 if op='list' then return room_v21(op,args);end if;
 if op in ('arrange','offer','start') then perform pg_advisory_xact_lock(71820340);end if;
 if op<>'create' then
  select * into r from rooms where code=c and expires>now() for update;
  select * into mine from seats where room=c and actor=u and not banned;
  if mine.seat is null or r.stream is null then
   if op='get' and args->>'village'='1' and r.stream is not null and not exists(select from seats where room=c and actor=u) then
    return jsonb_build_object('joinRequired',true);
   end if;
   if op='get' and r.stream is not null then return room_v21(op,args);end if;
   if op<>'join' then raise exception 'Room unavailable. Check your invitation.';end if;
  end if;
  if r.starts is null and mine.seat is not null then
   select array_agg(seat) into stale from seats s where room=c and not banned and details ? 'listing' and not exists(
    select from items i where i.id=(s.details->>'listing')::uuid and i."ownerId"=s.actor and i.status='active' and i.mystery is null
     and i.revision=(s.details->>'version')::int and (not i.terms ? 'expires' or (i.terms->>'expires')::bigint>extract(epoch from now())*1000)
   );
   if stale is not null then
    update seats set details='{}',gift='',preview=null,wants='{}' where seat=any(stale);
    update seats set wants=array(select x from unnest(wants) x where x<>all(stale)),ready=false where room=c;
    update rooms set plan=plan+1,routes=room_routes(c) where code=c;
    notify:=true;
    if op in ('start','ready','offer','pick','kick') then raise exception 'A listing changed. Refresh the room.';end if;
   end if;
  end if;
 end if;
 if op='offer' then
  if nullif(args->>'listing','') is not null then
   select * into a from items where id=(args->>'listing')::uuid and "ownerId"=u and status='active' and mystery is null
     and revision=(args->>'version')::int and (not terms ? 'expires' or (terms->>'expires')::bigint>extract(epoch from now())*1000);
   if not found then raise exception 'Choose one of your current, available listings.';end if;
   args:=args||jsonb_build_object('gift',left(a.name,60));
   info:=jsonb_strip_nulls(jsonb_build_object('listing',a.id,'version',a.revision,'category',a.category,'condition',a.condition,
    'description',a.description,'brand',a.terms->>'brand','colour',a.terms->>'colour','size',a.terms->>'size','wanted',a.wants));
  elsif trim(args->>'gift')<>'' then
   if length(args->>'description')>1000 or length(args->>'category')>48 or length(args->>'brand')>60 or
    coalesce(args->>'condition','') not in ('','New','Like new','Excellent','Good','Fair') then raise exception 'Check gift details.';end if;
   info:=jsonb_strip_nulls(jsonb_build_object('category',nullif(trim(args->>'category'),''),'condition',nullif(args->>'condition',''),
    'description',nullif(trim(args->>'description'),''),'brand',nullif(trim(args->>'brand'),'')));
   img:=case when args->>'image'='keep' then mine.preview else nullif(args->>'image','') end;
   if img is not null then
    if length(img)>90000 or img !~ '^data:image/jpeg;base64,/9j/[a-zA-Z0-9+/]+={0,2}$' then raise exception 'Choose a smaller JPEG photo.';end if;
    info:=info||jsonb_build_object('image',case when img=mine.preview then mine.details->>'image' else gen_random_uuid()::text end);
   end if;
  end if;
 end if;
 if op='align' then
  obj:=room_v21('get',args);
  select * into r from rooms where code=c;
  if r.host is distinct from mine.seat or r.starts is not null then raise exception 'Only the host can align an open room.';end if;
  if jsonb_typeof(args->'points') is distinct from 'object' or length((args->'points')::text)>1900 or exists(
   select from jsonb_each(args->'points') d where not exists(select from seats where room=c and not banned and seat::text=d.key)
   or jsonb_typeof(d.value->'x') is distinct from 'number' or (d.value->>'x')::numeric not between 0 and 1
   or jsonb_typeof(d.value->'y') is distinct from 'number' or (d.value->>'y')::numeric not between 0 and 1
   or jsonb_typeof(d.value->'angle') is distinct from 'number' or abs((d.value->>'angle')::numeric)>3.142
  ) then raise exception 'Scan the current screens again.';end if;
  update rooms set alignment=coalesce((select jsonb_object_agg(d.key,jsonb_build_object('x',d.value->'x','y',d.value->'y','angle',d.value->'angle'))
   from jsonb_each(args->'points') d),'{}'::jsonb) where code=c;
  notify:=true;
 elsif op='arrange' then
  if (args->>'round')::bigint is distinct from floor(extract(epoch from r.starts)*1000)::bigint
    or (args->>'plan')::int is distinct from r.plan then raise exception 'Check the latest results.';end if;
  perform giftloop.village_trade(r,mine.seat,coalesce((args->>'agree')::boolean,false));
  notify:=true;
  obj:=room_v21('get',args);
 else
  obj:=room_v21(op,args);
 end if;
 if obj ? 'left' then return obj;end if;
 c:=obj->>'code';
 if op in ('create','join') and mine.seat is null then
  update seats set share_photo=coalesce((args->>'sharePhoto')::boolean,false) where room=c and actor=u;
 elsif op='offer' and info is distinct from mine.details then
  update seats set details=info,preview=img where seat=mine.seat;
  if mine.gift=trim(args->>'gift') then
   -- A condition, image or description change with an identical name is still a new offer.
   update seats set wants=array_remove(wants,mine.seat),ready=false where room=c;
   update rooms set plan=plan+1,routes=room_routes(c) where code=c;
   notify:=true;
  end if;
 elsif op in ('kick','reset') then
  update rooms set alignment='{}' where code=c;
  update seats set details='{}',preview=null,arrange=false,trade=null where room=c and (op='reset' or banned);
  delete from public.giftloop_steps where seat in (select seat from seats where room=c and banned);
 end if;
 if notify then
  update rooms set revision=revision+1 where code=c;
  insert into public.giftloop_plaza(id,stamp) select actor,gen_random_uuid() from seats where room=c and not banned and actor<>u order by actor
  on conflict(id) do update set stamp=excluded.stamp;
  obj:=room_v21('get',args);
 end if;
 select * into r from rooms where code=c;
 return obj||jsonb_build_object('stream',r.stream,'alignment',r.alignment,'people',(
  select jsonb_agg(e||s.details||jsonb_strip_nulls(jsonb_build_object('plot',s.plot,'step',to_jsonb(m),
   'avatarPath',case when s.share_photo then nullif(p.photo,'') end,'arrange',s.arrange,'trade',case when s.actor=u then s.trade end)) order by n)
  from jsonb_array_elements(obj->'people') with ordinality q(e,n)
  join seats s on s.seat=(e->>'id')::uuid join people p on p.id=s.actor
  left join public.giftloop_steps m on m.seat=s.seat
 ));
end $$;
revoke all on function public.giftloop_room(text,jsonb), public.giftloop_walk(uuid,real,real,real),
 public.giftloop_room_image(uuid,uuid,uuid),public.giftloop_in_village(uuid) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_room(text,jsonb),public.giftloop_walk(uuid,real,real,real),
 public.giftloop_room_image(uuid,uuid,uuid),public.giftloop_in_village(uuid) to authenticated;
commit;
