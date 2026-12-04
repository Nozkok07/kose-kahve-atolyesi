// Köşe Kahve Atölyesi — API duman testi.
// Kullanım: önce `npm run dev`, sonra başka bir terminalde `npm test`.
// Ortam değişkenleri: BASE_URL (varsayılan http://localhost:8788), ADMIN_PASSWORD (varsayılan .dev.vars).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bugununTarihi } from '../functions/_lib/zaman.js';

const BASE_URL = (process.env.BASE_URL ?? 'http://localhost:8788').replace(/\/+$/, '');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? devVarsSifresi() ?? 'kahve123';

function devVarsSifresi() {
  try {
    const metin = readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8');
    const satir = metin.split(/\r?\n/).find((s) => /^\s*ADMIN_PASSWORD\s*=/.test(s));
    const deger = satir?.slice(satir.indexOf('=') + 1).trim().replace(/^(["'])(.*)\1$/, '$2');
    return deger || null;
  } catch {
    return null;
  }
}

// ---------- Yardımcılar ----------

const cerezKutusu = new Map();

function cerezleriIsle(yanit) {
  for (const satir of yanit.headers.getSetCookie()) {
    const [cift, ...ozellikler] = satir.split(';');
    const esittir = cift.indexOf('=');
    const ad = cift.slice(0, esittir).trim();
    const deger = cift.slice(esittir + 1).trim();
    const maxAge = ozellikler.map((o) => o.trim().toLowerCase()).find((o) => o.startsWith('max-age='));
    if (deger === '' || (maxAge && Number(maxAge.slice(8)) <= 0)) cerezKutusu.delete(ad);
    else cerezKutusu.set(ad, deger);
  }
}

async function istek(metot, yol, { govde, hamGovde, cerezli = false, cerez } = {}) {
  const basliklar = {};
  let body;
  if (hamGovde !== undefined) body = hamGovde;
  else if (govde !== undefined) body = JSON.stringify(govde);
  if (body !== undefined) basliklar['Content-Type'] = 'application/json';
  if (cerez) basliklar.Cookie = cerez;
  else if (cerezli && cerezKutusu.size > 0) {
    basliklar.Cookie = [...cerezKutusu].map(([ad, deger]) => `${ad}=${deger}`).join('; ');
  }

  const yanit = await fetch(BASE_URL + yol, { method: metot, headers: basliklar, body, redirect: 'manual' });
  if (cerezli) cerezleriIsle(yanit);
  const metin = await yanit.text();
  let veri = null;
  try {
    veri = metin ? JSON.parse(metin) : null;
  } catch {
    veri = null;
  }
  return { durum: yanit.status, veri, metin, basliklar: yanit.headers };
}

const admin = (metot, yol, govde) => istek(metot, yol, { govde, cerezli: true });

function durumBekle(yanit, beklenen) {
  assert.equal(
    yanit.durum,
    beklenen,
    `HTTP ${yanit.durum} döndü, ${beklenen} bekleniyordu. Gövde: ${yanit.metin.slice(0, 200)}`,
  );
  if (beklenen >= 400) {
    assert.equal(typeof yanit.veri?.hata, 'string', 'Hata yanıtında { hata } alanı yok');
  }
}

let gecen = 0;
let kalan = 0;

function bolum(baslik) {
  console.log(`\n▸ ${baslik}`);
}

async function adim(baslik, fonksiyon) {
  try {
    await fonksiyon();
    gecen++;
    console.log(`  ✓ ${baslik}`);
  } catch (hata) {
    kalan++;
    console.log(`  ✗ ${baslik}`);
    console.log(`      → ${String(hata?.message ?? hata).split('\n')[0]}`);
  }
}

const SIPARIS_KALIBI = /^S-\d{8}-[0-9a-f]{6}$/;
const HESAP_KALIBI = /^H-\d{8}-[0-9a-f]{16}$/;
const gelecekSkt = `12/${String((new Date().getFullYear() + 3) % 100).padStart(2, '0')}`;
const kartGovdesi = (numara, ek = {}) => ({
  kart: { adSoyad: 'Deniz Yılmaz', numara, skt: gelecekSkt, cvv: '123', ...ek },
});

// ---------- Testler ----------

console.log(`Köşe Kahve Atölyesi API duman testi → ${BASE_URL}`);

try {
  await fetch(`${BASE_URL}/api/menu`);
} catch (hata) {
  console.error(`\nSunucuya ulaşılamadı (${hata.cause?.code ?? hata.message}). Önce \`npm run dev\` ile başlatın.`);
  process.exit(1);
}

let menu;
let urunA;
let urunB;
let stokYok;

bolum('Menü');

await adim('GET /api/menu → 7 kategori, ürünler ve masa sayısı', async () => {
  const yanit = await istek('GET', '/api/menu');
  durumBekle(yanit, 200);
  menu = yanit.veri;
  assert.deepEqual(
    menu.kategoriler.map((k) => k.id),
    ['sicak-kahve', 'soguk-kahve', 'demleme', 'cay', 'sicak-icecek', 'tatli', 'atistirmalik'],
  );
  assert.equal(menu.masaSayisi, 12);
  assert.ok(menu.urunler.length >= 20, `Yalnızca ${menu.urunler.length} ürün var`);
  const kategoriIdleri = new Set(menu.kategoriler.map((k) => k.id));
  for (const urun of menu.urunler) {
    assert.match(urun.id, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${urun.id} kebab-case değil`);
    assert.ok(urun.ad && urun.aciklama, `${urun.id} ad/açıklama eksik`);
    assert.ok(Number.isInteger(urun.fiyat) && urun.fiyat > 0, `${urun.id} fiyatı kuruş tamsayı değil`);
    assert.ok(kategoriIdleri.has(urun.kategori), `${urun.id} kategorisi geçersiz`);
    assert.ok(Array.isArray(urun.etiketler), `${urun.id} etiketler dizi değil`);
    assert.equal(typeof urun.stokta, 'boolean');
  }
  const stoktakiler = menu.urunler.filter((u) => u.stokta);
  [urunA, urunB] = stoktakiler;
  stokYok = menu.urunler.find((u) => !u.stokta);
});

await adim('Menüde en az bir stokta olmayan ürün var', () => {
  assert.ok(stokYok, 'stokta: false olan ürün yok');
});

await adim('Desteklenmeyen metot (POST /api/menu) → 405', async () => {
  const yanit = await istek('POST', '/api/menu', { govde: {} });
  durumBekle(yanit, 405);
});

await adim('Tanımsız API yolu → 404 JSON', async () => {
  const yanit = await istek('GET', '/api/boyle-bir-uc-yok');
  durumBekle(yanit, 404);
});

bolum('Sipariş doğrulama (hepsi 400 beklenir)');

const gecersizSiparisler = [
  ['Boş kalem listesi', () => ({ tur: 'masa', masa: 3, kalemler: [] })],
  ['Stokta olmayan ürün', () => ({ tur: 'masa', masa: 3, kalemler: [{ id: stokYok.id, adet: 1 }] })],
  ['Geçersiz masa (13)', () => ({ tur: 'masa', masa: 13, kalemler: [{ id: urunA.id, adet: 1 }] })],
  ['Geçersiz masa (0)', () => ({ tur: 'masa', masa: 0, kalemler: [{ id: urunA.id, adet: 1 }] })],
  ['Masa numarası yok', () => ({ tur: 'masa', kalemler: [{ id: urunA.id, adet: 1 }] })],
  ['Menüde olmayan ürün', () => ({ tur: 'masa', masa: 3, kalemler: [{ id: 'olmayan-urun', adet: 1 }] })],
  ['Adet 21', () => ({ tur: 'masa', masa: 3, kalemler: [{ id: urunA.id, adet: 21 }] })],
  ['Adet 1.5', () => ({ tur: 'masa', masa: 3, kalemler: [{ id: urunA.id, adet: 1.5 }] })],
  ['31 kalem', () => ({ tur: 'masa', masa: 3, kalemler: Array.from({ length: 31 }, () => ({ id: urunA.id, adet: 1 })) })],
  ['Bilinmeyen sipariş türü', () => ({ tur: 'paket', kalemler: [{ id: urunA.id, adet: 1 }] })],
  ['Gel-al: telefon eksik', () => ({ tur: 'gel-al', musteri: { ad: 'Ali' }, teslimSaati: '12:00', kalemler: [{ id: urunA.id, adet: 1 }] })],
  ['Gel-al: müşteri yok', () => ({ tur: 'gel-al', teslimSaati: '12:00', kalemler: [{ id: urunA.id, adet: 1 }] })],
  ['Gel-al: teslim saati 25:00', () => ({ tur: 'gel-al', musteri: { ad: 'Ali', telefon: '05321234567' }, teslimSaati: '25:00', kalemler: [{ id: urunA.id, adet: 1 }] })],
  ['201 karakterlik sipariş notu', () => ({ tur: 'masa', masa: 3, not: 'a'.repeat(201), kalemler: [{ id: urunA.id, adet: 1 }] })],
];

for (const [ad, govdeUret] of gecersizSiparisler) {
  await adim(`${ad} → 400`, async () => {
    durumBekle(await istek('POST', '/api/orders', { govde: govdeUret() }), 400);
  });
}

await adim('Geçersiz JSON gövdesi → 400', async () => {
  durumBekle(await istek('POST', '/api/orders', { hamGovde: '{"tur": "masa", bozuk' }), 400);
});

await adim('GET /api/orders (liste herkese açık değil) → 405', async () => {
  durumBekle(await istek('GET', '/api/orders'), 405);
});

bolum('Masa siparişi ve hesap');

const masa = 1 + Math.floor(Math.random() * 12);
let masaHesap1;
let masaSiparis1;
let masaSiparis2;

await adim(`Masa ${masa}: ilk sipariş → 201, fiyatlar sunucuda hesaplanır`, async () => {
  const yanit = await istek('POST', '/api/orders', {
    govde: {
      tur: 'masa',
      masa,
      // İstemcinin gönderdiği fiyat/tutar alanları yok sayılmalı.
      kalemler: [{ id: urunA.id, adet: 2, not: 'Az köpüklü', birimFiyat: 1, tutar: 2 }],
      not: 'Pencere kenarı',
      toplam: 1,
    },
  });
  durumBekle(yanit, 201);
  const { siparis, hesap } = yanit.veri;
  assert.match(siparis.id, SIPARIS_KALIBI);
  assert.match(hesap.id, HESAP_KALIBI);
  assert.equal(siparis.kalemler[0].birimFiyat, urunA.fiyat);
  assert.equal(siparis.kalemler[0].tutar, urunA.fiyat * 2);
  assert.equal(siparis.kalemler[0].not, 'Az köpüklü');
  assert.equal(siparis.toplam, urunA.fiyat * 2);
  assert.equal(siparis.durum, 'alindi');
  assert.equal(siparis.tur, 'masa');
  assert.equal(siparis.masa, masa);
  assert.equal(siparis.musteri, null);
  assert.equal(siparis.hesapId, hesap.id);
  assert.equal(hesap.durum, 'acik');
  assert.equal(hesap.odeme, null);
  assert.ok(hesap.siparisIdleri.includes(siparis.id));
  assert.ok(hesap.toplam >= siparis.toplam);
  masaSiparis1 = siparis;
  masaHesap1 = hesap;
});

await adim('Aynı masaya ikinci sipariş aynı hesaba eklenir, toplam artar', async () => {
  const yanit = await istek('POST', '/api/orders', {
    govde: { tur: 'masa', masa: String(masa), kalemler: [{ id: urunB.id, adet: 1 }, { id: urunA.id, adet: 1 }] },
  });
  durumBekle(yanit, 201);
  const { siparis, hesap } = yanit.veri;
  assert.equal(hesap.id, masaHesap1.id, 'Yeni hesap açıldı, açık hesaba eklenmesi gerekirdi');
  assert.equal(siparis.toplam, urunA.fiyat + urunB.fiyat);
  assert.equal(hesap.toplam, masaHesap1.toplam + siparis.toplam);
  assert.ok(hesap.siparisIdleri.includes(masaSiparis1.id) && hesap.siparisIdleri.includes(siparis.id));
  masaSiparis2 = siparis;
  masaHesap1 = hesap;
});

await adim('GET /api/orders/:id → sipariş döner, hesapId yer almaz', async () => {
  const yanit = await istek('GET', `/api/orders/${masaSiparis1.id}`);
  durumBekle(yanit, 200);
  assert.equal(yanit.veri.siparis.id, masaSiparis1.id);
  assert.equal(yanit.veri.siparis.toplam, masaSiparis1.toplam);
  assert.equal('hesapId' in yanit.veri.siparis, false, 'Yanıtta hesapId var');
  assert.ok(!yanit.metin.includes(masaHesap1.id), 'Yanıtta hesap kimliği var');
});

await adim('GET /api/bills/:id → hesap ve siparişleri', async () => {
  const yanit = await istek('GET', `/api/bills/${masaHesap1.id}`);
  durumBekle(yanit, 200);
  const { hesap, siparisler } = yanit.veri;
  assert.equal(hesap.id, masaHesap1.id);
  const idler = siparisler.map((s) => s.id);
  assert.ok(idler.includes(masaSiparis1.id) && idler.includes(masaSiparis2.id));
  const hesaplanan = siparisler.filter((s) => s.durum !== 'iptal').reduce((t, s) => t + s.toplam, 0);
  assert.equal(hesap.toplam, hesaplanan);
});

await adim('Bulunmayan / bozuk sipariş kimliği → 404', async () => {
  durumBekle(await istek('GET', '/api/orders/S-20000101-abcdef'), 404);
  durumBekle(await istek('GET', '/api/orders/bozuk-kimlik'), 404);
});

await adim('Bulunmayan hesap kimliği → 404', async () => {
  durumBekle(await istek('GET', '/api/bills/H-20000101-0123456789abcdef'), 404);
});

bolum('Online ödeme (simüle kart)');

await adim('Reddedilen test kartı 4000 0000 0000 0002 → 402', async () => {
  durumBekle(await istek('POST', `/api/bills/${masaHesap1.id}/pay`, { govde: kartGovdesi('4000 0000 0000 0002') }), 402);
});

await adim('Luhn kontrolünden geçmeyen kart → 400', async () => {
  durumBekle(await istek('POST', `/api/bills/${masaHesap1.id}/pay`, { govde: kartGovdesi('4242 4242 4242 4241') }), 400);
});

await adim('Süresi geçmiş kart → 400', async () => {
  durumBekle(
    await istek('POST', `/api/bills/${masaHesap1.id}/pay`, { govde: kartGovdesi('4242424242424242', { skt: '01/20' }) }),
    400,
  );
});

await adim('2 haneli CVV → 400', async () => {
  durumBekle(
    await istek('POST', `/api/bills/${masaHesap1.id}/pay`, { govde: kartGovdesi('4242424242424242', { cvv: '12' }) }),
    400,
  );
});

await adim('Kart bilgisi olmadan ödeme → 400', async () => {
  durumBekle(await istek('POST', `/api/bills/${masaHesap1.id}/pay`, { govde: {} }), 400);
});

await adim('Başarısız denemelerden sonra hesap hâlâ açık', async () => {
  const yanit = await istek('GET', `/api/bills/${masaHesap1.id}`);
  assert.equal(yanit.veri.hesap.durum, 'acik');
});

await adim('Geçerli kartla ödeme → hesap ödendi, kart verisi yanıtta yok', async () => {
  const yanit = await istek('POST', `/api/bills/${masaHesap1.id}/pay`, {
    govde: kartGovdesi('4242 4242 4242 4242', { cvv: '987' }),
  });
  durumBekle(yanit, 200);
  const { hesap } = yanit.veri;
  assert.equal(hesap.durum, 'odendi');
  assert.equal(hesap.odeme.yontem, 'kart-online');
  assert.deepEqual(Object.keys(hesap.odeme).sort(), ['tarih', 'yontem']);
  // Rastgele hex kimlikler tesadüfen "4242" içerebileceğinden tam numara ve alan adları aranır.
  for (const iz of ['4242424242424242', '4242 4242', 'Deniz Yılmaz', '"cvv"', '"kart"', '"numara"', '"skt"']) {
    assert.ok(!yanit.metin.includes(iz), `Yanıtta kart verisi var (${iz})`);
  }
  masaHesap1 = hesap;
});

await adim('Ödenmiş hesabı tekrar ödeme → 409', async () => {
  durumBekle(await istek('POST', `/api/bills/${masaHesap1.id}/pay`, { govde: kartGovdesi('4242424242424242') }), 409);
});

await adim('Bulunmayan hesaba ödeme → 404', async () => {
  durumBekle(
    await istek('POST', '/api/bills/H-20000101-0123456789abcdef/pay', { govde: kartGovdesi('4242424242424242') }),
    404,
  );
});

let masaHesap2;
let masaSiparis3;
let masaSiparis4;

await adim('Ödemeden sonra aynı masaya yeni sipariş yeni hesap açar', async () => {
  const yanit = await istek('POST', '/api/orders', { govde: { tur: 'masa', masa, kalemler: [{ id: urunA.id, adet: 1 }] } });
  durumBekle(yanit, 201);
  const { siparis, hesap } = yanit.veri;
  assert.notEqual(hesap.id, masaHesap1.id);
  assert.deepEqual(hesap.siparisIdleri, [siparis.id]);
  assert.equal(hesap.toplam, siparis.toplam);
  assert.equal(hesap.durum, 'acik');
  masaSiparis3 = siparis;
  masaHesap2 = hesap;
});

await adim('Yeni hesaba ikinci sipariş eklenir', async () => {
  const yanit = await istek('POST', '/api/orders', { govde: { tur: 'masa', masa, kalemler: [{ id: urunB.id, adet: 2 }] } });
  durumBekle(yanit, 201);
  assert.equal(yanit.veri.hesap.id, masaHesap2.id);
  assert.equal(yanit.veri.hesap.toplam, masaSiparis3.toplam + urunB.fiyat * 2);
  masaSiparis4 = yanit.veri.siparis;
  masaHesap2 = yanit.veri.hesap;
});

bolum('Gel-al siparişi');

const telefon = '0532 555 12 34';
let gelAlSiparis;
let gelAlHesap;

await adim('Gel-al siparişi → 201, kendi hesabını açar', async () => {
  const yanit = await istek('POST', '/api/orders', {
    govde: {
      tur: 'gel-al',
      musteri: { ad: 'Ayşe Test', telefon },
      teslimSaati: '14:30',
      kalemler: [{ id: urunB.id, adet: 3, not: 'Yulaf sütüyle' }],
    },
  });
  durumBekle(yanit, 201);
  const { siparis, hesap } = yanit.veri;
  assert.equal(siparis.tur, 'gel-al');
  assert.equal(siparis.masa, null);
  assert.equal(siparis.teslimSaati, '14:30');
  assert.equal(siparis.musteri.ad, 'Ayşe Test');
  assert.equal(siparis.toplam, urunB.fiyat * 3);
  assert.equal(hesap.tur, 'gel-al');
  assert.equal(hesap.masa, null);
  assert.deepEqual(hesap.siparisIdleri, [siparis.id]);
  gelAlSiparis = siparis;
  gelAlHesap = hesap;
});

await adim('Müşteri uçlarında telefon yer almaz (POST yanıtı, sipariş, hesap)', async () => {
  const telefonParcasi = '555 12 34';
  assert.equal(gelAlSiparis.musteri.telefon, undefined, 'POST yanıtında telefon var');
  const siparisYaniti = await istek('GET', `/api/orders/${gelAlSiparis.id}`);
  durumBekle(siparisYaniti, 200);
  assert.ok(!siparisYaniti.metin.includes(telefonParcasi), 'GET /api/orders/:id telefonu döndürüyor');
  assert.equal(siparisYaniti.veri.siparis.musteri.ad, 'Ayşe Test');
  const hesapYaniti = await istek('GET', `/api/bills/${gelAlHesap.id}`);
  durumBekle(hesapYaniti, 200);
  assert.ok(!hesapYaniti.metin.includes(telefonParcasi), 'GET /api/bills/:id telefonu döndürüyor');
});

let gelAlHesap2;

await adim('İkinci gel-al siparişi ayrı bir hesap açar', async () => {
  const yanit = await istek('POST', '/api/orders', {
    govde: { tur: 'gel-al', musteri: { ad: 'Mert', telefon: '+90 555 000 00 00' }, kalemler: [{ id: urunA.id, adet: 1 }] },
  });
  durumBekle(yanit, 201);
  assert.notEqual(yanit.veri.hesap.id, gelAlHesap.id);
  assert.equal(yanit.veri.siparis.teslimSaati, null);
  gelAlHesap2 = yanit.veri.hesap;
});

bolum('Yönetim paneli — kimlik doğrulama');

await adim('Çerez olmadan admin uçları → 401', async () => {
  const uclar = [
    ['GET', '/api/admin/me'],
    ['GET', '/api/admin/orders'],
    ['GET', '/api/admin/bills'],
    ['GET', '/api/admin/summary'],
    ['PATCH', `/api/admin/orders/${masaSiparis3.id}`, { durum: 'iptal' }],
    ['POST', `/api/admin/bills/${masaHesap2.id}/pay`, { yontem: 'nakit' }],
    ['POST', '/api/admin/logout'],
  ];
  for (const [metot, yol, govde] of uclar) {
    const yanit = await istek(metot, yol, { govde });
    assert.equal(yanit.durum, 401, `${metot} ${yol} → ${yanit.durum}`);
  }
});

await adim('Sahte oturum çerezi → 401', async () => {
  const sahte = `admin_oturum=${Math.floor(Date.now() / 1000) + 3600}.${'0'.repeat(64)}`;
  durumBekle(await istek('GET', '/api/admin/me', { cerez: sahte }), 401);
  durumBekle(await istek('GET', '/api/admin/me', { cerez: 'admin_oturum=bozuk' }), 401);
});

await adim('Yanlış şifre → ~1 sn gecikmeyle 401', async () => {
  const baslangic = performance.now();
  const yanit = await istek('POST', '/api/admin/login', { govde: { sifre: 'yanlis-sifre' }, cerezli: true });
  const sure = performance.now() - baslangic;
  durumBekle(yanit, 401);
  assert.ok(sure >= 900, `Yanıt ${Math.round(sure)} ms'de geldi, ~1000 ms gecikme bekleniyordu`);
  assert.equal(cerezKutusu.size, 0, 'Yanlış şifrede çerez verildi');
});

await adim('Geçersiz JSON ile giriş → 400', async () => {
  durumBekle(await istek('POST', '/api/admin/login', { hamGovde: 'sifre=kahve' }), 400);
});

await adim('Doğru şifreyle giriş → gecikmesiz, güvenli oturum çerezi', async () => {
  const baslangic = performance.now();
  const yanit = await istek('POST', '/api/admin/login', { govde: { sifre: ADMIN_PASSWORD }, cerezli: true });
  const sure = performance.now() - baslangic;
  durumBekle(yanit, 200);
  assert.ok(sure < 900, `Doğru şifrede yanıt ${Math.round(sure)} ms sürdü, gecikme olmamalı`);
  assert.deepEqual(yanit.veri, { ok: true });
  const cerez = yanit.basliklar.getSetCookie().find((c) => c.startsWith('admin_oturum='));
  assert.ok(cerez, 'admin_oturum çerezi yok');
  for (const ozellik of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/api/admin', 'Max-Age=43200']) {
    assert.ok(cerez.includes(ozellik), `Çerezde ${ozellik} yok`);
  }
  assert.match(cerezKutusu.get('admin_oturum'), /^\d+\.[0-9a-f]{64}$/);
});

await adim('GET /api/admin/me → { ok: true }', async () => {
  const yanit = await admin('GET', '/api/admin/me');
  durumBekle(yanit, 200);
  assert.deepEqual(yanit.veri, { ok: true });
});

bolum('Yönetim paneli — siparişler, hesaplar, özet');

await adim('Sipariş listesi: en yeni önce, müşteri telefonu dahil', async () => {
  const yanit = await admin('GET', '/api/admin/orders');
  durumBekle(yanit, 200);
  const { siparisler } = yanit.veri;
  const idler = siparisler.map((s) => s.id);
  for (const s of [masaSiparis1, masaSiparis2, masaSiparis3, masaSiparis4, gelAlSiparis]) {
    assert.ok(idler.includes(s.id), `${s.id} listede yok`);
  }
  for (let i = 1; i < siparisler.length; i++) {
    assert.ok(siparisler[i - 1].olusturma >= siparisler[i].olusturma, 'Liste en yeni önce sıralı değil');
  }
  const gelAl = siparisler.find((s) => s.id === gelAlSiparis.id);
  assert.equal(gelAl.musteri.telefon, telefon);
});

await adim('Geçersiz tarih parametresi → 400', async () => {
  durumBekle(await admin('GET', '/api/admin/orders?tarih=2026-13-45'), 400);
});

await adim('Kayıt olmayan gün için boş liste', async () => {
  const yanit = await admin('GET', '/api/admin/orders?tarih=2000-01-01');
  durumBekle(yanit, 200);
  assert.deepEqual(yanit.veri.siparisler, []);
});

await adim('Durum güncelleme: alindi → hazirlaniyor', async () => {
  const yanit = await admin('PATCH', `/api/admin/orders/${masaSiparis3.id}`, { durum: 'hazirlaniyor' });
  durumBekle(yanit, 200);
  assert.equal(yanit.veri.siparis.durum, 'hazirlaniyor');
  assert.equal(yanit.veri.hesap.id, masaHesap2.id);
  assert.ok(yanit.veri.siparis.guncelleme >= yanit.veri.siparis.olusturma);
  const musteriGorunumu = await istek('GET', `/api/orders/${masaSiparis3.id}`);
  assert.equal(musteriGorunumu.veri.siparis.durum, 'hazirlaniyor');
});

await adim('Geçersiz durum → 400', async () => {
  durumBekle(await admin('PATCH', `/api/admin/orders/${masaSiparis3.id}`, { durum: 'yolda' }), 400);
});

await adim('Bulunmayan siparişin durumu → 404', async () => {
  durumBekle(await admin('PATCH', '/api/admin/orders/S-20000101-abcdef', { durum: 'hazir' }), 404);
});

await adim('Desteklenmeyen metot (DELETE sipariş) → 405', async () => {
  durumBekle(await admin('DELETE', `/api/admin/orders/${masaSiparis3.id}`), 405);
});

await adim('İptal hesabın toplamını düşürür', async () => {
  const yanit = await admin('PATCH', `/api/admin/orders/${masaSiparis4.id}`, { durum: 'iptal' });
  durumBekle(yanit, 200);
  assert.equal(yanit.veri.siparis.durum, 'iptal');
  assert.equal(yanit.veri.hesap.toplam, masaHesap2.toplam - masaSiparis4.toplam);
  const musteriHesabi = await istek('GET', `/api/bills/${masaHesap2.id}`);
  assert.equal(musteriHesabi.veri.hesap.toplam, masaSiparis3.toplam);
  masaHesap2 = yanit.veri.hesap;
});

await adim('İptal edilmiş sipariş yeniden açılamaz → 409', async () => {
  durumBekle(await admin('PATCH', `/api/admin/orders/${masaSiparis4.id}`, { durum: 'alindi' }), 409);
});

await adim('Ödenmiş hesaptaki sipariş iptal edilemez → 409', async () => {
  durumBekle(await admin('PATCH', `/api/admin/orders/${masaSiparis1.id}`, { durum: 'iptal' }), 409);
});

await adim('Hesap listesi bugünkü hesapları içerir', async () => {
  const yanit = await admin('GET', '/api/admin/bills');
  durumBekle(yanit, 200);
  const idler = yanit.veri.hesaplar.map((h) => h.id);
  for (const h of [masaHesap1, masaHesap2, gelAlHesap, gelAlHesap2]) assert.ok(idler.includes(h.id), `${h.id} yok`);
});

await adim('Kasada ödeme: geçersiz yöntem → 400', async () => {
  durumBekle(await admin('POST', `/api/admin/bills/${masaHesap2.id}/pay`, { yontem: 'kart-online' }), 400);
});

await adim('Kasada nakit ödeme → hesap ödendi', async () => {
  const yanit = await admin('POST', `/api/admin/bills/${masaHesap2.id}/pay`, { yontem: 'nakit' });
  durumBekle(yanit, 200);
  assert.equal(yanit.veri.hesap.durum, 'odendi');
  assert.equal(yanit.veri.hesap.odeme.yontem, 'nakit');
  assert.equal(yanit.veri.hesap.toplam, masaSiparis3.toplam);
});

await adim('Aynı hesaba ikinci kasa ödemesi → 409', async () => {
  durumBekle(await admin('POST', `/api/admin/bills/${masaHesap2.id}/pay`, { yontem: 'nakit' }), 409);
});

await adim('Gel-al hesabı kasada kartla ödenir', async () => {
  const yanit = await admin('POST', `/api/admin/bills/${gelAlHesap.id}/pay`, { yontem: 'kart-kasada' });
  durumBekle(yanit, 200);
  assert.equal(yanit.veri.hesap.odeme.yontem, 'kart-kasada');
});

await adim('Günün özeti listelerle tutarlı', async () => {
  const { siparisler } = (await admin('GET', '/api/admin/orders')).veri;
  const { hesaplar } = (await admin('GET', '/api/admin/bills')).veri;
  const yanit = await admin('GET', '/api/admin/summary');
  durumBekle(yanit, 200);
  const ozet = yanit.veri;
  const acik = hesaplar.filter((h) => h.durum === 'acik' && h.toplam > 0);
  assert.equal(ozet.siparisSayisi, siparisler.filter((s) => s.durum !== 'iptal').length);
  assert.equal(ozet.ciro, hesaplar.filter((h) => h.durum === 'odendi').reduce((t, h) => t + h.toplam, 0));
  assert.equal(ozet.acikHesapSayisi, acik.length);
  assert.equal(ozet.acikHesapToplami, acik.reduce((t, h) => t + h.toplam, 0));
  assert.ok(ozet.ciro >= masaHesap1.toplam + masaHesap2.toplam + gelAlHesap.toplam);
  assert.ok(Array.isArray(ozet.enCokSatanlar) && ozet.enCokSatanlar.length > 0);
  for (let i = 0; i < ozet.enCokSatanlar.length; i++) {
    const kayit = ozet.enCokSatanlar[i];
    assert.ok(kayit.id && kayit.ad && Number.isInteger(kayit.adet));
    if (i > 0) assert.ok(ozet.enCokSatanlar[i - 1].adet >= kayit.adet, 'En çok satanlar sıralı değil');
  }
});

await adim('Özet: geçersiz tarih → 400', async () => {
  durumBekle(await admin('GET', '/api/admin/summary?tarih=dun'), 400);
});

bolum('Çıkış');

await adim('Çıkış → çerez silinir', async () => {
  const yanit = await admin('POST', '/api/admin/logout');
  durumBekle(yanit, 200);
  assert.deepEqual(yanit.veri, { ok: true });
  const cerez = yanit.basliklar.getSetCookie().find((c) => c.startsWith('admin_oturum='));
  assert.ok(cerez?.includes('Max-Age=0'), 'Çerez silinmiyor');
  assert.equal(cerezKutusu.has('admin_oturum'), false);
});

await adim('Çıkıştan sonra admin uçları → 401', async () => {
  durumBekle(await admin('GET', '/api/admin/me'), 401);
  durumBekle(await admin('GET', '/api/admin/orders'), 401);
});

await adim('GET /api/admin/login → 405', async () => {
  durumBekle(await istek('GET', '/api/admin/login'), 405);
});

bolum('İş günü (functions/_lib/zaman.js)');

// İstanbul = UTC+3; iş günü = İstanbul saatinden 05:00 çıkarılmış tarih.
const istanbul = (yerel) => Date.parse(`${yerel}+03:00`);

await adim('İş günü: 03 Aralık 00:30 → 2026-12-02', async () => {
  assert.equal(bugununTarihi(istanbul('2026-12-03T00:30:00')), '2026-12-02');
});
await adim('İş günü: 03 Aralık 04:59 → 2026-12-02', async () => {
  assert.equal(bugununTarihi(istanbul('2026-12-03T04:59:00')), '2026-12-02');
});
await adim('İş günü: 03 Aralık 05:00 → 2026-12-03', async () => {
  assert.equal(bugununTarihi(istanbul('2026-12-03T05:00:00')), '2026-12-03');
});
await adim('İş günü: 03 Aralık 23:59 → 2026-12-03', async () => {
  assert.equal(bugununTarihi(istanbul('2026-12-03T23:59:00')), '2026-12-03');
});
await adim('İş günü: 01 Ocak 00:30 → 2026-12-31 (yıl sınırı)', async () => {
  assert.equal(bugununTarihi(istanbul('2027-01-01T00:30:00')), '2026-12-31');
});

console.log(`\nSonuç: ${gecen} geçti, ${kalan} kaldı (toplam ${gecen + kalan}).`);
process.exitCode = kalan > 0 ? 1 : 0;
