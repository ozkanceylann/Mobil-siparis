-- Hide both a canceled cari entry and its reversing entry from statements and totals.
-- Audit records remain intact; balances are unchanged.
CREATE OR REPLACE FUNCTION gazi_ledger.statement(p_account uuid, p_before bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role text := gazi_ledger.access_role();
  v_account uuid := p_account;
  v_accounts jsonb;
  v_balance numeric;
  v_debit numeric;
  v_credit numeric;
  v_rows jsonb;
  v_next bigint;
begin
  if v_role = 'seller' and (p_account is null or p_account = auth.uid()) then
    v_account := auth.uid();
  elsif v_role = 'admin' then
    if p_account is null then
      with sellers as (
        select u.id, coalesce(t.display_name, public.seller_normalize_phone(u.raw_app_meta_data->>'seller_phone')) as label
        from auth.users u left join public.gazi_order_takers t
          on t.phone = '90' || substr(public.seller_normalize_phone(u.raw_app_meta_data->>'seller_phone'), 2)
        where u.raw_app_meta_data->>'role' = 'seller' and u.deleted_at is null
          and public.seller_normalize_phone(u.raw_app_meta_data->>'seller_phone') is not null
      ), totals as (select account_id, sum(delta) balance from gazi_ledger.entries group by account_id)
      select coalesce(jsonb_agg(jsonb_build_object('id',coalesce(s.id,t.account_id),
        'label',coalesce(s.label,'Arşiv · ' || t.account_id::text),'balance',coalesce(t.balance,0)::text)
        order by s.label,coalesce(s.id,t.account_id)),'[]'::jsonb)
      into v_accounts from sellers s full join totals t on t.account_id=s.id;
      return jsonb_build_object('admin',true,'accounts',v_accounts);
    end if;
    if not exists (select 1 from auth.users u where u.id=v_account and u.raw_app_meta_data->>'role'='seller')
       and not exists (select 1 from gazi_ledger.entries e where e.account_id=v_account) then
      raise exception 'Satışçı hesabı bulunamadı.' using errcode='22023';
    end if;
  else
    raise exception 'Bu cari hesaba erişim yetkiniz yok.' using errcode='42501';
  end if;

  -- Reversed entries and their originals must have no visible effect on totals.
  -- The historical private audit ledger is kept intact.
  with visible as (
    select e.delta from gazi_ledger.entries e
    where e.account_id=v_account and e.kind <> 'reversal'
      and not exists (select 1 from gazi_ledger.entries r
        where r.reverses_id=e.id and r.account_id=e.account_id)
  )
  select coalesce(sum(delta),0),coalesce(-sum(delta) filter(where delta<0),0),
    coalesce(sum(delta) filter(where delta>0),0)
  into v_balance,v_debit,v_credit from visible;

  with visible as (
    select e.* from gazi_ledger.entries e
    where e.account_id=v_account and e.kind <> 'reversal'
      and not exists (select 1 from gazi_ledger.entries r
        where r.reverses_id=e.id and r.account_id=e.account_id)
  ), balanced as (
    select e.*,sum(e.delta) over(order by e.id rows between unbounded preceding and current row) balance_after
    from visible e
  ), page as (
    select e.*,exists(select 1 from gazi_ledger.entries r where r.reverses_id=e.id) reversed
    from balanced e where p_before is null or e.id<p_before order by e.id desc limit 51
  ), numbered as (select page.*,row_number() over(order by id desc) position from page)
  select coalesce(jsonb_agg(jsonb_build_object('id',id::text,'kind',kind,'delta',delta::text,
    'balance_after',balance_after::text,'date',occurred_on,'customer',customer,'note',note,'reversed',reversed,
    'reverses_id',reverses_id::text,'recorded_at',recorded_at,'actor_id',case when v_role='admin' then actor_id end)
    order by id desc) filter(where position<=50),'[]'::jsonb),
    case when count(*)>50 then min(id) filter(where position<=50) end
  into v_rows,v_next from numbered;
  return jsonb_build_object('admin',v_role='admin','account_id',v_account,'balance',v_balance::text,
    'debit_total',v_debit::text,'credit_total',v_credit::text,'entries',v_rows,'next',v_next::text,
    'has_opening',exists(select 1 from gazi_ledger.entries where account_id=v_account and kind='opening'));
end;
$function$
;
