-- Administrator-only processed review markers for existing seller cari accounts.
-- Does not alter monetary entries, their balances, or history.
create table if not exists gazi_ledger.cari_reviews (
 account_id uuid primary key,
 reviewed_up_to bigint not null check (reviewed_up_to >= 0),
 reviewed_at timestamptz not null default now(),
 reviewed_by uuid not null
);
alter table gazi_ledger.cari_reviews enable row level security;
revoke all on gazi_ledger.cari_reviews from public, anon, authenticated;

create or replace function gazi_ledger.cari_review_list()
returns jsonb language plpgsql stable security definer set search_path = ''
as $func$
declare
 v_reviews jsonb;
begin
 if gazi_ledger.access_role() is distinct from 'admin' then
   raise exception 'Cari kontrol işareti yalnızca yöneticiye açıktır.' using errcode='42501';
 end if;
 with seller_ids as (
    select u.id as account_id from auth.users u
    where u.deleted_at is null
      and u.raw_app_meta_data->>'role'='seller'
      and public.seller_normalize_phone(u.raw_app_meta_data->>'seller_phone') is not null
    union
    select distinct e.account_id from gazi_ledger.entries e
 ), latest as (
    select e.account_id, max(e.id) as latest_id
    from gazi_ledger.entries e
    where e.kind <> 'reversal'
      and not exists (
        select 1 from gazi_ledger.entries r
        where r.account_id=e.account_id and r.reverses_id=e.id
      )
    group by e.account_id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
   'account_id',s.account_id::text,
   'latest_id',coalesce(l.latest_id,0)::text,
   'processed',coalesce(c.reviewed_up_to=coalesce(l.latest_id,0),false),
   'processed_at',case when c.reviewed_up_to=coalesce(l.latest_id,0) then c.reviewed_at end
 ) order by s.account_id),'[]'::jsonb)
 into v_reviews
 from seller_ids s
 left join latest l on l.account_id=s.account_id
 left join gazi_ledger.cari_reviews c on c.account_id=s.account_id;
 return v_reviews;
end
$func$;

create or replace function gazi_ledger.cari_review_set(
 p_account uuid,p_seen_latest bigint,p_processed boolean
) returns jsonb language plpgsql security definer set search_path = ''
as $func$
declare
 v_actor uuid := auth.uid();
 v_latest bigint;
 v_processed boolean;
 v_at timestamptz;
begin
 if gazi_ledger.access_role() is distinct from 'admin' then
    raise exception 'Cari kontrol işlemi yalnızca yöneticiye açıktır.' using errcode='42501';
 end if;
 if p_account is null or p_seen_latest is null or p_seen_latest<0 or p_processed is null then
    raise exception 'Cari kontrol parametreleri eksik.' using errcode='22023';
 end if;
 if not exists (
   select 1 from auth.users u where u.id=p_account and u.deleted_at is null
      and u.raw_app_meta_data->>'role'='seller'
      and public.seller_normalize_phone(u.raw_app_meta_data->>'seller_phone') is not null
 ) and not exists(select 1 from gazi_ledger.entries e where e.account_id=p_account) then
    raise exception 'Satışçı cari hesabı bulunamadı.' using errcode='22023';
 end if;
 -- Shares ledger's account lock; a new movement cannot silently become marked unseen.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_account::text,61202));
 select coalesce(max(e.id),0) into v_latest
 from gazi_ledger.entries e
 where e.account_id=p_account and e.kind <> 'reversal'
   and not exists(select 1 from gazi_ledger.entries r
     where r.account_id=e.account_id and r.reverses_id=e.id);
 if p_seen_latest > v_latest then
   raise exception 'Cari hareket listesi güncellendi, tekrar açıp kontrol edin.' using errcode='22023';
 end if;
 if p_processed then
   insert into gazi_ledger.cari_reviews(account_id,reviewed_up_to,reviewed_at,reviewed_by)
   values(p_account,p_seen_latest,now(),v_actor)
   on conflict (account_id) do update set
     reviewed_up_to=excluded.reviewed_up_to,
     reviewed_at=excluded.reviewed_at,
     reviewed_by=excluded.reviewed_by;
 else
   delete from gazi_ledger.cari_reviews where account_id=p_account;
 end if;
 select reviewed_up_to=v_latest,reviewed_at
 into v_processed,v_at from gazi_ledger.cari_reviews where account_id=p_account;
 return jsonb_build_object(
   'account_id',p_account::text,
   'latest_id',v_latest::text,
   'processed',coalesce(v_processed,false),
   'processed_at',case when coalesce(v_processed,false) then v_at end
 );
end
$func$;

create or replace function public.gazi_cari_review_list()
returns jsonb language sql stable security invoker set search_path=''
as $func$ select gazi_ledger.cari_review_list(); $func$;

create or replace function public.gazi_cari_review_set(
 p_account uuid,p_seen_latest bigint,p_processed boolean
) returns jsonb language sql security invoker set search_path=''
as $func$ select gazi_ledger.cari_review_set(p_account,p_seen_latest,p_processed); $func$;

revoke all on function gazi_ledger.cari_review_list(),
 gazi_ledger.cari_review_set(uuid,bigint,boolean),
 public.gazi_cari_review_list(),
 public.gazi_cari_review_set(uuid,bigint,boolean)
 from public, anon, authenticated;
grant execute on function gazi_ledger.cari_review_list(),
 gazi_ledger.cari_review_set(uuid,bigint,boolean),
 public.gazi_cari_review_list(),
 public.gazi_cari_review_set(uuid,bigint,boolean)
 to authenticated;
