begin;
alter table giftloop.people add column interests text not null default '' check(length(interests)<=200),
 add column meetup text not null default '' check(length(meetup)<=120),
 add column availability text not null default '' check(length(availability)<=100),
 add column blocked uuid[] not null default '{}';

create table giftloop.reports(
 id uuid primary key default gen_random_uuid(), actor uuid not null references giftloop.people on delete cascade,
 subject uuid not null, message_id uuid references giftloop.messages on delete set null,
 reason text not null check(length(trim(reason)) between 3 and 500), filed timestamptz not null default now()
);
alter table giftloop.reports enable row level security;
revoke all on giftloop.reports from public,anon,authenticated,service_role;
create index reports_actor on giftloop.reports(actor,filed);
create function giftloop.blocked_group(members uuid[]) returns boolean language sql stable
set search_path=giftloop,pg_temp as $$
 select exists(select from people where id=any(members) and blocked && members)
$$;
create function giftloop.guard_social() returns trigger language plpgsql set search_path=giftloop,pg_temp as $$
declare members uuid[];
begin
 if tg_table_name='messages' then
 select "userIds" into members from pairs where id=new."matchId";
 if blocked_group(members) then raise exception 'Chat unavailable';end if;
 elsif new.status in ('pending','confirmed') and blocked_group(new."userIds") then
   if new.status='pending' and new."requestedBy" is null then return null; end if;
   raise exception 'This exchange is unavailable';
 end if;
 return new;
end $$;
create trigger block_offers before insert or update of status on giftloop.pairs for each row execute function giftloop.guard_social();
create trigger block_chat before insert on giftloop.messages for each row execute function giftloop.guard_social();

create function public.giftloop_personal(op text,args jsonb) returns void language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare u uuid:=auth.uid(); target uuid:=(args->>'target')::uuid; m uuid:=(args->>'message')::uuid;
begin
 perform pg_advisory_xact_lock(71820340);
 if u is null or is_demo(u) or not exists(select from people where id=u) then raise exception 'Personal account required';end if;
 if op='preferences' then
 update people set interests=trim(args->>'interests'), meetup=trim(args->>'meetup'),availability=trim(args->>'availability') where id=u;
 else
 if target=u or not exists(select from people where id=target and not is_demo(id)) then raise exception 'Member unavailable';end if;
 if op='report' then
 if m is not null and not exists(select from messages msg join pairs p on p.id=msg."matchId" where msg.id=m and msg."senderId"=target and u=any(p."userIds")) then raise exception 'Message unavailable';end if;
 if (select count(*) from reports where actor=u and filed>now()-interval '1 hour')>=10 then raise exception 'Please try later';end if;
 insert into reports(actor,subject,message_id,reason) values(u,target,m,args->>'reason');
 return;
 elsif op='block' then
 update pairs set status='cancelled',accepted='{}',"updatedAt"=floor(extract(epoch from clock_timestamp())*1000) where "userIds" @> array[u,target] and status='pending';
 update people set blocked=array_append(array_remove(blocked,target),target) where id=u;
 elsif op='unblock' then
 update people set blocked=array_remove(blocked,target) where id=u;
 else raise exception 'Invalid action';end if;
 update public.giftloop_catalog set revision=gen_random_uuid() where id=1;
 end if;
 insert into public.giftloop_updates values(u,gen_random_uuid()) on conflict(id) do update set revision=excluded.revision;
end $$;

alter function giftloop.snapshot(boolean) rename to base_snapshot;
create function giftloop.snapshot(include_loops boolean) returns jsonb language sql stable security definer set search_path=giftloop,pg_temp as $$
 with base as (select base_snapshot(include_loops) s),
 hidden as (select p.id::text id from people p where p.id<>auth.uid() and blocked_group(array[p.id,auth.uid()])),
 visible as (select s,coalesce((select jsonb_agg(i) from jsonb_array_elements(s->'listings') i
 where i->>'status'<>'active' or i->>'ownerId' not in(select id from hidden)), '[]') items from base)
 select s || jsonb_build_object('listings',items,'profiles',coalesce((select jsonb_agg(p) from jsonb_array_elements(s->'profiles') p
 where p->>'id' not in(select id from hidden) or exists(select from jsonb_array_elements(s->'matches') m where m->'userIds' ? (p->>'id'))),'[]'),
 'blockedMembers',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name)) from people p join people me on p.id=any(me.blocked) where me.id=auth.uid()),'[]'))
 from visible
$$;
revoke all on function giftloop.snapshot(boolean),giftloop.guard_social(),giftloop.blocked_group(uuid[]),public.giftloop_personal(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_personal(text,jsonb) to authenticated;
commit;
