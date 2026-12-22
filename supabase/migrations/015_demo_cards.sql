begin;
-- The welcome page can select a bundled sample image, never read an
-- uploaded photo, a free-text title, a private wish, or a conversation.
create function public.giftloop_demo_cards() returns jsonb
language sql stable security definer set search_path=giftloop,pg_temp as $$
  select coalesce(jsonb_object_agg(d.username,case
    when i.id is null then 'empty'
    when i.mystery is not null then 'other'
    when i.name=d.template->>'name' and i.category=d.template->>'category' then 'starter'
    when (d.username,i.category,i.name) in (
      ('emma','Guitar','Acoustic Guitar'),
      ('alex','Keyboard','Compact Wireless Keyboard'),
      ('priya','Speaker','JBL Portable Speaker'),
      ('daniel','Watch','White Sport Watch')
    ) then 'next'
    else 'other' end),'{}'::jsonb)
  from demo_accounts d
  left join lateral (
    select id,name,category,mystery from items where "ownerId"=d.id and status='active'
    order by "createdAt" desc,id limit 1
  ) i on true
  where auth.uid() is not null and coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
    and exists (select from demo_settings where id=1 and ready)
$$;
revoke all on function public.giftloop_demo_cards() from public,anon,service_role;
grant execute on function public.giftloop_demo_cards() to authenticated;
commit;
