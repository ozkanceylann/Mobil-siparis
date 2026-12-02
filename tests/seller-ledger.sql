-- Run with a database administrator. All test writes are rolled back.
begin;
grant select on gazi_ledger.entries to authenticated;
do $$
declare
  admin uuid := '9775e1fa-43ea-42d7-8d86-848df4e42fff';
  seller uuid := gen_random_uuid();
  other_seller uuid := gen_random_uuid();
  other_admin uuid;
  remittance text;
  cash text;
  cash_request uuid := gen_random_uuid();
  request uuid := gen_random_uuid();
  day date := (now() at time zone 'Europe/Istanbul')::date;
  claims text;
begin
  insert into auth.users(id,raw_app_meta_data) values
    (seller,'{"role":"seller","seller_phone":"05000000001"}'),
    (other_seller,'{"role":"seller","seller_phone":"05000000002"}');
  select id into other_admin from auth.users where raw_app_meta_data->>'firma'='gazi' and id<>admin limit 1;
  assert other_admin is not null;
  claims := jsonb_build_object('sub',admin,'role','authenticated')::text;
  perform set_config('request.jwt.claims',claims,true);
  set local role authenticated;
  assert jsonb_array_length(public.gazi_cari_statement()->'accounts') >= 2;
  assert not has_table_privilege('gazi_ledger.entries','INSERT');
  perform public.gazi_cari_post(gen_random_uuid(),seller,'opening',500,day);
  perform public.gazi_cari_post(gen_random_uuid(),other_seller,'opening',100,day);
  perform public.gazi_cari_post(gen_random_uuid(),seller,'payout',100,day);
  assert (public.gazi_cari_statement(seller)->>'balance')::numeric = 400;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  remittance := public.gazi_cari_post(request,null,'remittance',450,day);
  assert public.gazi_cari_post(request,null,'remittance',450,day) = remittance;
  assert (public.gazi_cari_statement()->>'balance')::numeric = -50;
  assert jsonb_array_length(public.gazi_cari_statement()->'entries') = 3;
  assert (select count(*) from gazi_ledger.entries) = 3;
  begin
    perform public.gazi_cari_post(request,null,'remittance',451,day);
    raise exception 'Changed retry accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.gazi_cari_statement(other_seller);
    raise exception 'Cross-account read accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.gazi_cari_post(gen_random_uuid(),other_seller,'remittance',1,day);
    raise exception 'Cross-account write accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.gazi_cari_post(gen_random_uuid(),null,'cash',1,day,'Test');
    raise exception 'Seller cash accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.gazi_cari_post(gen_random_uuid(),seller,'adjustment',1,day,null,'Test');
    raise exception 'Seller adjustment accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_admin,'role','authenticated')::text,true);
  assert (select count(*) from gazi_ledger.entries) = 0;
  begin
    perform public.gazi_cari_statement();
    raise exception 'Other Gazi admin accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',claims,true);
  perform public.gazi_cari_post(gen_random_uuid(),seller,'remittance',75,day);
  perform public.gazi_cari_post(gen_random_uuid(),seller,'adjustment',-10,day,null,'Test düzeltme');
  perform public.gazi_cari_post(gen_random_uuid(),seller,'reversal',null,day,null,'Test iptal',remittance::bigint);
  assert (public.gazi_cari_statement(seller)->>'balance')::numeric = 315;
  assert public.gazi_cari_statement(seller)->'entries'->0->>'reverses_id' = remittance;
  begin
    perform public.gazi_cari_post(gen_random_uuid(),seller,'reversal',null,day,null,'Tekrar',remittance::bigint);
    raise exception 'Duplicate reversal accepted';
  exception when invalid_parameter_value then null;
  end;
  cash := public.gazi_cari_post(cash_request,seller,'cash',320,day,'Test müşteri');
  assert public.gazi_cari_post(cash_request,seller,'cash',320,day,'Test müşteri') = cash;
  assert (public.gazi_cari_statement(seller)->>'balance')::numeric = -5;
  assert (public.gazi_cari_statement(seller)->>'credit_total')::numeric = 950;
  assert (public.gazi_cari_statement(seller)->>'debit_total')::numeric = 955;
  assert public.gazi_cari_statement(seller)->'entries'->0->>'customer' = 'Test müşteri';
  reset role;
  set local role anon;
  begin
    perform public.gazi_cari_statement();
    raise exception 'Anonymous read accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
