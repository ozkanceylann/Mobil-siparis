-- Gazi Cari: Existing records and amounts are untouched.
-- Add customer receipt/refund with customer names; allow seller depot sales only on their account.
alter table gazi_ledger.entries drop constraint entries_kind_check;
alter table gazi_ledger.entries add constraint entries_kind_check check (
  kind in ('opening','cash','remittance','payout','adjustment','reversal',
    'period_commission','depot_commission','customer_remittance','customer_refund',
    'seller_cash_received','seller_cash_paid')
);
alter table gazi_ledger.entries drop constraint entries_check;
alter table gazi_ledger.entries add constraint entries_check check (
  (kind in ('cash','customer_remittance','customer_refund')) = (customer is not null)
);
alter table gazi_ledger.entries add constraint entries_customer_refund_credit
  check (kind <> 'customer_refund' or delta > 0) not valid;

CREATE OR REPLACE FUNCTION gazi_ledger.post(p_request uuid, p_account uuid, p_kind text, p_amount numeric, p_date date, p_customer text, p_note text, p_reverses bigint)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if v_role = 'seller' and p_kind in ('remittance','customer_remittance','customer_refund') and (p_account is null or p_account = v_actor) then
    v_account := v_actor;
  elsif v_role = 'admin' and p_kind in ('opening','customer_remittance','customer_refund','seller_cash_received','seller_cash_paid','payout','adjustment','reversal') and p_account is not null then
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
     or ((p_kind in ('cash','customer_remittance','customer_refund')) <> (v_customer is not null))
     or ((p_kind = 'reversal') <> (p_reverses is not null))
     or (p_kind in ('adjustment','reversal') and v_note is null) then
    raise exception 'Tarih, müşteri adı veya işlem açıklaması geçersiz.' using errcode = '22023';
  end if;

  if p_kind = 'reversal' then
    if p_amount is not null then raise exception 'İptal tutarı asıl hareketten hesaplanır.' using errcode = '22023'; end if;
    select * into v_original from gazi_ledger.entries
      where id = p_reverses and account_id = v_account and kind <> 'reversal';
    if not found then raise exception 'İptal edilecek hareket bulunamadı.' using errcode = '22023'; end if;
    v_delta := -v_original.delta;
  else
    if p_amount is null or p_amount = 0 or abs(p_amount) >= 1000000000000
       or round(p_amount,2) <> p_amount
       or (p_kind in ('remittance','payout','customer_remittance','customer_refund','seller_cash_received','seller_cash_paid') and p_amount < 0)
       or (p_kind in ('payout','seller_cash_received','seller_cash_paid') and v_role <> 'admin') then
      raise exception 'Sıfırdan farklı, en fazla iki ondalıklı geçerli bir tutar girin.' using errcode = '22023';
    end if;
    v_delta := case when p_kind in ('remittance','payout','seller_cash_paid','customer_remittance') then -p_amount else p_amount end;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_account::text,61202));
  select * into v_existing from gazi_ledger.entries where actor_id = v_actor and request_id = p_request;
  if not found then
    if p_kind = 'opening' and exists (select 1 from gazi_ledger.entries where account_id=v_account and kind='opening') then
      raise exception 'Açılış kaydı zaten var. Farkı düzeltme hareketiyle kaydedin.' using errcode='22023';
    end if;
    if p_kind='reversal' and exists (select 1 from gazi_ledger.entries where reverses_id=p_reverses) then
      raise exception 'Bu hareket zaten iptal edilmiş.' using errcode='22023';
    end if;
    insert into gazi_ledger.entries(account_id,actor_id,request_id,kind,delta,occurred_on,customer,note,reverses_id)
    values(v_account,v_actor,p_request,p_kind,v_delta,p_date,v_customer,v_note,p_reverses)
    on conflict on constraint ledger_request_unique do nothing returning id into v_id;
    if v_id is not null then return v_id::text; end if;
    select * into strict v_existing from gazi_ledger.entries where actor_id=v_actor and request_id=p_request;
  end if;
  if row(v_existing.account_id,v_existing.kind,
      case when v_existing.kind = 'remittance' then -abs(v_existing.delta) else v_existing.delta end,
      v_existing.occurred_on,v_existing.customer,v_existing.note,v_existing.reverses_id)
     is distinct from row(v_account,p_kind,v_delta,p_date,v_customer,v_note,p_reverses) then
    raise exception 'İstek kimliği başka bir işlemde kullanılmış.' using errcode='22023';
  end if;
  return v_existing.id::text;
end;
$function$
;

CREATE OR REPLACE FUNCTION gazi_ledger.post_commission(p_request uuid, p_account uuid, p_kind text, p_date date, p_details jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor uuid := auth.uid();
  v_role text := gazi_ledger.access_role();
  v_account uuid := p_account;
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_start date;
  v_return_start date;
  v_return_end date;
  v_sold integer;
  v_returned integer;
  v_revenue numeric;
  v_sale_range daterange;
  v_return_range daterange;
  v_delta numeric(14,2);
  v_note text;
  v_details jsonb;
  v_existing gazi_ledger.entries%rowtype;
  v_id bigint;
begin
  if v_role = 'seller' then
    if p_kind <> 'depot_commission' or (p_account is not null and p_account <> v_actor) then
      raise exception 'Yalnızca kendi hesabınıza depodan satış girebilirsiniz.' using errcode = '42501';
    end if;
    v_account := v_actor;
  elsif v_role <> 'admin' then
    raise exception 'Komisyon kaydı için yetkiniz yok.' using errcode = '42501';
  end if;
  if p_request is null or v_account is null or p_date is null
     or p_date not between date '1900-01-01' and v_today
     or coalesce(jsonb_typeof(p_details),'') <> 'object'
     or not exists (select 1 from auth.users u where u.id = v_account and u.deleted_at is null
       and u.raw_app_meta_data->>'role' = 'seller'
       and public.seller_normalize_phone(u.raw_app_meta_data->>'seller_phone') is not null) then
    raise exception 'Satışçı hesabı ve işlem bilgilerini kontrol edin.' using errcode = '22023';
  end if;

  if p_kind = 'period_commission' then
    v_start := (p_details->>'start')::date;
    v_sold := (p_details->>'sold')::integer;
    v_returned := (p_details->>'returned')::integer;
    v_return_start := (p_details->>'return_start')::date;
    v_return_end := (p_details->>'return_end')::date;
    if (v_start is not null and v_start not between date '1900-01-01' and p_date)
       or (v_start is null and (v_sold <> 0 or v_returned <= 0 or p_date is distinct from v_return_end))
       or v_sold is null or v_sold not between 0 and 1000000
       or v_returned is null or v_returned not between 0 and 1000000
       or (v_returned > 0 and (v_return_start is null or v_return_end is null
         or v_return_start not between date '1900-01-01' and v_return_end or v_return_end > v_today))
       or (v_returned = 0 and (v_return_start is not null or v_return_end is not null)) then
      raise exception 'Dönem tarihlerini, kova adetlerini ve iade tarih aralığını kontrol edin.' using errcode = '22023';
    end if;
    if v_start is not null then v_sale_range := daterange(v_start,p_date,'[]'); end if;
    if v_returned > 0 then v_return_range := daterange(v_return_start,v_return_end,'[]'); end if;
    v_delta := (v_sold - v_returned) * 60;
    v_details := jsonb_build_object('start',v_start,'end',case when v_start is not null then p_date end,'sold',v_sold,'returned',v_returned,
      'return_start',v_return_start,'return_end',v_return_end,'rate',60);
    if v_start is null then
      v_note := format('%s–%s iade dönemi · %s kova iade × 60 TL',
        to_char(v_return_start,'DD.MM.YYYY'),to_char(v_return_end,'DD.MM.YYYY'),v_returned);
    else
      v_note := format('%s–%s satış dönemi · %s kova satış · %s kova iade%s · %s net kova × 60 TL',
      to_char(v_start,'DD.MM.YYYY'),to_char(p_date,'DD.MM.YYYY'),v_sold,v_returned,
      case when v_return_range is null then '' else format(' (%s–%s)',to_char(v_return_start,'DD.MM.YYYY'),
        to_char(v_return_end,'DD.MM.YYYY')) end,v_sold-v_returned);
    end if;
  elsif p_kind = 'depot_commission' then
    v_revenue := (p_details->>'revenue')::numeric;
    if v_revenue is null or not (v_revenue > 0 and v_revenue < 1000000000000)
       or round(v_revenue,2) <> v_revenue then
      raise exception 'Depodan teslim cirosu pozitif ve en fazla iki ondalıklı olmalı.' using errcode = '22023';
    end if;
    v_delta := round(v_revenue * 0.05,2);
    v_details := jsonb_build_object('revenue',v_revenue,'rate',5);
    v_note := format('Depodan teslim cirosu %s TL · %%5 komisyon',
      replace(to_char(v_revenue,'FM999999999990.00'),'.',','));
  else
    raise exception 'Geçersiz komisyon türü.' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_account::text,61202));
  select * into v_existing from gazi_ledger.entries where actor_id = v_actor and request_id = p_request;
  if not found then
    if p_kind = 'period_commission' and exists (
      select 1 from gazi_ledger.entries e
      where e.account_id = v_account and e.kind = 'period_commission'
        and not exists (select 1 from gazi_ledger.entries r where r.reverses_id=e.id)
        and ((v_sale_range is not null and e.commission->>'start' is not null
          and v_sale_range && daterange((e.commission->>'start')::date,e.occurred_on,'[]'))
          or (v_return_range is not null and e.commission->>'return_start' is not null
            and v_return_range && daterange((e.commission->>'return_start')::date,(e.commission->>'return_end')::date,'[]')))
    ) then
      raise exception 'Satış dönemi veya iade dönemi daha önce kaydedilmiş bir aralıkla çakışıyor. Satış dönemi kaydedildiyse yalnızca iade hareketi ekleyin.' using errcode = '22023';
    end if;
    insert into gazi_ledger.entries(account_id,actor_id,request_id,kind,delta,occurred_on,note,commission)
    values (v_account,v_actor,p_request,p_kind,v_delta,p_date,v_note,v_details)
    on conflict on constraint ledger_request_unique do nothing returning id into v_id;
    if v_id is not null then return v_id::text; end if;
    select * into strict v_existing from gazi_ledger.entries where actor_id=v_actor and request_id=p_request;
  end if;
  if row(v_existing.account_id,v_existing.kind,v_existing.occurred_on,v_existing.commission)
     is distinct from row(v_account,p_kind,p_date,v_details) then
    raise exception 'İstek kimliği başka bir işlemde kullanılmış.' using errcode = '22023';
  end if;
  return v_existing.id::text;
end;
$function$
;
