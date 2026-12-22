begin;
-- A fixed HTTPS destination, encrypted per-account credentials and the
-- existing authenticated RPC boundary avoid a second application server.
create extension if not exists http with schema extensions;
create extension if not exists supabase_vault with schema vault;
alter table giftloop.demo_accounts add column password_id uuid;
alter table giftloop.demo_settings
  add column project_origin text check (project_origin ~ '^https://[a-z0-9]{20}[.]supabase[.]co$'),
  add column presenter_digest text check (presenter_digest ~ '^[0-9a-f]{64}$');

create table giftloop.demo_limits (
  scope text primary key,
  started timestamptz not null,
  hits integer not null
);
alter table giftloop.demo_limits enable row level security;
revoke all on giftloop.demo_limits from public,anon,authenticated;
create function giftloop.demo_permit(bucket text, maximum integer) returns boolean
language plpgsql set search_path='' as $$
declare n integer; at_time timestamptz:=clock_timestamp();
begin
  delete from giftloop.demo_limits where started < at_time - interval '5 minutes';
  insert into giftloop.demo_limits as l values(bucket,at_time,1)
    on conflict(scope) do update set
      hits=case when l.started <= at_time-interval '60 seconds' then 1 else l.hits+1 end,
      started=case when l.started <= at_time-interval '60 seconds' then at_time else l.started end
    returning hits into n;
  return n<=maximum;
end $$;

create function giftloop.presenter_valid(code text) returns boolean
language sql stable set search_path='' as $$
  select exists(select from giftloop.demo_settings where id=1
     and length(code) between 20 and 128
     and presenter_digest=encode(sha256(convert_to(code,'UTF8')),'hex'))
$$;

-- On setup, only the presenter can sign in. Afterwards any authenticated
-- guest or existing demo user can switch. The public API key is supplied
-- by the app. The client cannot choose the host, email, password or path.
create function public.giftloop_demo_login(chosen text, project_key text, presenter_code text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  owner_id uuid; secret_id uuid; credential text; endpoint text; enabled boolean;
  response extensions.http_response; result jsonb;
begin
  if auth.uid() is null or not (giftloop.is_demo(auth.uid()) or
        coalesce(auth.jwt()->>'is_anonymous','false')='true') then
    return '{"error":"forbidden"}';
  end if;
  if not giftloop.demo_permit('login:'||auth.uid(),16)
     or not giftloop.demo_permit('logins',48) then return '{"error":"limited"}'; end if;
  select s.project_origin,s.ready into endpoint,enabled from giftloop.demo_settings s where s.id=1;
  if endpoint is null or (not enabled and not giftloop.presenter_valid(presenter_code)) then
    return '{"error":"unavailable"}';
  end if;
  if project_key is null or project_key !~ '^sb_publishable_[A-Za-z0-9_-]{20,100}$'
    then return '{"error":"configuration"}'; end if;
  select d.id,d.password_id into owner_id,secret_id
    from giftloop.demo_accounts d join auth.users u on d.id=u.id
   where d.username=chosen and u.email=d.username||'@giftloop.example'
     and u.email_confirmed_at is not null;
  if owner_id is null or secret_id is null then return '{"error":"invalid_profile"}'; end if;
  begin
    select decrypted_secret into strict credential from vault.decrypted_secrets where id=secret_id;
    -- A synchronous call keeps passwords and grant responses out of queues.
    response:=extensions.http((
      'POST',endpoint||'/auth/v1/token?grant_type=password',
      array[extensions.http_header('apikey',project_key)],
      'application/json',
      jsonb_build_object('email',chosen||'@giftloop.example','password',credential)::text
    )::extensions.http_request);
    if response.status=429 then return '{"error":"limited"}'; end if;
    if response.status<>200 then return '{"error":"sign_in_failed"}'; end if;
    result:=response.content::jsonb;
    if (result#>>'{user,id}') is distinct from owner_id::text or
       result->>'access_token' is null or result->>'refresh_token' is null then
       return '{"error":"identity_mismatch"}';
    end if;
    return jsonb_build_object('uid',owner_id,'access_token',result->>'access_token',
                              'refresh_token',result->>'refresh_token');
  exception when others then
    -- Never echo HTTP configuration, bodies, or Vault errors to clients.
    return '{"error":"auth_unavailable"}';
  end;
end $$;

create function public.giftloop_demo_reset(mode text, presenter_code text, confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare active boolean;
begin
  if not giftloop.is_demo(auth.uid()) or confirmed is not true or
    mode is null or mode not in ('fresh','ready','activate') then return '{"error":"forbidden"}'; end if;
  if not giftloop.demo_permit('reset',8) then return '{"error":"limited"}'; end if;
  if not giftloop.presenter_valid(presenter_code) then return '{"error":"invalid_code"}'; end if;
  perform pg_advisory_xact_lock(71820340);
  select s.ready into active from giftloop.demo_settings s where s.id=1;
  if mode='activate' then
    if active then return '{"ok":true,"already_ready":true}'; end if;
    if (select count(*) from giftloop.demo_accounts d join giftloop.people p on d.id=p.id
        where d.password_id is not null and d.template is not null
         and exists(select from storage.objects where bucket_id='giftloop' and name=p.photo)
         and exists(select from storage.objects where bucket_id='giftloop' and name=d.template->>'photo')) <> 4
    then return '{"error":"missing_assets"}'; end if;
    update giftloop.demo_settings set ready=true where id=1;
    mode:='ready';
  elsif not active then return '{"error":"unavailable"}';
  end if;
  perform giftloop.reset_demo(mode);
  return '{"ok":true}';
end $$;

revoke all on function giftloop.demo_permit(text,integer), giftloop.presenter_valid(text),
  public.giftloop_demo_login(text,text,text),public.giftloop_demo_reset(text,text,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.giftloop_demo_login(text,text,text),
  public.giftloop_demo_reset(text,text,boolean) to authenticated;
commit;
