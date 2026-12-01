create or replace function gazi_ledger.post_commission(
  p_request uuid, p_account uuid, p_kind text, p_date date, p_details jsonb
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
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
  if gazi_ledger.access_role() is distinct from 'admin' then
    raise exception 'Komisyon kaydı için Özkan yönetici hesabı gerekli.' using errcode = '42501';
  end if;
  if p_request is null or p_account is null or p_date is null
     or p_date not between date '1900-01-01' and v_today
     or coalesce(jsonb_typeof(p_details),'') <> 'object'
     or not exists (select 1 from auth.users u where u.id = p_account and u.deleted_at is null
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

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_account::text,61202));
  select * into v_existing from gazi_ledger.entries where actor_id = v_actor and request_id = p_request;
  if not found then
    if p_kind = 'period_commission' and exists (
      select 1 from gazi_ledger.entries e
      where e.account_id = p_account and e.kind = 'period_commission'
        and not exists (select 1 from gazi_ledger.entries r where r.reverses_id=e.id)
        and ((v_sale_range is not null and e.commission->>'start' is not null
          and v_sale_range && daterange((e.commission->>'start')::date,e.occurred_on,'[]'))
          or (v_return_range is not null and e.commission->>'return_start' is not null
            and v_return_range && daterange((e.commission->>'return_start')::date,(e.commission->>'return_end')::date,'[]')))
    ) then
      raise exception 'Satış dönemi veya iade dönemi daha önce kaydedilmiş bir aralıkla çakışıyor. Satış dönemi kaydedildiyse yalnızca iade hareketi ekleyin.' using errcode = '22023';
    end if;
    insert into gazi_ledger.entries(account_id,actor_id,request_id,kind,delta,occurred_on,note,commission)
    values (p_account,v_actor,p_request,p_kind,v_delta,p_date,v_note,v_details)
    on conflict on constraint ledger_request_unique do nothing returning id into v_id;
    if v_id is not null then return v_id::text; end if;
    select * into strict v_existing from gazi_ledger.entries where actor_id=v_actor and request_id=p_request;
  end if;
  if row(v_existing.account_id,v_existing.kind,v_existing.occurred_on,v_existing.commission)
     is distinct from row(p_account,p_kind,p_date,v_details) then
    raise exception 'İstek kimliği başka bir işlemde kullanılmış.' using errcode = '22023';
  end if;
  return v_existing.id::text;
end;
$$;

