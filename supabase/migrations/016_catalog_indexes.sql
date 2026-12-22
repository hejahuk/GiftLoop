begin;
create index if not exists items_active_category on giftloop.items(category,"ownerId") where status='active';
create index if not exists items_owner_status on giftloop.items("ownerId",status);
create index if not exists ratings_by_recipient on giftloop.ratings("toId");
create index if not exists pairs_participants on giftloop.pairs using gin("userIds");
create index if not exists pairs_pending_ids on giftloop.pairs using gin("itemIds") where status='pending';
commit;
