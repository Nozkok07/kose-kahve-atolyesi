# Köşe Kahve Atölyesi

- **Canlı site:** https://kosekahveatolyesi.store
- **Instagram:** https://www.instagram.com/kosekahveatolyesi/

Köşe Kahve Atölyesi, kurgusal bir butik kafe için hazırlanmış bir ödev web sitesidir. Cloudflare Pages üzerinde, ücretsiz planla çalışacak şekilde tasarlanmıştır.

Bu site bir ödev projesidir; işletme kurgusaldır.

## Özellikler

- **Tanıtım sayfaları:** ana sayfa, menü ve hakkımızda sayfası.
- **Gel-al online sipariş:** müşteri ad, telefon ve teslim saati bilgisiyle sipariş verir; ödemeyi online (simüle) ya da kasada yapar.
- **Masa siparişi:** kafedeki müşteri sitede "Masadan Sipariş"e girip masa numarasını seçerek sipariş verir. Aynı açık hesaba birden fazla sipariş eklenebilir; kalkarken hesabı sitede simüle kartla öder.
- **Yönetim paneli:** çalışanlar siparişleri görür, durumlarını günceller, hesapları kontrol eder ve kasada ödeme alır. Sunucu tarafında şifreyle korunur.

**Veritabanı kullanılmaz.** Siparişler ve hesaplar Cloudflare KV üzerinde JSON olarak tutulur.

**Ödeme simülasyondur.** Gerçek para çekilmez, kart bilgisi hiçbir yerde saklanmaz veya loglanmaz.

## Sayfalar

| Yol | Ne işe yarar |
|---|---|
| `/` | Ana sayfa; kafenin tanıtımı ve sayfalara giriş. |
| `/menu.html` | Kategorilere göre ürün listesi ve fiyatlar. Ürünler `/api/menu` üzerinden yüklenir. |
| `/siparis.html` | Gel-al online sipariş formu ve sipariş takibi. |
| `/masa.html?masa=5` | Masa siparişi sayfası. `masa` parametresi 1 ile 12 arasında bir masa numarasıdır. |
| `/hakkimizda.html` | Kafenin hikâyesi ve ekip bilgisi (kurgusal). |
| `/admin/` | Yönetim paneli. Şifre gerektirir. |

Yönetim paneline müşteri sayfalarından bağlantı yoktur. Panel arama motorlarına kapalıdır (`robots.txt` ve `noindex` etiketi).

## Yerelde çalıştırma

### Gereksinimler

- Node.js (npm ile birlikte gelir). Sürüm numarası proje dosyalarında belirtilmediği için güncel bir LTS sürümü kullanmanız önerilir.

### Adımlar

1. Bağımlılıkları kurun:

```powershell
npm install
```

2. Ortam dosyasını oluşturun:

```powershell
Copy-Item .dev.vars.example .dev.vars
```

`.dev.vars` dosyasını bir metin düzenleyicide açın ve `ADMIN_PASSWORD` değerini kendi şifrenizle değiştirin. Şifreyi bu README'ye ya da herhangi bir yere yazmayın. `.dev.vars` git'e eklenmez.

3. Geliştirme sunucusunu başlatın:

```powershell
npm run dev
```

Site <http://localhost:8788> adresinde açılır. Yerel veriler `.wrangler/` klasöründe tutulur. Bu klasörü silerseniz yerel veriler sıfırlanır.

4. Dev sunucusu açıkken, ayrı bir terminalde testleri çalıştırın:

```powershell
npm test
```

Test, `scripts/api-test.mjs` dosyasındaki API duman testini çalıştırır. Sunucu kapalıysa test başarısız olur.

## Demo ve test bilgileri

### Test kartları

Ödeme diyaloğunda yalnızca test kartları çalışır. Son kullanma tarihi olarak gelecekte herhangi bir ay/yıl, CVV olarak herhangi 3 hane girebilirsiniz.

| Sonuç | Kart numarası |
|---|---|
| Başarılı | `4242 4242 4242 4242` |
| Reddedilen | `4000 0000 0000 0002` |

### Yönetim paneli şifresi

Yerelde panel şifresi `.dev.vars` dosyasındaki `ADMIN_PASSWORD` değeridir. Bu değeri README'de paylaşmayın.

### Masa seçimi ve çalışma saatleri

Müşteri sitedeki **Masadan Sipariş** bağlantısından (`/masa.html`) masa numarasını seçer; seçici 1–12 arası numaraları gösterir ve seçimden sonra `/masa.html?masa=N` açılır. Yönetim panelinin **Masa bağlantıları** sekmesi, personelin belirli bir masanın sayfasına hızlıca gitmesi için bağlantı listeler.

Çalışma saatleri: hafta içi 08:00–01:00, hafta sonu 09:00–01:00 (kapanış ertesi gün 01:00). Kafe gece yarısından sonra da açık olduğu için "gün" bir **iş günüdür**: İstanbul saatinden 05:00 çıkarılarak bulunan tarih (3 Aralık 00:30 → iş günü 2 Aralık). Gün anahtarları, sipariş/hesap kimlikleri, admin panelinin varsayılan tarihi ve tarayıcıdaki kayıtlar iş gününe göre çalışır; böylece 23:30'da açılan masa hesabına 00:30'da verilen sipariş aynı hesaba eklenir.

## Cloudflare Pages'e yayınlama

Bu adımlar ücretsiz Cloudflare hesabıyla yapılır.

1. Cloudflare hesabı açın (<https://dash.cloudflare.com>).

2. Komut satırından Cloudflare hesabınıza giriş yapın:

```powershell
npx wrangler login
```

3. Siparişlerin tutulacağı KV ad alanını oluşturun:

```powershell
npx wrangler kv namespace create KAFE_KV
```

Komut bir `id` değeri üretir. Bu id'yi `wrangler.toml` dosyasındaki yer tutucu id (`00000000000000000000000000000000`) ile değiştirin.

4. Siteyi yayınlayın:

```powershell
npm run deploy
```

İlk dağıtımda Wrangler proje oluşturmanızı ister. Proje adı `wrangler.toml` içindeki `name` alanıdır: `kose-kahve-atolyesi`.

5. Admin şifresini gizli değişken olarak ayarlayın:

```powershell
npx wrangler pages secret put ADMIN_PASSWORD --project-name kose-kahve-atolyesi
```

Komut şifreyi sizden ister. Şifreyi değiştirmek için aynı komutu tekrar çalıştırabilirsiniz; eski şifreyi bilmek gerekmez. Ardından değişikliğin etkili olması için siteyi yeniden dağıtın (`npm run deploy` veya `npx wrangler pages deploy public --project-name kose-kahve-atolyesi --branch main`):

```powershell
npm run deploy
```

Admin şifresi değiştiğinde, açık yönetici oturumları kapanır.

### Alternatif: GitHub deposunu bağlamak

Projeyi bir GitHub deposuna yükleyip Cloudflare Pages'e bağlayabilirsiniz.

- Derleme komutu boş bırakılır.
- Çıktı klasörü `public` olarak ayarlanır.
- KV bağlamasını (`KAFE_KV`) ve `ADMIN_PASSWORD` değişkenini Cloudflare Pages panelinden (Settings > Bindings ve Variables and Secrets) ekleyin.

> **Uyarı:** Cloudflare panelindeki sürükle-bırak yükleme `functions/` klasörünü çalıştırmaz. Bu yöntemle yüklenen sitede sipariş, ödeme ve yönetim paneli çalışmaz. Dağıtımı `npm run deploy` ile veya GitHub bağlantısıyla yapın.

### Ücretsiz plan limitleri

KV ücretsiz planında günde 1.000 yazma ve 100.000 okuma hakkı vardır. Ödev ölçeğindeki kullanım için bu yeterlidir.

### Özel alan adı

Sitenin alan adı Hostinger'dan alınmıştır. Alan adının nameserver kayıtları Cloudflare'e yönlendirilmiştir. Cloudflare Pages projesinin **Custom domains** bölümünde kök alan adı ve `www` alt alan adı eklenmiştir. SSL sertifikasını Cloudflare otomatik olarak sağlar.

## Proje yapısı

```
public/        Statik site dosyaları (Pages çıktı klasörü)
functions/     Sunucu tarafı kodu (Cloudflare Pages Functions)
scripts/       Yardımcı betikler (API duman testi)
```

- **`public/`:** Müşterilerin ve yönetim panelinin tarayıcıda çalışan sayfaları, stil dosyaları ve scriptleri. İçinde `index.html`, `menu.html`, `siparis.html`, `masa.html`, `hakkimizda.html`, `404.html` ve `admin/` (yönetim paneli) bulunur.
- **`public/css/`:** Ortak tasarım sistemi (`style.css`), gel-al ve masa sipariş sayfalarına özel stiller (`siparis.css`) ve yönetim paneline özel stiller (`admin.css`).
- **`public/js/`:** Sayfa davranışları. `ortak.js` API çağrıları ve ortak yardımcıları, `menu.js`, `sepet.js`, `siparis.js`, `masa.js`, `odeme.js` ve `admin.js` ilgili sayfanın mantığını içerir.
- **`public/img/`:** Logo, ana görsel ve ürün kategorilerinin SVG illüstrasyonları.
- **`functions/_lib/`:** Ortak sunucu yardımcıları: menü verisi, KV erişimi, oturum, doğrulama ve sipariş mantığı.
- **`functions/api/`:** API uç noktaları. Müşteri uçları (`menu`, `orders`, `bills`) ve yönetim uçları (`admin/`) burada yer alır.
- **`scripts/`:** `api-test.mjs` dosyası, çalışan dev sunucusuna karşı API duman testini yapar.
- **`wrangler.toml`:** Cloudflare Pages ayarları ve KV bağlaması.
- **`.dev.vars.example`:** Yerel geliştirme için örnek ortam değişkenleri (`ADMIN_PASSWORD`).

## Güvenlik

- Yönetim paneli şifresi `ADMIN_PASSWORD` adıyla sunucuda gizli ortam değişkeni olarak tutulur ve sunucuda doğrulanır; sayfa kodunda veya tarayıcı depolamasında yer almaz.
- Başarılı girişten sonra HttpOnly ve imzalı bir çerez verilir. Oturum 12 saat sürer. Şifre değişirse bütün oturumlar geçersiz olur.
- Yanlış şifre girişinde sunucu 1 saniye bekler.
- Ürün fiyatları ve toplamlar sunucuda hesaplanır; istemciden gelen fiyat kabul edilmez.
- Müşterinin girdiği metinler sayfada HTML olarak yorumlanmaz.
- Kart bilgileri saklanmaz ve loglanmaz.

## Bilinen sınırlamalar

- KV'de işlem (transaction) desteği yoktur. Aynı anda gelen iki yazma olursa biri diğerinin değişikliğini silebilir (kayıp güncelleme). Bu nadir bir durumdur ve ödev kapsamında kabul edilmiştir.
- KV değişiklikleri dünya genelinde yaklaşık 60 saniyede tutarlı hale gelir.
- Masa numarası müşteri tarafından siteden seçildiği için müşteri herhangi bir masa numarasını seçebilir; yanlış masaya verilen siparişler personel tarafından yönetim panelinden iptal edilebilir.
- Çıkış işlemi yalnızca tarayıcıdaki oturum çerezini siler; sunucu tarafında oturum kaydı tutulmaz.

## Lisans

Tüm hakları saklıdır. Bu proje açık kaynak değildir; kod ve içerik izinsiz kullanılamaz, kopyalanamaz veya dağıtılamaz. Ayrıntılar için `LICENSE` dosyasına bakın.

© 2026 Nebi Özkök
