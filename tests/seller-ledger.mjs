import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {chromium} from 'playwright';

const mime = {'.html':'text/html','.js':'text/javascript','.css':'text/css'};
const server = createServer(async (req,res) => {
 try {
  const url = new URL(req.url,'http://localhost');
  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (!/^(?:assets\/)?[a-z0-9._-]+$/i.test(file) || file === '.' || file === '..') throw new Error('Invalid path');
  const body = await readFile(new URL('../'+file,import.meta.url));
  res.setHeader('Content-Type',mime[extname(file)] || 'application/octet-stream');
  res.end(body);
 } catch {
  res.writeHead(404).end();
 }
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
let browser;
try {
 browser = await chromium.launch({executablePath:process.env.BROWSER_PATH || undefined,headless:true,args:['--no-sandbox']});
 for (const admin of [false,true]) {
  const context = await browser.newContext({viewport:{width:320,height:740},serviceWorkers:'block'});
  const page = await context.newPage();
  const errors = [];
  const requests = [];
  const reviewRequests = [];
  const reviewed = new Set();
  const seller = '00000000-0000-4000-8000-000000000001';
  const user = {id:admin?'9775e1fa-43ea-42d7-8d86-848df4e42fff':seller, email:'test@example.com',
   app_metadata:admin?{firma:'gazi'}:{role:'seller',firma:'seller',seller_phone:'05079970697'},
   user_metadata:{},aud:'authenticated'};
  const token = ['{"alg":"HS256"}',JSON.stringify({sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600})]
   .map(value => Buffer.from(value).toString('base64url')).join('.')+'.test';
  const orders = {orders:[],total:0,counts:{}};
  const label = '<Satışçı>';
  const entries = [];
  let dropResponse = true;
  let balance = 0;
  page.on('pageerror',error => errors.push(error.message));
  await page.route('https://jarsxtpqzqzhlshpmgot.supabase.co/**',async route => {
   const path = new URL(route.request().url()).pathname;
   const body = route.request().postDataJSON();
   let data = [];
   if (path.endsWith('/token')) data = {access_token:token,refresh_token:'test',expires_in:3600,token_type:'bearer',user};
   if (path.endsWith('/user')) data = user;
   if (path.endsWith('/gazi_price_list')) {
    assert.equal(route.request().method(),'GET');
    assert.equal(new URL(route.request().url()).searchParams.get('published'),'eq.true');
    data = [{product:'Kalamata',price_min:1750,price_max:2000,note:'5 kg'}];
   }
   if (path.endsWith('_orders')) data = orders;
   if (path.endsWith('/gazi_cari_statement')) {
    data = admin && !body.p_account ? {admin,accounts:[{id:seller,label,balance:String(balance)}]} :
     {admin,account_id:seller,balance:String(balance),entries:entries.map(e=>({...e,processed:admin&&reviewed.has(e.id)})),next:null,
      credit_total:entries.reduce((total,row)=>total+Math.max(Number(row.delta),0),0),
      debit_total:entries.reduce((total,row)=>total+Math.max(-Number(row.delta),0),0)};
   }
   if (path.endsWith('/gazi_cari_entry_review_set')) {
    assert.equal(admin,true,'Only admin can mark individual entries');
    const id = String(body.p_entry_id);
    const record = entries.find(e=>e.id===id && e.kind!=='reversal' && !e.reversed);
    assert.ok(record,'Entry must exist and be active');
    reviewRequests.push(body);
    if (body.p_processed) reviewed.add(id);
    else reviewed.delete(id);
    data = {entry_id:id,processed:reviewed.has(id)};
   }
   if (path.endsWith('/gazi_cari_post')) {
    requests.push(body);
    if (!admin && dropResponse) {
     dropResponse = false;
     return route.abort();
    }
    const delta = {remittance:-body.p_amount,payout:-body.p_amount,seller_cash_paid:-body.p_amount,customer_remittance:-body.p_amount,
     reversal:-Number(entries[0]?.delta)}[body.p_kind] ?? Number(body.p_amount);
    balance += delta;
    if (body.p_reverses) entries[0].reversed = true;
    data = String(entries.length+1);
    entries.unshift({id:data,kind:body.p_kind,delta:String(delta),balance_after:String(balance),date:body.p_date,
     customer:body.p_customer,note:body.p_note,reverses_id:body.p_reverses});
   }
   if (path.endsWith('/gazi_cari_commission')) {
    requests.push(body);
    const details = body.p_details;
    const period = body.p_kind === 'period_commission';
    const delta = period ? (details.sold-details.returned)*60 : Number(details.revenue)*0.05;
    balance += delta;
    data = String(entries.length+1);
    entries.unshift({id:data,kind:body.p_kind,delta:String(delta),balance_after:String(balance),date:body.p_date,
     note:period?(details.start?'100 kova satış · 10 kova iade':'5 kova iade × 60 TL'):`Depodan teslim cirosu ${Number(details.revenue).toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2})} TL · %5 komisyon`});
   }
   await route.fulfill({json:data});
  });
  await page.goto('http://127.0.0.1:'+server.address().port);
  if (admin) await page.locator('[data-action="login-mode"]').click();
  await page.locator('#username').fill(admin?'test@example.com':'05079970697');
  await page.locator('#password').fill('Test123!');
  await page.locator('#login-form .primary').click();
  const priceButton = page.getByRole('button',{name:'Fiyat listemiz',exact:true});
  await page.waitForFunction(() => {
   const price = document.querySelector('[data-action="price-list"]')?.getBoundingClientRect();
   const order = document.querySelector('[data-action="new-order"]')?.getBoundingClientRect();
   return price?.width > 0 && order?.width > 0 && price.right <= order.left && Math.abs(price.y-order.y) <= 2;
  });
  await priceButton.click();
  await page.getByText('Kalamata',{exact:true}).waitFor();
  await page.getByText(/Üst fiyat 1 kova, alt fiyat 10 kova/).waitFor();
  assert.equal(await page.locator('#price-list-content input, #price-list-content select').count(),0);
  await page.locator('#sheet [data-action="close-sheet"]').click();
  await page.locator('[data-tab="account"]').click();
  await page.getByRole('button',{name:'Cari hesap',exact:true}).click();
  if (admin) {
   await page.locator('.cari-account').waitFor();
   assert.equal(await page.locator('[data-cari-review], [data-cari-entry-review]').count(),0);
   await page.locator('.cari-account').click();
   await page.getByRole('heading',{name:label,exact:true}).waitFor();
   await page.getByLabel('Hareket türü').selectOption('payout');
   await page.getByText('İşletmenin satışçıya yaptığı ödeme bakiyeyi azaltır.').waitFor();
   await page.getByLabel('Hareket türü').selectOption('customer_transaction');
   await page.getByText('Müşteriden alınan tutar bakiyeyi azaltır.').waitFor();
   await page.locator('select[name="customer_direction"]').selectOption('sent');
   await page.getByText('Müşteriye gönderilen para iadesi bakiyeyi artırır.').waitFor();
   await page.getByLabel('Müşteri adı soyadı').fill('İade Test Müşterisi');
   assert.equal(await page.locator('select[name="kind"] option[value="cash"], select[name="kind"] option[value="opening"], select[name="kind"] option[value="adjustment"]').count(),0);
  } else {
   await page.getByRole('heading',{name:'Cari hareket ekle'}).waitFor();
   assert.equal(await page.locator('[data-cari-review], [data-cari-entry-review]').count(),0);
   assert.equal(await page.getByLabel('Hareket türü').count(),1);
   assert.equal(await page.getByLabel('Müşteri adı soyadı').count(),1);
   await page.getByLabel('Müşteri adı soyadı').fill('Ahmet Test');
   await page.getByLabel('Açıklama (isteğe bağlı)').fill('<Test Havale>');
   await page.getByLabel('Tutar (TL)').fill('0');
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText(/Geçerli bir tutar girin/).waitFor();
   assert.equal(requests.length,0);
  }
  await page.getByLabel('Tutar (TL)').fill('100,25');
  await page.getByRole('button',{name:'Kaydet',exact:true}).click();
  if (admin) {
   await page.getByText('Satışçıya borcumuz var').waitFor();
   assert.equal(requests[0].p_account,seller);
   const marked = page.locator('[data-cari-entry-review="1"]');
   await marked.waitFor();
   assert.equal(await marked.getAttribute('aria-pressed'),'false');
   await marked.click();
   await page.locator('[data-cari-entry-review="1"][aria-pressed="true"]').waitFor();
   assert.equal(String(reviewRequests[0].p_entry_id),'1');
   assert.equal(reviewRequests[0].p_processed,true);
   await page.locator('#cari-back').click();
   assert.equal(await page.locator('[data-cari-review], [data-cari-entry-review]').count(),0);
   await page.locator('.cari-account').click();
   await page.locator('[data-cari-entry-review="1"][aria-pressed="true"]').waitFor();
   await page.locator('[data-cari-entry-review="1"]').click();
   await page.locator('[data-cari-entry-review="1"][aria-pressed="false"]').waitFor();
   assert.equal(reviewRequests[1].p_processed,false);
   await page.getByRole('button',{name:'Hareketi iptal et',exact:true}).click();
   await page.getByLabel('İşlem nedeni').fill('Yanlış kayıt');
   await page.getByRole('button',{name:'İptali kaydet'}).click();
   await page.getByText('Borcun veya alacağın yok').waitFor();
   assert.equal(requests[1].p_reverses,'1');
   assert.equal(requests[1].p_amount,null);
   await page.getByLabel('Hareket türü').selectOption('period_commission');
   await page.getByLabel('İade başlangıç tarihi').fill('2026-11-01');
   await page.getByLabel('İade bitiş tarihi').fill('2026-11-15');
   await page.getByLabel('Satış dönemi başlangıcı').fill('2026-11-13');
   await page.getByLabel('Satış dönemi bitişi').fill('2026-11-30');
   await page.getByLabel('Satılan kova').fill('100');
   await page.getByLabel('İade edilen kova').fill('10');
   await page.getByText(/Net komisyon:.*5\.400/).waitFor();
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('100 kova satış · 10 kova iade').waitFor();
   assert.equal(requests[2].p_details.return_end,'2026-11-15');
   assert.equal(requests[2].p_date,'2026-11-30');
   await page.getByLabel('Hareket türü').selectOption('depot_commission');
   await page.getByLabel('Depodan teslim cirosu (TL)').fill('7000');
   await page.getByText(/Komisyon:.*350/).waitFor();
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('Depodan teslim cirosu 7.000,00 TL · %5 komisyon').waitFor();
   assert.equal(requests[3].p_details.revenue,'7000');
   await page.getByLabel('Hareket türü').selectOption('return_commission');
   assert.equal(await page.getByLabel('Satış dönemi başlangıcı').isVisible(),false);
   await page.getByLabel('İade başlangıç tarihi').fill('2026-11-16');
   await page.getByLabel('İade bitiş tarihi').fill('2026-11-17');
   await page.getByLabel('İade edilen kova').fill('5');
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('5 kova iade × 60 TL').waitFor();
   assert.equal(requests[4].p_date,'2026-11-17');
   assert.deepEqual(requests[4].p_details,{start:null,sold:0,returned:5,return_start:'2026-11-16',return_end:'2026-11-17'});
   await page.getByLabel('Hareket türü').selectOption('customer_transaction');
   await page.locator('select[name="customer_direction"]').selectOption('received');
   await page.getByLabel('Müşteri adı soyadı').fill('EFT Test Müşterisi');
   await page.getByLabel('Tutar (TL)').fill('1300');
   await page.getByLabel('Açıklama (isteğe bağlı)').fill('Örnek müşteri EFT');
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('Kalan bakiye: ₺4.150,00').waitFor();
   await page.getByText('₺5.450,00 − ₺1.300,00 = ₺4.150,00',{exact:true}).waitFor();
   await page.getByLabel('Hareket türü').selectOption('seller_cash');
   await page.locator('select[name="cash_direction"]').selectOption('received');
   await page.getByLabel('Tutar (TL)').fill('200');
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('Satışçıdan Elden Alınan',{exact:true}).waitFor();
   await page.getByText('Kalan bakiye: ₺4.350,00').waitFor();
   assert.equal(requests[6].p_kind,'seller_cash_received');
   await page.getByLabel('Hareket türü').selectOption('seller_cash');
   await page.locator('select[name="cash_direction"]').selectOption('paid');
   await page.getByLabel('Tutar (TL)').fill('100');
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('Satışçıya Elden Verilen',{exact:true}).waitFor();
   await page.getByText('Kalan bakiye: ₺4.250,00').waitFor();
   assert.equal(requests[7].p_kind,'seller_cash_paid');
   await page.getByText(/Toplam alacak.*Toplam borç/).waitFor();
   assert.equal(requests[5].p_note,'Örnek müşteri EFT');
   await page.getByText('Örnek müşteri EFT',{exact:true}).waitFor();
   const reviewButtons = page.locator('#cari-history [data-cari-entry-review]');
   assert.ok(await reviewButtons.count() >= 2);
   await reviewButtons.first().click();
   await page.locator('#cari-history [data-cari-entry-review][aria-pressed="true"]').first().waitFor();
   assert.equal(await reviewButtons.nth(1).getAttribute('aria-pressed'),'false');
   const savedReviewId = await reviewButtons.first().getAttribute('data-cari-entry-review');
   await page.locator('#cari-back').click();
   assert.equal(await page.locator('[data-cari-entry-review], [data-cari-review]').count(),0);
   await page.locator('.cari-account').click();
   await page.locator('[data-cari-entry-review="'+savedReviewId+'"][aria-pressed="true"]').waitFor();
  } else {
   await page.getByText(/Bağlantıyı kontrol edip tekrar deneyin/).waitFor();
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('Borcun var').waitFor();
   await page.getByText('<Test Havale>',{exact:true}).waitFor();
   assert.equal(requests[0].p_request,requests[1].p_request);
   assert.equal(requests[1].p_account,null);
   assert.equal(requests[1].p_kind,'customer_remittance');
   assert.equal(requests[1].p_customer,'Ahmet Test');
   await page.locator('select[name="customer_direction"]').selectOption('sent');
   await page.getByLabel('Müşteri adı soyadı').fill('İade Test Müşterisi');
   await page.getByLabel('Tutar (TL)').fill('20');
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('Müşteriye gönderilen',{exact:true}).waitFor();
   assert.equal(requests[2].p_kind,'customer_refund');
   assert.equal(requests[2].p_customer,'İade Test Müşterisi');
   await page.getByLabel('Hareket türü').selectOption('depot_commission');
   await page.getByLabel('Depodan teslim cirosu (TL)').fill('1000');
   await page.getByText(/Komisyon:.*50/).waitFor();
   await page.getByRole('button',{name:'Kaydet',exact:true}).click();
   await page.getByText('Depodan teslim cirosu 1.000,00 TL · %5 komisyon').waitFor();
   assert.equal(requests[3].p_kind,'depot_commission');
   assert.equal(requests[3].p_details.revenue,'1000');
  }
  assert.equal(requests[0].p_amount,100.25);
  assert.equal(await page.locator('#sheet').evaluate(el => el.scrollWidth <= el.clientWidth),true);
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('PASS: seller and admin at 320px, admin-only independent persistent movement review ticks, customer receipts/refunds, depot sales, commissions/reversals and retry request ID.');
} finally {
 await browser?.close();
 server.close();
}
