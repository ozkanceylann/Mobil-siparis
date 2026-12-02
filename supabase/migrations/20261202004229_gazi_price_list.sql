create table public.gazi_price_list (
  id integer generated always as identity primary key,
  product text not null check (length(btrim(product)) between 1 and 120),
  price_min numeric(12,2) check (price_min > 0 and price_min <> 'NaN'::numeric),
  price_max numeric(12,2) check (price_max >= price_min and price_max <> 'NaN'::numeric),
  note text not null default '' check (length(note) <= 160),
  published boolean not null default false,
  check (not published or price_min is not null)
);
alter table public.gazi_price_list enable row level security;
revoke all on public.gazi_price_list from public, anon, authenticated;
grant select on public.gazi_price_list to authenticated;
grant insert (product,price_min,price_max,note,published),
      update (product,price_min,price_max,note,published) on public.gazi_price_list to authenticated;
create policy price_list_read on public.gazi_price_list for select to authenticated
  using ((select gazi_ledger.access_role()) = 'admin'
    or (published and (select gazi_ledger.access_role()) = 'seller'));
create policy price_list_insert on public.gazi_price_list for insert to authenticated
  with check ((select gazi_ledger.access_role()) = 'admin');
create policy price_list_update on public.gazi_price_list for update to authenticated
  using ((select gazi_ledger.access_role()) = 'admin')
  with check ((select gazi_ledger.access_role()) = 'admin');

insert into public.gazi_price_list (product,price_min,price_max,note,published) values
('D. Kırma İri',1800,2300,'',false),
('D. Kırma Orta',1600,1800,'',false),
('Izgara İri',2500,2800,'',true),
('Izgara Orta',1600,1800,'',true),
('Biberli İri',2500,2800,'',true),
('Biberli Orta',2000,2500,'',true),
('Portakallı',2000,2500,'',true),
('Limonlu',2000,2500,'',true),
('4. Mevsim',1800,2500,'',false),
('Parçalı',1800,2500,'',false),
('Dilimli Siyah',1400,1600,'6 kg',false),
('Köy Kırma Naturel',1500,2000,'',true),
('Köy Kırma',1500,2000,'',false),
('İslim Çizik',1700,2000,'',true),
('Edremit Çizik',1700,2000,'',true),
('Kokteyl İri',1800,2000,'',true),
('Kuru Sele İri',1800,2200,'',false),
('Kuru Sele İnce',1500,1800,'',true),
('Kalamata',1750,2000,'',true),
('Zeytin Ezmesi',750,1000,'5 kg',true),
('201–230',3000,null,'',true),
('230–260',2500,null,'',true),
('260–290',2200,null,'',true),
('290–320',1730,null,'',false),
('Eko',1100,null,'Tuzlu',true),
('Hiper',1300,null,'Normal tuz',true),
('Az Tuzlu',1500,null,'',true),
('İri Teneke',null,null,'',false);
