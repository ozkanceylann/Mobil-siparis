-- Run as a database administrator. All test writes are rolled back.
begin;
do $$
declare
  seller uuid := gen_random_uuid();
  manager uuid := '9775e1fa-43ea-42d7-8d86-848df4e42fff';
  affected integer;
  new_id integer;
begin
  insert into auth.users (id, raw_app_meta_data) values (seller,'{"role":"seller","seller_phone":"05000000001"}');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',seller,'role','authenticated')::text,true);
  assert (select count(*) from public.gazi_price_list) > 0;
  assert not exists (select 1 from public.gazi_price_list where not published);
  update public.gazi_price_list set product = 'blocked';
  get diagnostics affected = row_count;
  assert affected = 0;
  begin
    insert into public.gazi_price_list (product, price_min) values ('blocked',1);
    raise exception 'Seller insert accepted';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'role','authenticated')::text,true);
  assert exists (select 1 from public.gazi_price_list where not published);
  insert into public.gazi_price_list (product, price_min) values ('Test',1) returning id into new_id;
  update public.gazi_price_list set published = true, price_max = 2 where id = new_id;
  assert exists (select 1 from public.gazi_price_list where id = new_id and published and price_max=2);
end $$;
rollback;
