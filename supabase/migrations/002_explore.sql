begin;

-- A listing can ask for categories, individual listings, or a mix of both.
alter table giftloop.items
  add column "wantedItemIds" uuid[] not null default '{}',
  drop constraint items_wants_check,
  add constraint items_wants_check check (
    cardinality(wants) <= 64 and cardinality("wantedItemIds") <= 64
    and cardinality(wants) + cardinality("wantedItemIds") > 0
  );
alter table giftloop.pairs add column "requestedBy" uuid
  check ("requestedBy" = any("userIds"));

-- One signal invalidates Explore without writing a row per historical guest.
-- Chats, specific interests and individual approvals still use private signals.
create table public.giftloop_catalog (
  id integer primary key check (id = 1),
  revision uuid not null default gen_random_uuid()
);
insert into public.giftloop_catalog(id) values (1);
alter table public.giftloop_catalog enable row level security;
revoke all on public.giftloop_catalog from public, anon, authenticated;
grant select on public.giftloop_catalog to authenticated;
create policy read_catalog_revision on public.giftloop_catalog
  for select to authenticated using (auth.uid() is not null);
alter publication supabase_realtime add table public.giftloop_catalog;

create or replace function public.giftloop_snapshot() returns jsonb
language sql stable security definer set search_path=giftloop,pg_temp as $$
  with me as (select * from people where id = auth.uid()),
  mine as (select p.* from pairs p, me where me.id = any(p."userIds")),
  visible_items as (
    select i.* from items i, me
    where i.status <> 'deleted' and (
      i.status = 'active' or i."ownerId" = me.id
      or exists (select from mine m where i.id = any(m."itemIds"))
    )
  )
  select jsonb_build_object(
    'uid', me.id, 'seen', me.seen,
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
    'ratings', coalesce((select jsonb_agg(r) from ratings r where r."fromId" = me.id), '[]')
  )
  from me
$$;

create or replace function public.giftloop_act(op text, args jsonb default '{}') returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
 u uuid:=auth.uid(); k uuid:=(args->>'id')::uuid; t bigint;
 own items; other items; pair pairs; target uuid; wanted text[];
 previous_ids uuid[]:='{}'; exact_ids uuid[]; requested_by uuid; pair_id uuid; newly_requested boolean;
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
 elsif op in ('save','delete','request') then
   if k is not null then
     select * into own from items where id=k and "ownerId"=u and status='active';
     if not found then raise exception 'Listing unavailable'; end if;
     previous_ids := own."wantedItemIds";
     if op <> 'request' then
       -- Material edits to an offer need fresh consent from both sides.
       update pairs set status='cancelled', accepted='{}', "updatedAt"=t
         where k=any("itemIds") and status='pending';
     end if;
   elsif op <> 'save' then raise exception 'Missing item';
   else k:=gen_random_uuid(); end if;

   if op='delete' then
     update items set status='deleted',"updatedAt"=t where id=k;
   elsif op='request' then
     target := (args->>'targetId')::uuid;
     if not exists(select from items where id=target and status='active' and "ownerId"<>u)
       then raise exception 'Choose an active listing from another member'; end if;
     if not target=any(previous_ids) then
       if cardinality(previous_ids)>=64 then raise exception 'Choose fewer wanted items'; end if;
       update items set "wantedItemIds"=array_append(previous_ids,target), "updatedAt"=t
         where id=k returning * into own;
     end if;
   else
     wanted:=array(select distinct jsonb_array_elements_text(args->'wants'));
     if split_part(path,'/',2)<>'items' or not (args->>'category'=any(cats)) or not wanted <@ cats then raise exception 'Invalid listing'; end if;
     -- Old clients don't send wantedItemIds. Preserve existing interests on edit.
     exact_ids := previous_ids;
     if args ? 'wantedItemIds' then
       exact_ids := array(select distinct value::uuid from jsonb_array_elements_text(args->'wantedItemIds'));
       if cardinality(exact_ids) > 64 or cardinality(exact_ids) <> (
           select count(*) from items where id=any(exact_ids) and status='active' and "ownerId"<>u
       ) then raise exception 'Choose active listings from other members'; end if;
     end if;
     if cardinality(wanted)+cardinality(exact_ids)=0 then raise exception 'Choose at least one wanted item'; end if;
     insert into items(id,"ownerId",name,description,condition,category,wants,"wantedItemIds",photo,"createdAt","updatedAt")
     values(k,u,args->>'name',args->>'description',args->>'condition',args->>'category',wanted,exact_ids,path,t,t)
     on conflict(id) do update set name=excluded.name,description=excluded.description,condition=excluded.condition,
       category=excluded.category,wants=excluded.wants,"wantedItemIds"=excluded."wantedItemIds",photo=excluded.photo,"updatedAt"=t
     returning * into own;
   end if;

   if op <> 'delete' then
     for other in
       select i.* from items i where i.status='active' and i."ownerId"<>u and
       (case when op='request' then i.id=target else
           i.id=any(own."wantedItemIds") or k=any(i."wantedItemIds")
           or (i.category=any(own.wants) and own.category=any(i.wants))
        end)
     loop
       newly_requested := other.id=any(own."wantedItemIds") and not other.id=any(previous_ids);
       requested_by := case
         when op='request' or other.id=any(own."wantedItemIds") then u
         when k=any(other."wantedItemIds") then other."ownerId"
       end;
       -- Canonical item order keeps one conversation even across declines.
       -- An exact decline stays closed until a fresh selection or explicit retry.
       insert into pairs as old("itemIds","userIds","requestedBy","createdAt","updatedAt")
       values(array[least(k,other.id),greatest(k,other.id)],
         case when k<other.id then array[u,other."ownerId"] else array[other."ownerId",u] end,
         requested_by,t,t)
       on conflict("itemIds") do update set
         status='pending',
         accepted=case when old.status='pending' then old.accepted else '{}'::uuid[] end,
         "requestedBy"=case
           when old.status='pending' and old."requestedBy" is not null then old."requestedBy"
           when op='save' and not newly_requested and old."requestedBy" is not null
             and other.id=any(own."wantedItemIds") and k=any(other."wantedItemIds")
             then old."requestedBy"
           else excluded."requestedBy"
         end,
         "createdAt"=case when old.status='pending' then old."createdAt" else t end,
         "updatedAt"=case when old.status='pending' and old."requestedBy" is not null then old."updatedAt" else t end
       where old.status in ('pending','cancelled') or
         (old.status='declined' and (op='request' or newly_requested or old."requestedBy" is null))
       returning id into pair_id;
     end loop;
     if op='request' then
       if pair_id is null then raise exception 'Request unavailable'; end if;
       k:=pair_id;
     end if;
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
 if op in ('save','delete','profile','rate') or (op='accept' and pair.status='confirmed') then
   update public.giftloop_catalog set revision=gen_random_uuid() where id=1;
 end if;
 insert into public.giftloop_updates(id,revision)
 select id,gen_random_uuid() from people where id=u or exists(select from pairs where u=any("userIds") and people.id=any("userIds") or "updatedAt"=t and people.id=any("userIds"))
 on conflict(id) do update set revision=excluded.revision;
 return coalesce(k,u);
end $$;

revoke all on function public.giftloop_act(text,jsonb),public.giftloop_snapshot() from public,anon;
grant execute on function public.giftloop_act(text,jsonb),public.giftloop_snapshot() to authenticated;

commit;
