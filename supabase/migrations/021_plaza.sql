begin;

-- Event offers have no effect on the catalog, reservations or handover receipts.
create table giftloop.rooms (
 code text primary key, title text not null check(length(title) between 1 and 48),
 creator uuid references giftloop.people on delete set null,
 host uuid not null, listed boolean not null, capacity int not null check(capacity between 2 and 8),
 theme text not null check(theme in ('plaza','winter','campus','party')),
 created timestamptz not null default now(), expires timestamptz not null default now()+interval '4 hours',
 revision int not null default 0, plan int not null default 0, routes jsonb not null default '{}',
 starts timestamptz, history jsonb not null default '[]'
);
create index room_expiry on giftloop.rooms(expires);
create index room_owner on giftloop.rooms(creator);
create table giftloop.seats (
 seat uuid primary key default gen_random_uuid(), room text not null references giftloop.rooms on delete cascade,
 actor uuid not null references giftloop.people on delete cascade, unique(room,actor),
 nickname text not null check(length(nickname) between 1 and 24),
 gift text not null default '' check(length(gift)<=60), wants uuid[] not null default '{}',
 ready boolean not null default false, banned boolean not null default false,
 joined timestamptz not null default clock_timestamp(), seen timestamptz not null default clock_timestamp()
);
create index seat_actor on giftloop.seats(actor);
create table giftloop.plaza_quota (
 actor uuid primary key references giftloop.people on delete cascade, since timestamptz not null, hits int not null
);
alter table giftloop.rooms enable row level security;
alter table giftloop.seats enable row level security;
alter table giftloop.plaza_quota enable row level security;
revoke all on giftloop.rooms,giftloop.seats,giftloop.plaza_quota from public,anon,authenticated,service_role;

-- An invalidation is all that goes over Realtime. Never broadcast a code or roster.
create table public.giftloop_plaza (
 id uuid primary key references giftloop.people on delete cascade, stamp uuid not null
);
alter table public.giftloop_plaza enable row level security;
revoke all on public.giftloop_plaza from public,anon,authenticated,service_role;
grant select on public.giftloop_plaza to authenticated;
create policy own_plaza_updates on public.giftloop_plaza for select to authenticated using(id=auth.uid());
alter publication supabase_realtime add table public.giftloop_plaza;

-- Assign every seat either itself (sitting out), or a preferred supplier. A permutation
-- decomposes into disjoint cycles, so a person cannot receive without also giving.
-- At most eight seats and three choices per seat. Coverage wins, then ranked preference.
create function giftloop.room_routes(room_code text) returns jsonb language sql stable
set search_path=giftloop,pg_temp as $$
 with recursive players as (
  select row_number() over(order by joined,seat) pos,seat,wants from seats
  where room=room_code and not banned and gift<>''
 ), choices as (
  select a.pos,a.seat recipient,b.seat supplier,
   case when a.seat=b.seat then 0 else 4-array_position(a.wants,b.seat) end points
  from players a join players b on a.seat=b.seat or b.seat=any(a.wants)
 ), path(n,used,result,score) as (
  values(0,'{}'::uuid[],'{}'::jsonb,0)
  union all
  select n+1,used||supplier,case when points=0 then result else result||jsonb_build_object(recipient,supplier) end,
   score+case when points=0 then 0 else points+32 end
  from path join choices on pos=n+1 where not supplier=any(used)
 )
 select result from path where n=(select count(*) from players) order by score desc,used limit 1
$$;
revoke all on function giftloop.room_routes(text) from public,anon,authenticated,service_role;

create function public.giftloop_room(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
 u uuid:=auth.uid(); c text:=upper(trim(args->>'code')); nick text:=trim(args->>'name');
 r rooms%rowtype; mine seats%rowtype; victim uuid; replacement uuid; audience uuid[];
 changed boolean:=false; replan boolean:=false; departing boolean:=false;
 offer text; picks uuid[]; usage_count int; t timestamptz:=clock_timestamp();
begin
 if u is null or not exists(select from people where id=u) or exists(select from demo_accounts where id=u)
 then raise exception 'Open a guest tab or use your own account to join a live room.'; end if;
 if op is null or op not in ('list','create','get','join','offer','pick','ready','kick','leave','start','reset','close','visibility')
 then raise exception 'Unknown room action.';end if;
 if op not in ('list','get') then
  insert into plaza_quota as q values(u,t,1) on conflict(actor) do update set
   hits=case when q.since<t-interval '1 minute' then 1 else q.hits+1 end,
   since=case when q.since<t-interval '1 minute' then t else q.since end
   returning hits into usage_count;
  if usage_count>60 then raise exception 'Too many room changes. Try again in a minute.';end if;
 end if;
 if op='list' then
  return jsonb_build_object('rooms',coalesce((select jsonb_agg(row_to_json(info)) from (
   select code,title,theme,capacity,listed,
    exists(select from seats s where s.room=a.code and s.actor=u and not banned) as joined,
    (select count(*) from seats s where s.room=a.code and not banned) as total
   from rooms a where expires>t and (
    exists(select from seats s where s.room=a.code and s.actor=u and not banned) or
    (listed and starts is null and exists(select from seats s where s.room=a.code and not banned and s.seen>t-interval '45 seconds')
    and not exists(select from seats s where s.room=a.code and s.actor=u and banned)))
    and not blocked_group(array(select actor from seats s where s.room=a.code and not banned)||u)
   order by joined desc,created desc limit 40
  ) info),'[]'::jsonb));
 end if;
 if op in ('create','join') and coalesce(length(nick),0) not between 1 and 24 then raise exception 'Enter a display name.';end if;
 if op='create' then
  delete from rooms where expires<=t;
  if (select count(*) from rooms where creator=u)>=5 then raise exception 'Close an existing room first.';end if;
  c:=upper(left(replace(gen_random_uuid()::text,'-',''),8));
  insert into rooms(code,title,creator,host,listed,capacity,theme)
   values(c,trim(args->>'title'),u,gen_random_uuid(),coalesce((args->>'listed')::boolean,false),(args->>'capacity')::int,args->>'theme') returning * into r;
 else
  select * into r from rooms where code=c and expires>t for update;
  if not found then raise exception 'Room unavailable. Check the code or ask your host.';end if;
 end if;
 select * into mine from seats where room=c and actor=u;
 if mine.banned then raise exception 'You were removed from this room.';end if;
 select coalesce(array_agg(actor),'{}') into audience from seats where room=c and not banned;
 if op not in ('leave','close') and blocked_group(audience||u) then raise exception 'This room is unavailable.';end if;
 if mine.seat is null then
  if op not in ('create','join') then raise exception 'Join this room first.';end if;
  if r.starts is not null then raise exception 'This round has started. Ask for a new round.';end if;
  if cardinality(audience)>=r.capacity then raise exception 'This room is full.';end if;
  if exists(select from seats where room=c and not banned and lower(nickname)=lower(nick)) then raise exception 'That name is taken in this room.';end if;
  insert into seats(room,actor,nickname) values(c,u,nick) returning * into mine;
  if op='create' then r.host:=mine.seat;end if;
  changed:=true;
 end if;
 if mine.seen<t-interval '8 seconds' then update seats set seen=t where seat=mine.seat;end if;
 -- A host returning after a migration does not steal the controls.
 if not exists(select from seats where room=c and seat=r.host and not banned and seen>t-interval '45 seconds') then
  select seat into r.host from seats where room=c and not banned and seen>t-interval '45 seconds' order by joined limit 1;
  changed:=true;
 end if;
 if op in ('kick','start','reset','close','visibility') and mine.seat is distinct from r.host then raise exception 'Only the host can do that.';end if;
 if op in ('pick','offer','ready','start','reset','kick') and (args->>'plan')::int is distinct from r.plan
 then raise exception 'The offers changed. Review the latest gifts and try again.';end if;
 if r.starts is not null and op in ('pick','offer','ready','start','kick') then raise exception 'This round is locked.';end if;
 if r.starts is not null and t<r.starts+interval '3 seconds' and op in ('reset','leave','close')
 then raise exception 'Wait for the transfer to finish.';end if;

 if op='offer' then
  offer:=trim(args->>'gift');
  if offer is null or length(offer)>60 then raise exception 'Enter a shorter gift name.';end if;
  if offer<>mine.gift then
   update seats set gift=offer where seat=mine.seat;
   -- Nobody should be opted into a replacement with a different name.
   update seats set wants=array_remove(wants,mine.seat) where room=c and mine.seat=any(wants);
   replan:=true;
  end if;
 elsif op='pick' then
  if mine.gift='' then raise exception 'Add your gift first.';end if;
  if jsonb_typeof(args->'wants') is distinct from 'array' or jsonb_array_length(args->'wants')>3 then raise exception 'Choose up to three gifts.';end if;
  picks:=array(select value::uuid from jsonb_array_elements_text(args->'wants'));
  if cardinality(picks)<>(select count(*) from seats where room=c and not banned and gift<>'' and seat<>mine.seat and seat=any(picks))
  then raise exception 'Pick distinct available gifts from other people.';end if;
  if picks<>mine.wants then
   update seats set wants=picks where seat=mine.seat;
   replan:=true;
  end if;
 elsif op='ready' then
  if not r.routes ? mine.seat::text then raise exception 'Wait for a loop before confirming.';end if;
  update seats set ready=(args->>'ready')::boolean where seat=mine.seat;
  changed:=true;
 elsif op='start' then
  if r.routes='{}' or r.routes is distinct from room_routes(c) or exists(select from seats where room=c and r.routes ? seat::text and (not ready or seen<t-interval '45 seconds'))
  then raise exception 'All matched players must be online and confirm first.';end if;
  r.starts:=clock_timestamp()+interval '6 seconds';
  r.history:=jsonb_build_array(jsonb_build_object('time',floor(extract(epoch from r.starts)*1000),
   'results',(select jsonb_agg(jsonb_build_object('name',a.nickname,'gift',b.gift,'giver',b.nickname) order by a.joined)
    from seats a join seats b on b.room=a.room and b.seat=(r.routes->>a.seat::text)::uuid where a.room=c)))||r.history;
  r.history:=r.history-10;
  changed:=true;
 elsif op='reset' then
  r.starts:=null;
  update seats set gift='',wants='{}' where room=c;
  replan:=true;
 elsif op='visibility' then
  r.listed:=(args->>'listed')::boolean;
  changed:=true;
 elsif op in ('leave','kick','close') then
  victim:=case when op='kick' then (args->>'seat')::uuid else mine.seat end;
  if op='kick' and (victim is null or victim=mine.seat or not exists(select from seats where room=c and seat=victim and not banned))
  then raise exception 'Select a different participant.';end if;
  if op='kick' then
   update seats set banned=true,ready=false,gift='',wants='{}' where room=c and seat=victim;
  else
   delete from seats where room=c and seat=victim;
   departing:=true;
  end if;
  if victim=r.host then
   select seat into replacement from seats where room=c and not banned order by (seen>t-interval '45 seconds') desc,joined limit 1;
   r.host:=replacement;
  end if;
  if r.host is null or op='close' then
   delete from rooms where code=c;
  else
   update seats set wants=array_remove(wants,victim) where room=c;
   if r.starts is null then replan:=true;end if;
  end if;
  changed:=true;
 end if;
 if replan then
  r.routes:=room_routes(c);
  r.plan:=r.plan+1;
  update seats set ready=false where room=c and ready;
  changed:=true;
 end if;
 if changed then
  update rooms set revision=revision+1,plan=r.plan,routes=r.routes,host=r.host,listed=r.listed,starts=r.starts,history=r.history
    where code=c returning * into r;
  insert into public.giftloop_plaza(id,stamp) select a,gen_random_uuid() from unnest(audience) a where a<>u order by a
    on conflict(id) do update set stamp=excluded.stamp;
 end if;
 if departing then return jsonb_build_object('left',true);end if;
 return jsonb_build_object('code',c,'title',r.title,'listed',r.listed,'capacity',r.capacity,'theme',r.theme,'revision',r.revision,
  'plan',r.plan,'host',r.host,'me',mine.seat,'from',r.routes,'time',floor(extract(epoch from clock_timestamp())*1000),
  'start',floor(extract(epoch from r.starts)*1000),'expires',floor(extract(epoch from r.expires)*1000),'history',r.history,
  'people',(select jsonb_agg(jsonb_build_object('id',seat,'name',nickname,'gift',gift,'wants',wants,'ready',ready,
   'online',seen>t-interval '45 seconds') order by joined) from seats where room=c and not banned));
end $$;
revoke all on function public.giftloop_room(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_room(text,jsonb) to authenticated;
commit;
