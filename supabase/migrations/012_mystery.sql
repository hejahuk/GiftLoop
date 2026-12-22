begin;
-- A box has a public shell and a separate private payload. Even legacy
-- snapshots receive only the shell. No surprise photo is an ordinary item file.
alter table giftloop.items add column mystery text check(mystery in ('Under S$10','S$10–24','S$25–49','S$50–99','S$100+'));
create table giftloop.box_contents(
  listing uuid primary key references giftloop.items(id) on delete cascade,
  name text not null check(length(trim(name)) between 1 and 100),
  description text not null check(length(description)<=3000),
  photo text not null unique
);
alter table giftloop.box_contents enable row level security;
revoke all on giftloop.box_contents from public,anon,authenticated,service_role;

create function giftloop.can_see_box(listing_id uuid) returns boolean
language sql stable security definer set search_path=giftloop,pg_temp as $$
 select exists(select from items i where i.id=listing_id and (i."ownerId"=auth.uid() or exists (
   select from pairs p where p.id=i."swapId" and p.status='completed'
   and auth.uid()=any(p."userIds") and same_catalog(p."userIds",auth.uid())
   and i.id=any(p."itemIds"))))
$$;
revoke all on function giftloop.can_see_box(uuid) from public,anon,authenticated,service_role;

create or replace function public.giftloop_snapshot_v2() returns jsonb
language sql stable security definer set search_path=giftloop,pg_temp as $$
 with viewer as (select snapshot(true) as s)
 select jsonb_set(s,'{listings}',coalesce((
   select jsonb_agg(case when b.listing is not null then
     item || jsonb_build_object('name',b.name,'photo',b.photo,'description',b.description)
     else item end order by n)
   from jsonb_array_elements(s->'listings') with ordinality q(item,n)
   left join box_contents b on b.listing=(item->>'id')::uuid and can_see_box(b.listing)
 ),'[]'::jsonb)) from viewer
$$;

-- Keep the existing storage policies, and add one more private path type.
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
        or (split_part(path,'/',2)='mystery' and (
          owner.id=auth.uid() or (not writing and exists(
            select from box_contents b where b.photo=path and can_see_box(b.listing)
          ))
        ))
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

-- Ordinary category discovery scans all active listings. Skip mixed
-- candidates before inserting a conversation. A box always needs a mutually
-- compatible box of equal value, never an exact, bundled or circular offer.
create function giftloop.guard_box_match() returns trigger
language plpgsql set search_path=giftloop,pg_temp as $$
begin
 if exists(select from items where id=any(new."itemIds") and mystery is not null) then
   if cardinality(new."itemIds")<>2 or not exists(
     select from items a,items b where a.id=new."itemIds"[1] and b.id=new."itemIds"[2]
       and a.mystery=b.mystery and a.category=any(b.wants) and b.category=any(a.wants)
   ) then return null; end if;
 end if;
 return new;
end $$;
revoke all on function giftloop.guard_box_match() from public,anon,authenticated,service_role;
create trigger guard_box_match before insert on giftloop.pairs
  for each row execute function giftloop.guard_box_match();

create or replace function public.giftloop_act(op text,args jsonb default '{}') returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare actor uuid:=auth.uid(); k uuid;
begin
  if actor is null then raise exception 'Sign in first'; end if;
  if op in ('bundle','loop','request','save','counter') then
    perform pg_advisory_xact_lock(71820340);
    k:=(args->>'id')::uuid;
    if exists(select from items i where i.mystery is not null and
      (i.id in (k,(args->>'targetId')::uuid,(args->>'offerId')::uuid)
      or i.id=any(array(select jsonb_array_elements_text(args->'itemIds')::uuid))
      or i.id=any(array(select jsonb_array_elements_text(args->'wantedItemIds')::uuid))
      or (op in ('counter','bundle') and exists(select from pairs p where p.id=k and i.id=any(p."itemIds")))))
      then raise exception 'Mystery boxes only swap through automatic matching'; end if;
  end if;
  return giftloop.bundle_action(actor,op,args);
end $$;

create or replace function public.giftloop_publish(args jsonb) returns uuid
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
  actor uuid:=auth.uid(); result uuid; photos text[]; band text:=args->>'mystery';
  k uuid:=(args->>'id')::uuid; cat text:=args->>'category'; wanted text[]; t bigint;
  path text:=args->>'photo'; other items;
  cats constant text[]:=array['Backpack','Bag','Bicycle','Blanket','Blender','Board game','Book','Camera','Camera lens','Camping gear','Charger','Clothing','Coffee maker','Coffee mug','Desk','Desk lamp','E-reader','Earbuds','Fitness gear','Furniture','Game console','Guitar','Headphones','Helmet','Home decor','Jacket','Jewelry','Keyboard','Kitchenware','Laptop','Luggage','Monitor','Mouse','Mug','Musical instrument','Notebook','Outdoor gear','Phone','Phone case','Plant','Power bank','Printer','Projector','Puzzle','Record player','Roller skates','Scooter','Shoes','Skateboard','Smartwatch','Speaker','Sports gear','Stationery','Sunglasses','Tablet','Tools','Toy','Travel bag','Tripod','TV','Umbrella','Video game','Vinyl record','Watch','Water bottle','Webcam','Wireless mouse','Yoga mat'];
begin
  photos:=array(select jsonb_array_elements_text(args->'angles'));
  if actor is null or cardinality(photos)>11 or exists(
    select from unnest(photos) f where f is null or split_part(f,'/',1)<>actor::text
    or f !~ '^[0-9a-f-]+/items/[0-9a-f-]+[.]jpg$'
  ) then raise exception 'Invalid item photos'; end if;
  if band is null then
    result:=public.giftloop_act('save',args);
    update items set angles=photos where id=result and "ownerId"=actor;
    return result;
  end if;
  perform pg_advisory_xact_lock(71820340);
  t:=floor(extract(epoch from clock_timestamp())*1000);
  wanted:=array(select distinct jsonb_array_elements_text(args->'wants'));
  if path is null or split_part(path,'/',1)<>actor::text or path !~ '^[0-9a-f-]+/mystery/[0-9a-f-]+[.]jpg$'
     or cardinality(photos)>0 or jsonb_array_length(args->'wantedItemIds')>0
     or cat is null or not cat=any(cats) or cardinality(wanted)=0 or not wanted <@ cats
  then raise exception 'Choose categories and one private photo for your mystery box'; end if;
  if k is not null then
    if not exists(select from items where id=k and "ownerId"=actor and mystery is not null and status='active')
      then raise exception 'Box unavailable'; end if;
    update pairs set status='cancelled',accepted='{}',"updatedAt"=t where status='pending' and k=any("itemIds");
  else k:=gen_random_uuid(); end if;
  insert into items(id,"ownerId",name,description,condition,category,wants,mystery,photo,"createdAt","updatedAt")
    values(k,actor,'Mystery box · '||cat,'',args->>'condition',cat,wanted,band,'',t,t)
    on conflict(id) do update set name=excluded.name,condition=excluded.condition,category=cat,
      wants=wanted,mystery=band,"updatedAt"=t;
  insert into box_contents(listing,name,description,photo) values(k,args->>'name',args->>'description',path)
    on conflict(listing) do update set name=excluded.name,description=excluded.description,photo=excluded.photo;
  for other in select i.* from items i where i.status='active' and i."ownerId"<>actor
    and i.mystery=band and i.category=any(wanted) and cat=any(i.wants)
    and is_demo(i."ownerId")=is_demo(actor)
  loop
    insert into pairs("itemIds","userIds","createdAt","updatedAt") values(
      array[least(k,other.id),greatest(k,other.id)],
      case when k<other.id then array[actor,other."ownerId"] else array[other."ownerId",actor] end,t,t)
      on conflict("itemIds") do update set status='pending',accepted='{}',"createdAt"=t,"updatedAt"=t;
  end loop;
  if is_demo(actor) then
    insert into public.giftloop_updates(id,revision) select id,gen_random_uuid() from demo_accounts
      on conflict(id) do update set revision=excluded.revision;
  else
    update public.giftloop_catalog set revision=gen_random_uuid() where id=1;
  end if;
  return k;
end $$;
commit;
