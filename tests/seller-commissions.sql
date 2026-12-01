begin;
do $$
declare
  admin uuid := '9775e1fa-43ea-42d7-8d86-848df4e42fff';
  seller uuid := gen_random_uuid();
  separate_seller uuid := gen_random_uuid();
  request uuid := gen_random_uuid();
  period_id text;
  depot_id text;
  day date := date '2026-10-15';
  details jsonb := '{"start":"2026-10-01","sold":100,"returned":10,"return_start":"2026-10-01","return_end":"2026-10-15"}';
  result jsonb;
begin
  insert into auth.users(id,raw_app_meta_data) values
    (seller,'{"role":"seller","seller_phone":"05000000001"}'),
    (separate_seller,'{"role":"seller","seller_phone":"05000000002"}');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  set local role authenticated;
  period_id := public.gazi_cari_commission(request,seller,'period_commission',day,details);
  assert public.gazi_cari_commission(request,seller,'period_commission',day,details)=period_id;
  assert (public.gazi_cari_statement(seller)->>'balance')::numeric=5400;
  begin
    perform public.gazi_cari_commission(gen_random_uuid(),seller,'period_commission',day,details);
    raise exception 'Overlapping period accepted';
  exception when invalid_parameter_value then null;
  end;
  depot_id := public.gazi_cari_commission(gen_random_uuid(),seller,'depot_commission',day,'{"revenue":7000}');
  result := public.gazi_cari_statement(seller,null,true);
  assert (result->>'balance')::numeric=5750;
  assert result->'entries'->0->>'kind'='depot_commission';
  assert public.gazi_cari_statement(seller)->'entries'->0->>'kind'='adjustment';
  assert result->'entries'->0->>'delta'='350.00';
  assert result->'entries'->0->>'note' like '%7000,00 TL%';
  assert result->'entries'->1->>'note' like '%10 kova iade (01.10.2026–15.10.2026)%';
  perform public.gazi_cari_commission(gen_random_uuid(),seller,'period_commission',day+10,
    '{"start":"2026-10-16","sold":0,"returned":0}');
  assert (public.gazi_cari_statement(seller)->>'balance')::numeric=5750;
  perform public.gazi_cari_post(gen_random_uuid(),seller,'reversal',null,day,null,'Test',depot_id::bigint);
  assert (public.gazi_cari_statement(seller)->>'balance')::numeric=5400;
  perform public.gazi_cari_commission(gen_random_uuid(),seller,'period_commission',date '2026-11-30',
    '{"start":"2026-11-13","sold":100,"returned":10,"return_start":"2026-11-01","return_end":"2026-11-15"}');
  assert (public.gazi_cari_statement(seller)->>'balance')::numeric=10800;
  perform public.gazi_cari_commission(gen_random_uuid(),separate_seller,'period_commission',date '2026-11-30',
    '{"start":"2026-11-13","sold":100,"returned":0}');
  perform public.gazi_cari_commission(gen_random_uuid(),separate_seller,'period_commission',date '2026-11-15',
    '{"sold":0,"returned":10,"return_start":"2026-11-01","return_end":"2026-11-15"}');
  assert (public.gazi_cari_statement(separate_seller)->>'balance')::numeric=5400;
  begin
    perform public.gazi_cari_commission(gen_random_uuid(),separate_seller,'period_commission',date '2026-11-15',
      '{"sold":0,"returned":10,"return_start":"2026-11-01","return_end":"2026-11-15"}');
    raise exception 'Duplicate return accepted';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  assert (public.gazi_cari_statement()->>'balance')::numeric=10800;
  begin
    perform public.gazi_cari_commission(gen_random_uuid(),seller,'depot_commission',day,'{"revenue":7000}');
    raise exception 'Seller commission accepted';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
