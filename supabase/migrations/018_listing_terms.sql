begin;
alter table giftloop.items add column terms jsonb not null default '{}' check(jsonb_typeof(terms)='object' and octet_length(terms::text)<=3000);
create function giftloop.fits(a giftloop.items,b giftloop.items) returns boolean language sql stable set search_path=giftloop,pg_temp as $$
 select coalesce((
 (not (a.terms ? 'expires') or (a.terms->>'expires')::bigint>extract(epoch from now())*1000)
 and not coalesce(a.terms->'avoid' ? b.category,false)
 and (not (a.terms ? 'quality') or array_position(array['New','Like new','Excellent','Good','Fair'],b.condition)<=array_position(array['New','Like new','Excellent','Good','Fair'],a.terms->>'quality'))
 and (not (a.terms ? 'minimum') or (b.terms->>'value')::numeric>=(a.terms->>'minimum')::numeric)
 and (not (a.terms ? 'maximum') or (b.terms->>'value')::numeric<=(a.terms->>'maximum')::numeric)
 and (not coalesce((a.terms->>'local')::boolean,false) or lower(trim(regexp_replace(a.terms->>'area','^.*,','')))=lower(trim(regexp_replace(b.terms->>'area','^.*,',''))))
 and (not (a.terms ? 'when' and b.terms ? 'when') or a.terms->>'when'=b.terms->>'when')
 ),false)
$$;
create function giftloop.terms_guard() returns trigger language plpgsql set search_path=giftloop,pg_temp as $$
declare n int:=cardinality(new."itemIds"); valid boolean;
begin
 if new.status not in ('pending','confirmed') then return new;end if;
 if n=cardinality(new."userIds") then
 select count(*)=n and bool_and(fits(a,b)) into valid from generate_series(1,n) k join items a on a.id=new."itemIds"[k] join items b on b.id=new."itemIds"[k%n+1];
 else
 select bool_and(fits(a,b)) into valid from items a,items b where a.id=any(new."itemIds") and b.id=any(new."itemIds") and a."ownerId"<>b."ownerId";
 end if;
 if not coalesce(valid,false) then
 if new.status='pending' and new."requestedBy" is null then return null;end if;
 raise exception 'These offers do not meet the exchange limits';
 end if;
 return new;
end $$;
create trigger check_terms before insert or update of status on giftloop.pairs for each row execute function giftloop.terms_guard();

alter function public.giftloop_publish(jsonb) set schema giftloop;
alter function giftloop.giftloop_publish(jsonb) rename to publish_v12;
create function giftloop.assign_terms() returns trigger language plpgsql set search_path=giftloop,pg_temp as $$
declare t jsonb:=nullif(current_setting('giftloop.terms',true),'')::jsonb;
begin
 if t is not null and new.mystery is null then new.terms=t; end if;
 return new;
end $$;
create trigger assign_terms before insert or update of wants on giftloop.items for each row execute function giftloop.assign_terms();
create function public.giftloop_publish(args jsonb) returns uuid language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare t jsonb:=args->'terms'; k uuid:=(args->>'id')::uuid; result uuid;
begin
 perform pg_advisory_xact_lock(71820340);
 if k is not null and args ? 'revision' and not exists(select from items where id=k and "ownerId"=auth.uid() and revision=(args->>'revision')::int)
 then raise exception 'The listing changed. Open it again.' using errcode='GL409';end if;
 if k is null and args->>'mystery' is null and not is_demo(auth.uid()) and
 (select count(distinct value) from jsonb_array_elements_text(args->'wants'))+
 (select count(distinct value) from jsonb_array_elements_text(args->'wantedItemIds'))<3
 then raise exception 'Choose at least three different wants'; end if;
 if t is not null and (jsonb_typeof(t)<>'object' or
 (t->>'minimum')::numeric>(t->>'maximum')::numeric or (t->>'expires')::bigint<=extract(epoch from now())*1000 or
 (t->>'value')::numeric not between 0 and 1000000 or (t->>'minimum')::numeric<0 or (t->>'maximum')::numeric<0 or
 (t->>'local')::boolean and coalesce(trim(t->>'area'),'')='' or
 t->>'quality' not in ('New','Like new','Excellent','Good','Fair') or t->>'when' not in ('Weekends','Weekdays') or
 exists(select from jsonb_each(t) e where case
 when key in ('minimum','maximum','expires','value') then jsonb_typeof(value)<>'number'
 when key='avoid' then jsonb_typeof(value)<>'array'
 when key='local' then jsonb_typeof(value)<>'boolean'
 when key in ('area','brand','colour','size','quality','when') then jsonb_typeof(value)<>'string' or length(value#>>'{}')>80
 else true end)) then raise exception 'Invalid exchange limits';end if;
 perform set_config('giftloop.terms',coalesce(t::text,''),true);
 result:=publish_v12(args);
 perform set_config('giftloop.terms','',true);
 return result;
end $$;

create function public.giftloop_availability(listing uuid,paused boolean) returns void language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare u uuid:=auth.uid(); i items; t bigint:=floor(extract(epoch from now())*1000);
begin
 perform pg_advisory_xact_lock(71820340);
 select * into i from items where id=listing and "ownerId"=u and mystery is null and status=case when paused then 'active' else 'paused' end;
 if not found then raise exception 'Listing unavailable';end if;
 if paused then
 update pairs set status='cancelled',accepted='{}',"updatedAt"=t where status='pending' and listing=any("itemIds");
 update items set status='paused',revision=revision+1,"updatedAt"=t where id=listing;
 else
 update items set status='active',terms=case when (terms->>'expires')::bigint<=t then terms-'expires' else terms end where id=listing;
 perform public.giftloop_act('save',to_jsonb(i)-'wantedItemIds');
 end if;
 if is_demo(u) then insert into public.giftloop_updates select id,gen_random_uuid() from demo_accounts on conflict(id) do update set revision=excluded.revision;
 else update public.giftloop_catalog set revision=gen_random_uuid() where id=1; end if;
end $$;
revoke all on function giftloop.fits(giftloop.items,giftloop.items),giftloop.terms_guard(),giftloop.assign_terms(),giftloop.publish_v12(jsonb),public.giftloop_publish(jsonb),public.giftloop_availability(uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.giftloop_publish(jsonb),public.giftloop_availability(uuid,boolean) to authenticated;
alter function public.giftloop_snapshot_v2() set schema giftloop;
alter function giftloop.giftloop_snapshot_v2() rename to snapshot_v17;
revoke all on function giftloop.snapshot_v17() from public,anon,authenticated,service_role;
create function public.giftloop_snapshot_v2() returns jsonb language plpgsql volatile security definer set search_path=giftloop,pg_temp as $$
declare t bigint:=floor(extract(epoch from now())*1000); expired uuid[];
begin
 if auth.uid() is null then raise exception 'Sign in first';end if;
 if exists(select from items where status='active' and (terms->>'expires')::bigint<=t and is_demo("ownerId")=is_demo(auth.uid())) then
 perform pg_advisory_xact_lock(71820340);
 with stale as (update items set status='paused',revision=revision+1,"updatedAt"=t
 where status='active' and (terms->>'expires')::bigint<=t and is_demo("ownerId")=is_demo(auth.uid()) returning id)
 select array_agg(id) into expired from stale;
 update pairs set status='cancelled',accepted='{}',"updatedAt"=t where status='pending' and "itemIds" && expired;
 end if;
 return snapshot_v17();
end $$;
revoke all on function public.giftloop_snapshot_v2() from public,anon;
grant execute on function public.giftloop_snapshot_v2() to authenticated;
commit;
