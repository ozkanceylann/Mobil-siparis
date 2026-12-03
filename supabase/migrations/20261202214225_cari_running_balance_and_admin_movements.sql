alter table gazi_ledger.entries drop constraint entries_kind_check;
alter table gazi_ledger.entries add constraint entries_kind_check check
  (kind in ('opening','cash','remittance','payout','adjustment','reversal',
    'period_commission','depot_commission','customer_remittance','seller_cash'));
alter table gazi_ledger.entries add constraint entries_customer_remittance_credit
  check (kind <> 'customer_remittance' or delta > 0) not valid;

create or replace function gazi_ledger.post(
  p_request uuid, p_account uuid, p_kind text, p_amount numeric, p_date date,
  p_customer text, p_note text, p_reverses bigint
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_role text := gazi_ledger.access_role();
  v_account uuid := p_account;
  v_delta numeric(14,2);
  v_customer text := nullif(btrim(p_customer),'');
  v_note text := nullif(btrim(p_note),'');
  v_existing gazi_ledger.entries%rowtype;
  v_original gazi_ledger.entries%rowtype;
  v_id bigint;
begin
  if v_role = 'seller' and p_kind = 'remittance' and (p_account is null or p_account = v_actor) then
    v_account := v_actor;
  elsif v_role = 'admin' and p_kind in ('opening','customer_remittance','seller_cash','payout','adjustment','reversal') and p_account is not null then
    if not exists (select 1 from auth.users u where u.id = p_account and u.raw_app_meta_data->>'role' = 'seller'
      and u.deleted_at is null and public.seller_normalize_phone(u.raw_app_meta_data->>'seller_phone') is not null)
      and not exists (select 1 from gazi_ledger.entries e where e.account_id = p_account) then
      raise exception 'Satışçı hesabı bulunamadı.' using errcode = '22023';
    end if;
  else
    raise exception 'Bu cari hareket için yetkiniz yok.' using errcode = '42501';
  end if;

  if p_request is null or p_date is null or p_date < date '1900-01-01'
     or p_date > (now() at time zone 'Europe/Istanbul')::date
     or length(v_customer) > 160 or length(v_note) > 500
     or ((p_kind = 'cash') <> (v_customer is not null))
     or ((p_kind = 'reversal') <> (p_reverses is not null))
     or (p_kind in ('adjustment','reversal') and v_note is null) then
    raise exception 'Tarih, müşteri adı veya işlem açıklaması geçersiz.' using errcode = '22023';
  end if;

  if p_kind = 'reversal' then
    if p_amount is not null then
      raise exception 'İptal tutarı asıl hareketten hesaplanır.' using errcode = '22023';
    end if;
    select * into v_original from gazi_ledger.entries
      where id = p_reverses and account_id = v_account and kind <> 'reversal';
    if not found then
      raise exception 'İptal edilecek hareket bulunamadı.' using errcode = '22023';
    end if;
    v_delta := -v_original.delta;
  else
    if p_amount is null or p_amount = 0 or abs(p_amount) >= 1000000000000
       or round(p_amount,2) <> p_amount
       or (p_kind in ('remittance','payout','customer_remittance') and p_amount < 0)
       or (p_kind in ('payout','customer_remittance') and v_role <> 'admin') then
      raise exception 'Sıfırdan farklı, en fazla iki ondalıklı geçerli bir tutar girin.' using errcode = '22023';
    end if;
    v_delta := case when p_kind in ('remittance','payout') then -p_amount else p_amount end;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_account::text, 61202));
  select * into v_existing from gazi_ledger.entries where actor_id = v_actor and request_id = p_request;
  if not found then
    if p_kind = 'opening' and exists (select 1 from gazi_ledger.entries where account_id = v_account and kind = 'opening') then
      raise exception 'Açılış kaydı zaten var. Farkı düzeltme hareketiyle kaydedin.' using errcode = '22023';
    end if;
    if p_kind = 'reversal' and exists (select 1 from gazi_ledger.entries where reverses_id = p_reverses) then
      raise exception 'Bu hareket zaten iptal edilmiş.' using errcode = '22023';
    end if;
    insert into gazi_ledger.entries (account_id,actor_id,request_id,kind,delta,occurred_on,customer,note,reverses_id)
    values (v_account,v_actor,p_request,p_kind,v_delta,p_date,v_customer,v_note,p_reverses)
    on conflict on constraint ledger_request_unique do nothing returning id into v_id;
    if v_id is not null then return v_id::text; end if;
    select * into strict v_existing from gazi_ledger.entries where actor_id = v_actor and request_id = p_request;
  end if;
  if row(v_existing.account_id,v_existing.kind,
      case when v_existing.kind in ('remittance','payout') then -abs(v_existing.delta) else v_existing.delta end,
      v_existing.occurred_on,v_existing.customer,v_existing.note,v_existing.reverses_id)
     is distinct from row(v_account,p_kind,v_delta,p_date,v_customer,v_note,p_reverses) then
    raise exception 'İstek kimliği başka bir işlemde kullanılmış.' using errcode = '22023';
  end if;
  return v_existing.id::text;
end;
$$;

create or replace function gazi_ledger.statement(p_account uuid, p_before bigint)
 returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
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

  select coalesce(sum(delta),0),coalesce(-sum(delta) filter(where delta<0),0),
    coalesce(sum(delta) filter(where delta>0),0)
  into v_balance,v_debit,v_credit from gazi_ledger.entries where account_id=v_account;

  with balanced as (
    select e.*,sum(e.delta) over(order by e.id rows between unbounded preceding and current row) balance_after
    from gazi_ledger.entries e where e.account_id=v_account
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
$function$;
