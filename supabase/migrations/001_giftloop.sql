begin;
create schema giftloop;
revoke all on schema giftloop from public, anon, authenticated;
create table giftloop.people(
 id uuid primary key references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 location text not null default '' check(length(location)<=140),
 photo text not null default '',
 "notifyMessages" boolean not null default true,
 "notifyMatches" boolean not null default true,
 seen jsonb not null default '{}'
);
create table giftloop.items(
 id uuid primary key, "ownerId" uuid not null references giftloop.people on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 description text not null check(length(description)<=3000),
 condition text not null check(condition in ('New','Like new','Good','Fair')),
 category text not null, wants text[] not null check(cardinality(wants) between 1 and 64),
 photo text not null, status text not null default 'active', "swapId" uuid,
 "createdAt" bigint not null, "updatedAt" bigint not null
);
create table giftloop.pairs(
 id uuid primary key default gen_random_uuid(),
 "itemIds" uuid[] not null unique, "userIds" uuid[] not null,
 status text not null default 'pending', accepted uuid[] not null default '{}',
 "createdAt" bigint not null, "updatedAt" bigint not null
);
create table giftloop.messages(
 id uuid primary key default gen_random_uuid(), "matchId" uuid references giftloop.pairs,
 "senderId" uuid not null, text text not null check(length(text)<=4000),
 photo text not null, "createdAt" bigint not null
);
create index on giftloop.messages("matchId","createdAt");
create table giftloop.ratings(
 "matchId" uuid references giftloop.pairs, "fromId" uuid, "toId" uuid,
 stars integer not null check(stars between 1 and 5), primary key("matchId","fromId")
);

-- Only a change signal is published. The RPC filters all actual data by caller.
create table public.giftloop_updates (id uuid primary key references giftloop.people on delete cascade, revision uuid not null);
alter table public.giftloop_updates enable row level security;
revoke all on public.giftloop_updates from public, anon, authenticated;
grant select on public.giftloop_updates to authenticated;
create policy receive_own on public.giftloop_updates for select to authenticated using(id=auth.uid());
alter publication supabase_realtime add table public.giftloop_updates;

create function public.giftloop_snapshot() returns jsonb
language sql stable security definer set search_path=giftloop,pg_temp as $$
 select jsonb_build_object(
 'uid',auth.uid(),'seen',me.seen,
 'profiles',coalesce((select jsonb_agg(
 (case when p.id=me.id then to_jsonb(p)-'seen' else to_jsonb(p)-'seen'-'notifyMessages'-'notifyMatches' end)
 ||jsonb_build_object('ratingCount',(select count(*) from ratings where "toId"=p.id),
 'ratingTotal',(select coalesce(sum(stars),0) from ratings where "toId"=p.id)))
 from people p where p.id=me.id or exists(select from pairs where me.id=any("userIds") and p.id=any("userIds"))),'[]'),
 'listings',coalesce((select jsonb_agg(i) from items i where i.status<>'deleted' and
 (i."ownerId"=me.id or exists(select from pairs where me.id=any("userIds") and i.id=any("itemIds")))),'[]'),
 'matches',coalesce((select jsonb_agg(p) from pairs p where me.id=any(p."userIds")),'[]'),
 'messages',coalesce((select jsonb_agg(m order by m."createdAt") from messages m join pairs p on p.id=m."matchId" where me.id=any(p."userIds")),'[]'),
 'ratings',coalesce((select jsonb_agg(r) from ratings r where r."fromId"=me.id),'[]'))
 from people me where me.id=auth.uid()
$$;

create function public.giftloop_act(op text, args jsonb default '{}') returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
 u uuid:=auth.uid(); k uuid:=(args->>'id')::uuid; t bigint;
 own items; other items; pair pairs; target uuid; wanted text[];
 path text:=coalesce(args->>'photo','');
 cats constant text[]:=array['Backpack','Bag','Bicycle','Blanket','Blender','Board game','Book','Camera','Camera lens','Camping gear','Charger','Clothing','Coffee maker','Desk','Desk lamp','E-reader','Earbuds','Fitness gear','Furniture','Game console','Guitar','Headphones','Helmet','Home decor','Jacket','Jewelry','Keyboard','Kitchenware','Laptop','Luggage','Monitor','Mouse','Mug','Musical instrument','Notebook','Outdoor gear','Phone','Phone case','Plant','Power bank','Printer','Projector','Puzzle','Record player','Roller skates','Scooter','Shoes','Skateboard','Smartwatch','Speaker','Sports gear','Stationery','Sunglasses','Tablet','Tools','Toy','Tripod','TV','Video game','Vinyl record','Watch','Water bottle','Webcam','Yoga mat'];
begin
 if u is null then raise exception 'Sign in first'; end if;
 -- Serialize mutations for this small, shared catalog, including competing approvals.
 perform pg_advisory_xact_lock(71820340);
 t:=floor(extract(epoch from clock_timestamp())*1000);
 if op='init' then
   insert into people(id,name) values(u,coalesce(nullif(left(trim(args->>'name'),100),''),'GiftLoop member')) on conflict do nothing;
   return u;
 end if;
 if not exists(select from people where id=u) then raise exception 'Missing profile'; end if;
 if path<>'' and (split_part(path,'/',1)<>u::text or path !~ '^[0-9a-f-]+/(items|profiles|chats/[0-9a-f-]+)/[0-9a-f-]+[.]jpg$') then
   raise exception 'Invalid photo';
 end if;
 if op='profile' then
   if path<>'' and split_part(path,'/',2)<>'profiles' then raise exception 'Invalid profile photo'; end if;
   update people set name=coalesce(args->>'name',name), location=coalesce(args->>'location',location),
     photo=coalesce(args->>'photo',photo),
     "notifyMessages"=coalesce((args->>'notifyMessages')::boolean,"notifyMessages"),
     "notifyMatches"=coalesce((args->>'notifyMatches')::boolean,"notifyMatches") where id=u;
 elsif op='read' then
   update people set seen=seen||jsonb_build_object(args->>'key',t) where id=u and
    (args->>'key'='alerts' or exists(select from pairs where id::text=args->>'key' and u=any("userIds")));
   return u;
 elsif op in ('save','delete') then
   if k is not null then
     select * into own from items where id=k and "ownerId"=u and status='active';
     if not found then raise exception 'Listing unavailable'; end if;
     update pairs set status='cancelled',accepted='{}',"updatedAt"=t where k=any("itemIds") and status='pending';
   elsif op='delete' then raise exception 'Missing item';
   else k:=gen_random_uuid(); end if;
   if op='delete' then
     update items set status='deleted',"updatedAt"=t where id=k;
   else
     wanted:=array(select distinct jsonb_array_elements_text(args->'wants'));
     if split_part(path,'/',2)<>'items' or not (args->>'category'=any(cats)) or not wanted <@ cats then raise exception 'Invalid listing'; end if;
     insert into items(id,"ownerId",name,description,condition,category,wants,photo,"createdAt","updatedAt")
     values(k,u,args->>'name',args->>'description',args->>'condition',args->>'category',wanted,path,t,t)
     on conflict(id) do update set name=excluded.name,description=excluded.description,condition=excluded.condition,
       category=excluded.category,wants=excluded.wants,photo=excluded.photo,"updatedAt"=t returning * into own;
     for other in select * from items where status='active' and "ownerId"<>u and category=any(wanted) and own.category=any(wants) loop
       insert into pairs("itemIds","userIds","createdAt","updatedAt")
       values(array[least(k,other.id),greatest(k,other.id)],
         case when k<other.id then array[u,other."ownerId"] else array[other."ownerId",u] end,t,t)
       on conflict("itemIds") do update set status='pending',accepted='{}',"createdAt"=t,"updatedAt"=t;
     end loop;
   end if;
 else
   select * into pair from pairs where id=k and u=any("userIds");
   if not found then raise exception 'Match unavailable'; end if;
   target:=(array_remove(pair."userIds",u))[1];
   if op='message' and pair.status in ('pending','confirmed') then
     if path='' and trim(coalesce(args->>'text',''))='' then raise exception 'Empty message'; end if;
     if path<>'' and (split_part(path,'/',2)<>'chats' or split_part(path,'/',3)<>k::text) then raise exception 'Invalid chat photo'; end if;
     insert into messages("matchId","senderId",text,photo,"createdAt") values(k,u,trim(args->>'text'),path,t);
   elsif op='rate' and pair.status='completed' then
     insert into ratings values(k,u,target,(args->>'stars')::integer);
   elsif op='complete' and pair.status='confirmed' then
     update items set status='swapped',"updatedAt"=t where "swapId"=k and status='reserved';
     update pairs set status='completed',"updatedAt"=t where id=k;
   elsif op='decline' and pair.status='pending' then
     update pairs set status='declined',"updatedAt"=t where id=k;
   elsif op='accept' and pair.status='pending' and not u=any(pair.accepted) then
     if cardinality(pair.accepted)=1 then
       if (select count(*) from items where id=any(pair."itemIds") and status='active')<>2 then raise exception 'Items no longer available'; end if;
       update items set status='reserved',"swapId"=k,"updatedAt"=t where id=any(pair."itemIds");
       update pairs set status='cancelled',"updatedAt"=t where id<>k and status='pending' and "itemIds" && pair."itemIds";
       pair.status:='confirmed';
     end if;
     update pairs set accepted=array_append(accepted,u),status=pair.status,"updatedAt"=t where id=k;
   else raise exception 'Action unavailable'; end if;
 end if;
 insert into public.giftloop_updates(id,revision)
 select id,gen_random_uuid() from people where id=u or exists(select from pairs where u=any("userIds") and people.id=any("userIds") or "updatedAt"=t and people.id=any("userIds"))
 on conflict(id) do update set revision=excluded.revision;
 return coalesce(k,u);
end $$;

revoke all on function public.giftloop_act(text,jsonb),public.giftloop_snapshot() from public,anon;
grant execute on function public.giftloop_act(text,jsonb),public.giftloop_snapshot() to authenticated;

-- Storage
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('giftloop','giftloop',false,5242880,array['image/jpeg']);
create function public.giftloop_file_allowed(path text,writing boolean) returns boolean
language sql stable security definer set search_path=giftloop,pg_temp as $$
 select auth.uid() is not null and (not writing or split_part(path,'/',1)=auth.uid()::text)
 and (split_part(path,'/',2) in ('items','profiles') or
 (split_part(path,'/',2)='chats' and exists(select from pairs where id::text=split_part(path,'/',3)
 and auth.uid()=any("userIds") and split_part(path,'/',1) in ("userIds"[1]::text,"userIds"[2]::text)
 and (not writing or status in ('pending','confirmed')))))
$$;
revoke all on function public.giftloop_file_allowed(text,boolean) from public,anon;
grant execute on function public.giftloop_file_allowed(text,boolean) to authenticated;
create policy giftloop_upload on storage.objects for insert to authenticated
 with check(bucket_id='giftloop' and public.giftloop_file_allowed(name,true));
create policy giftloop_view on storage.objects for select to authenticated
 using(bucket_id='giftloop' and public.giftloop_file_allowed(name,false));
commit;
