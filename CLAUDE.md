# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Proje

**Köşe Kahve Atölyesi** — kurgusal bir butik kafe için ödev web sitesi. Cloudflare Pages (ücretsiz) üzerinde çalışır.
Klasik bir veritabanı (SQL vb.) KULLANILMAZ; paylaşılan veriler (siparişler, hesaplar) yalnızca **Cloudflare KV**'de JSON olarak tutulur.

Özellikler:
- Tanıtım sayfaları (ana sayfa, menü, hakkımızda)
- **Gel-al online sipariş** (`siparis.html`): müşteri ad/telefon + teslim saati verir; ödemeyi online (simüle) ya da kasada yapar.
- **Masa siparişi** (`masa.html?masa=5`): kafedeki müşteri siteden "Masadan Sipariş"e girip masa numarasını seçer (QR kod KULLANILMAZ; `masa.html` parametresiz açılınca masa seçici gösterir), birden fazla sipariş aynı açık hesaba eklenir; kalkarken hesabı site üzerinden **simüle** kartla öder.
- **Yönetim paneli** (`/admin/`): çalışanlar siparişleri görür, durumlarını günceller, hesapları kontrol eder, kasada ödeme alır. Sunucu tarafında şifreyle korunur.

Ödeme tamamen simülasyondur: gerçek para çekilmez, kart bilgisi hiçbir yerde saklanmaz veya loglanmaz.

## Komutlar

```
npm install
npm run dev          # wrangler pages dev → http://localhost:8788 (yerel KV simülasyonu)
npm test             # scripts/api-test.mjs — çalışan dev sunucusuna karşı API duman testi
npm run deploy       # wrangler pages deploy public
```

Yerel geliştirmede admin şifresi `.dev.vars` dosyasından okunur (`.dev.vars.example`'ı kopyalayın). `.dev.vars` git'e girmez.
Not: Cloudflare panelindeki sürükle-bırak yükleme `functions/` klasörünü derlemez; dağıtım `wrangler pages deploy` veya Git entegrasyonu ile yapılmalı.

## Mimari

```
public/                 Statik dosyalar (Pages çıktı klasörü)
  index.html, menu.html, hakkimizda.html, siparis.html, masa.html
  admin/index.html      Yönetim paneli (noindex)
  css/style.css         Ortak tasarım sistemi (müşteri sayfaları + admin bunu temel alır)
  css/admin.css         Yalnızca admin'e özel ekler
  js/ortak.js           ES module: api(), paraFormatla(), bildirimGoster(), menü/nav başlatma
  js/menu.js, js/admin.js
  js/sepet.js           Sipariş ve masa sayfalarının ortak menü+sepet arayüzü (siparisSayfasiniKur), localStorage sepeti, basligaOdakla()
  js/siparis.js, js/masa.js, js/odeme.js   Gel-al akışı, masa akışı, simüle kart diyaloğu (odemeDiyaloguAc)
  css/siparis.css       Sipariş ve masa sayfalarına özel stiller
  _headers, robots.txt  Güvenlik başlıkları; /admin/ noindex + no-store
  img/kategori/<kategori-id>.svg   Kategori illüstrasyonları (ürün görseli bunlardan seçilir)
functions/              Cloudflare Pages Functions (sunucu tarafı)
  _lib/                 Ortak yardımcılar (menü verisi, KV erişimi, oturum, doğrulama)
  api/...               Aşağıdaki API sözleşmesi
scripts/api-test.mjs    Duman testi
wrangler.toml           pages_build_output_dir = "public", KV binding: KAFE_KV
```

- Frontend derleme adımı yok: düz HTML + CSS + `<script type="module">`. Header/footer her HTML dosyasında tekrarlanır (tutarlı tutun).
- Menü verisinin **tek kaynağı** `functions/_lib/menu.js`'tir; frontend `/api/menu`'dan çeker. Fiyatlar ve toplamlar **her zaman sunucuda** hesaplanır, istemciden gelen fiyat kabul edilmez.
- Para birimleri **kuruş cinsinden tamsayı** (`9500` = 95,00 ₺). Gösterim: `Intl.NumberFormat('tr-TR', {style:'currency', currency:'TRY'})`.
- Saat dilimi: Europe/Istanbul (UTC+3).
- Çalışma saatleri: hafta içi 08:00–01:00, hafta sonu 09:00–01:00 (kapanış ertesi gün 01:00). Tek kaynak istemcide `ortak.js` → `CALISMA_SAATLERI`; HTML'deki saat metinleri bununla aynı olmalı.
- **İş günü:** kafe gece yarısından sonra da açık olduğu için "gün" takvim günü DEĞİL, iş günüdür: İstanbul saatinden 05:00 çıkarılarak bulunan tarih (ör. 3 Aralık 00:30 → iş günü 2 Aralık). Gün anahtarları, kimliklerdeki tarih, admin'deki "bugün" varsayılanı ve istemcideki localStorage tarih kontrolleri hep iş gününü kullanır. Sunucuda tek kaynak `functions/_lib/zaman.js`, istemcide `ortak.js`.
- Hafta içi/hafta sonu ayrımı da iş gününe göre yapılır (Cumartesi 00:30 → Cuma'nın iş günü → hafta içi saatleri).
- Masa sayısı: 12 (`/api/menu` yanıtındaki `masaSayisi`).

### Kategori kimlikleri (sabit)
`sicak-kahve`, `soguk-kahve`, `demleme`, `cay`, `sicak-icecek`, `tatli`, `atistirmalik`
Yeni kategori eklemek için: `functions/_lib/menu.js` (KATEGORILER + ürünler), `public/img/kategori/<id>.svg` ve `style.css`'teki `[data-kategori="<id>"]` zemin rengi. Frontend kategori listesini `/api/menu`'dan alır.

### KV veri modeli (binding: `KAFE_KV`)
Ücretsiz plan limitleri (günde 1000 yazma / 100k okuma / 1000 list) nedeniyle **list kullanılmaz**; her gün tek bir anahtar:

- `gun:YYYY-MM-DD` (iş günü) → `{ "siparisler": [Siparis...], "hesaplar": [Hesap...] }`
- Kimlikler tarihi içerir, böylece hangi gün anahtarına bakılacağı kimlikten çıkarılır:
  - Sipariş: `S-YYYYMMDD-<6 hex>`
  - Hesap: `H-YYYYMMDD-<16 hex>` (tahmin edilemez olmalı; müşteri hesabına bu kimlikle erişir)
- Bilinen sınırlama: KV'de işlem (transaction) yok; aynı saniyedeki eşzamanlı yazmalarda kayıp güncelleme olabilir. KV dünya genelinde ~60 sn'de tutarlı hale gelir. Ödev kapsamında kabul edilmiştir.

```jsonc
// Siparis
{ "id": "S-20261202-ab12cd", "hesapId": "H-20261202-…", "tur": "masa" | "gel-al",
  "masa": 5 | null, "musteri": { "ad": "…", "telefon": "…" } | null, "teslimSaati": "14:30" | null,
  "kalemler": [{ "id": "latte", "ad": "Latte", "birimFiyat": 9500, "adet": 2, "tutar": 19000, "not": "" }],
  "not": "", "toplam": 19000,
  "durum": "alindi" | "hazirlaniyor" | "hazir" | "teslim-edildi" | "iptal",
  "olusturma": "ISO", "guncelleme": "ISO" }

// Hesap
{ "id": "H-20261202-…", "tur": "masa" | "gel-al", "masa": 5 | null, "siparisIdleri": ["S-…"],
  "toplam": 19000,                      // iptal edilen siparişler hariç
  "durum": "acik" | "odendi",
  "odeme": null | { "yontem": "kart-online" | "nakit" | "kart-kasada", "tarih": "ISO" },
  "olusturma": "ISO" }
```

Masa siparişinde: o masanın bugünkü `acik` hesabı varsa sipariş ona eklenir, yoksa yeni hesap açılır. Hesap ödenince kapanır; masadan gelen sonraki sipariş yeni hesap açar. Gel-al siparişlerinin her biri kendi hesabını açar.

## API sözleşmesi

Tüm yanıtlar JSON. Hata: uygun 4xx/5xx durum kodu + `{ "hata": "Türkçe açıklama" }`.

### Herkese açık
| Metot | Yol | Gövde / Yanıt |
|---|---|---|
| GET | `/api/menu` | → `{ kategoriler: [{id, ad}], urunler: [{id, ad, aciklama, fiyat, kategori, etiketler: [], stokta: true}], masaSayisi: 12 }` |
| POST | `/api/orders` | `{ tur, masa?, musteri?: {ad, telefon}, teslimSaati?, kalemler: [{id, adet, not?}], not? }` → 201 `{ siparis, hesap }` |
| GET | `/api/orders/:id` | → `{ siparis }` (müşteri telefonu ve `hesapId` yanıtta yer almaz; hesap kimliğini müşteri yalnızca POST yanıtından alır) |
| GET | `/api/bills/:id` | → `{ hesap, siparisler: [...] }` |
| POST | `/api/bills/:id/pay` | `{ kart: { adSoyad, numara, skt: "AA/YY", cvv } }` → `{ hesap }`; zaten ödendiyse 409 |

Doğrulama: `tur` geçerli; masa için `masa` 1–12; gel-al için `musteri.ad` ve `musteri.telefon` zorunlu, `teslimSaati` "SS:DD"; `kalemler` 1–30 arası, `adet` 1–20 tamsayı, ürün var ve `stokta`. Not alanları en fazla 200 karakter.
Simüle kart: 16 hane + Luhn kontrolü, son kullanma tarihi geçmemiş, CVV 3 hane. **`4000 0000 0000 0002` her zaman reddedilir** (402, demo için). Kart verisi saklanmaz/loglanmaz.

### Yönetim (oturum gerekir)
Oturum: `POST /api/admin/login` başarılıysa `admin_oturum` çerezi (HttpOnly, Secure, SameSite=Strict, Path=/api/admin, 12 saat). Çerez değeri `<bitis>.<HMAC-SHA256(bitis, ADMIN_PASSWORD)>`; şifre değişirse tüm oturumlar düşer. Şifre karşılaştırması sabit zamanlı yapılır. `functions/api/admin/_middleware.js` login dışındaki tüm uçları korur; oturum yoksa 401.

| Metot | Yol | Gövde / Yanıt |
|---|---|---|
| POST | `/api/admin/login` | `{ sifre }` → `{ ok: true }` / 401. `ADMIN_PASSWORD` tanımlı değilse 500. |
| POST | `/api/admin/logout` | → `{ ok: true }` (çerezi siler) |
| GET | `/api/admin/me` | → `{ ok: true }` |
| GET | `/api/admin/orders?tarih=YYYY-MM-DD` | → `{ siparisler }` (varsayılan bugün, en yeni önce, müşteri bilgisi dahil) |
| PATCH | `/api/admin/orders/:id` | `{ durum }` → `{ siparis, hesap }` (iptal hesap toplamını günceller) |
| GET | `/api/admin/bills?tarih=YYYY-MM-DD` | → `{ hesaplar }` |
| POST | `/api/admin/bills/:id/pay` | `{ yontem: "nakit" | "kart-kasada" }` → `{ hesap }` |
| GET | `/api/admin/summary?tarih=YYYY-MM-DD` | → `{ siparisSayisi, ciro, acikHesapSayisi, acikHesapToplami, enCokSatanlar: [{id, ad, adet}] }` (ciro = ödenmiş hesapların toplamı) |

## Tasarım

Butik, sıcak, el yapımı/atölye havası. Renkler `public/css/style.css` içinde CSS değişkenleri olarak tanımlı:
krem zemin `#f6f0e6`, yüzey `#fffaf2`, espresso metin `#2b1d14`, ikincil metin `#6b5444`, bakır vurgu `#b5652b`, adaçayı (başarı) `#4f6b4a`, hata `#a63d2f`.
Yazı tipleri: başlıklar **Fraunces**, metin **Inter** (Google Fonts). Mobil öncelikli (müşteriler masadan telefonla sipariş verir).
Ortak bileşen sınıfları ve kullanımları `style.css` dosyasının başındaki yorum bloğunda belgelenir; yeni sayfalar bu sınıfları yeniden kullanır, renk/yazı tipi uydurmaz.
