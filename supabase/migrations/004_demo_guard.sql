begin;

-- Only privileged provisioning code supplies the canonical listing for each
-- identity. No auth secrets or reset PINs belong in these templates.
alter table giftloop.demo_accounts add column template jsonb
  check (jsonb_typeof(template)='object' and not template ? 'id');

-- A shared session can call the Auth API directly. Enforce the restriction in
-- Postgres, even if the client bypasses the app. Sign-in timestamps and Auth
-- housekeeping fields remain writable. Non-demo identities pass straight through.
create function giftloop.guard_demo_user() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  field text;
  previous jsonb;
  proposed jsonb;
begin
  if not giftloop.is_demo(old.id) then
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;
  if tg_op='DELETE' then raise exception 'Demo accounts are managed by GiftLoop'; end if;
  -- Project only protected fields: Auth has additional, generated columns and
  -- their values are not available yet in a BEFORE UPDATE trigger.
  previous:=to_jsonb(old);
  proposed:=to_jsonb(new);
  foreach field in array array[
    'id','instance_id','aud','role','is_super_admin','is_anonymous','is_sso_user',
    'email','email_confirmed_at','email_change','email_change_token_new',
    'email_change_token_current','phone','phone_confirmed_at','phone_change',
    'phone_change_token','encrypted_password','raw_app_meta_data',
    'raw_user_meta_data','deleted_at','banned_until'
  ] loop
    if coalesce(previous->>field,'') is distinct from coalesce(proposed->>field,'') then
      raise exception 'Demo accounts are managed by GiftLoop';
    end if;
  end loop;
  return new;
end $$;

create trigger giftloop_demo_user_guard before update or delete on auth.users
for each row execute function giftloop.guard_demo_user();

create function giftloop.guard_demo_identity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_op='INSERT' then
    if giftloop.is_demo(new.user_id) then
      raise exception 'Demo sign-in methods are fixed';
    end if;
    return new;
  elsif tg_op='DELETE' then
    if giftloop.is_demo(old.user_id) then
      raise exception 'Demo sign-in methods are fixed';
    end if;
    return old;
  end if;
  -- For an existing email identity only allow routine login bookkeeping.
  -- Both directions of a transfer are protected. MFA enrollment is forbidden.
  if giftloop.is_demo(old.user_id) or giftloop.is_demo(new.user_id) then
    if tg_table_name<>'identities' or
       (to_jsonb(old) - array['updated_at','last_sign_in_at','email']) is distinct from
       (to_jsonb(new) - array['updated_at','last_sign_in_at','email']) then
      raise exception 'Demo sign-in methods are fixed';
    end if;
  end if;
  return new;
end $$;

create trigger giftloop_demo_identity_guard before insert or update or delete on auth.identities
for each row execute function giftloop.guard_demo_identity();
create trigger giftloop_demo_factor_guard before insert or update on auth.mfa_factors
for each row execute function giftloop.guard_demo_identity();

-- The Storage bucket still allows INSERT only, never overwrite. A provisioner
-- using the designated demo session may upload just that account's initial avatar.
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
        or (split_part(path,'/',2)='profiles' and (
          not writing or not is_demo(owner.id)
          or (path=owner.photo and exists(select from demo_settings where id=1 and not ready))
        ))
        or (split_part(path,'/',2)='chats' and exists(
          select from pairs p where p.id::text=split_part(path,'/',3)
            and auth.uid()=any(p."userIds") and owner.id=any(p."userIds")
            and is_demo(p."userIds"[1])=is_demo(p."userIds"[2])
            and (not writing or p.status in ('pending','confirmed'))
        ))
      )
  )
$$;

-- Invoked only by a separately authorized presenter operation. Hold the same
-- transaction lock as giftloop.act_as and validate all ownership before deletion.
create function giftloop.reset_demo(mode text) returns void
language plpgsql security definer set search_path=giftloop,pg_temp as $$
declare
  members uuid[];
  owned uuid[];
  swaps uuid[];
  account demo_accounts;
begin
  if mode is null or mode not in ('fresh','ready') then raise exception 'Invalid demo mode'; end if;
  perform pg_advisory_xact_lock(71820340);
  select array_agg(d.id) into members from demo_accounts d join people p using(id);
  if coalesce(cardinality(members),0)<>4 then raise exception 'Demo profiles are incomplete'; end if;
  select array(select id from items where "ownerId"=any(members)) into owned;

  -- Even in the presence of inconsistent legacy data, never remove a genuine
  -- user's offer, match, chat or rating. Treat mixed ownership as a hard error.
  if exists (
    select from pairs p
    where (p."userIds" && members or p."itemIds" && owned)
      and not (p."userIds" <@ members and p."itemIds" <@ owned)
  ) then raise exception 'Mixed demo and member matches'; end if;
  select array(select id from pairs where "userIds" && members) into swaps;
  if exists (
    select from messages where "matchId"=any(swaps) and not "senderId"=any(members)
  ) or exists (
    select from ratings where "matchId"=any(swaps)
      and not ("fromId"=any(members) and "toId"=any(members))
  ) then raise exception 'Mixed demo and member activity'; end if;

  delete from ratings where "matchId"=any(swaps);
  delete from messages where "matchId"=any(swaps);
  delete from pairs where id=any(swaps);
  delete from items where "ownerId"=any(members);
  update people set seen='{}', "notifyMessages"=true, "notifyMatches"=true where id=any(members);

  if mode='ready' then
    for account in select * from demo_accounts order by username loop
      if account.template is null then raise exception 'Missing demo template'; end if;
      perform giftloop.act_as(account.id, 'save', account.template);
    end loop;

    -- Check the engine's result, never synthesize match rows. Any failed
    -- assertion rolls the transaction back, including the previous deletion.
    if (select count(*) from pairs where "userIds" && members)<>2
       or not exists (
         select from pairs where status='pending' and cardinality(accepted)=0
           and "userIds" @> array(select id from demo_accounts where username in ('emma','alex'))
       ) or not exists (
         select from pairs where status='pending' and cardinality(accepted)=0
           and "userIds" @> array(select id from demo_accounts where username in ('priya','daniel'))
       ) then raise exception 'Demo templates did not produce the two expected matches'; end if;
  else
    -- Ready mode already emits updates via the matching engine.
    insert into public.giftloop_updates(id,revision)
    select id,gen_random_uuid() from demo_accounts
    on conflict(id) do update set revision=excluded.revision;
  end if;
end $$;

revoke all on function giftloop.guard_demo_user(), giftloop.guard_demo_identity(),
  giftloop.reset_demo(text) from public, anon, authenticated, service_role;

commit;
