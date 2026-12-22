begin;
alter table giftloop.pairs add column receipts uuid[] not null default '{}',
 add column arrived uuid[] not null default '{}',add column meeting jsonb,
 add column disputed boolean not null default false,add column verified uuid[] not null default '{}';
create table giftloop.exchange_codes(
 trade uuid references giftloop.pairs on delete cascade, issuer uuid references giftloop.people on delete cascade,
 code text not null, expires_at timestamptz not null, primary key(trade,issuer)
);
alter table giftloop.exchange_codes enable row level security;
revoke all on giftloop.exchange_codes from public,anon,authenticated,service_role;
create function giftloop.protect_completion() returns trigger language plpgsql set search_path=giftloop,pg_temp as $$
begin
 if new.status='completed' and old.status<>'completed' and
 (old.status<>'confirmed' or old.disputed or not old.receipts @> old."userIds") then raise exception 'Missing handovers';end if;
 if new.status='pending' and old.status<>'pending' then
 new.receipts:='{}';new.arrived:='{}';new.meeting:=null;new.verified:='{}';new.disputed:=false;
 delete from exchange_codes where trade=old.id;
 end if;
 return new;
end $$;
create trigger protect_completion before update of status on giftloop.pairs for each row execute function giftloop.protect_completion();

create function public.giftloop_meet(op text,args jsonb) returns text language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare u uuid:=auth.uid();m pairs; k uuid:=(args->>'id')::uuid; t bigint; code_value text; supplier uuid; changed boolean:=false; list uuid[];
begin
 perform pg_advisory_xact_lock(71820340);
 t:=floor(extract(epoch from clock_timestamp())*1000);
 select * into m from pairs where id=k and u=any("userIds") and same_catalog("userIds",u) and status='confirmed';
 if not found or m.disputed or m.revision<>coalesce((args->>'revision')::int,1) then raise exception 'Exchange unavailable or changed';end if;
 if op='schedule' and cardinality(m.receipts)=0 and cardinality(m.arrived)=0 then
 if coalesce(length(trim(args->>'place')),0) not between 2 and 120 or coalesce((args->>'time')::bigint,0)<=t then raise exception 'Choose a public place and a future time';end if;
 update pairs set meeting=jsonb_build_object('place',trim(args->>'place'),'time',(args->>'time')::bigint),"updatedAt"=t where id=k;
 elsif op='arrive' then
 update pairs set arrived=array_append(array_remove(arrived,u),u),"updatedAt"=t where id=k;
 elsif op='code' then
 code_value:=left(replace(gen_random_uuid()::text,'-',''),12);
 insert into exchange_codes values(k,u,code_value,clock_timestamp()+interval '5 minutes')
 on conflict(trade,issuer) do update set code=excluded.code,expires_at=excluded.expires_at;
 return code_value;
 elsif op='verify' then
 supplier:=m."userIds"[array_position(m."userIds",u)%cardinality(m."userIds")+1];
 delete from exchange_codes where trade=k and issuer=supplier and expires_at>clock_timestamp() and code=lower(trim(args->>'code'));
 if not found then raise exception 'Incorrect or expired exchange code';end if;
 update pairs set verified=array_append(array_remove(verified,u),u),"updatedAt"=t where id=k;
 elsif op='cancel' and cardinality(m.receipts)=0 then
 update pairs set status='cancelled',accepted='{}',"updatedAt"=t where id=k;
 update items set status='active',"swapId"=null,revision=revision+1,"updatedAt"=t where "swapId"=k and status='reserved';
 changed:=true;
 elsif op='dispute' then
 if coalesce(length(trim(args->>'reason')),0) not between 3 and 500 then raise exception 'Describe the problem';end if;
 update pairs set disputed=true,"updatedAt"=t where id=k;
 insert into reports(actor,subject,reason) values(u,m."userIds"[array_position(m."userIds",u)%cardinality(m."userIds")+1],args->>'reason');
 elsif op='receipt' then
 list:=array(select jsonb_array_elements_text(args->'items')::uuid);
 if list<>m."itemIds" then raise exception 'Check every item before confirming';end if;
 update pairs set receipts=array_append(array_remove(receipts,u),u),"updatedAt"=t where id=k returning * into m;
 if m.receipts @> m."userIds" then
 perform giftloop.act_as(u,'complete',jsonb_build_object('id',k));
 changed:=true;
 end if;
 else raise exception 'Action unavailable';end if;
 if changed or op='dispute' then delete from exchange_codes where trade=k;end if;
 perform signal(m."userIds",changed);
 return case when op='receipt' and changed then 'completed' else 'recorded' end;
end $$;
revoke all on function giftloop.protect_completion(),public.giftloop_meet(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_meet(text,jsonb) to authenticated;
commit;
