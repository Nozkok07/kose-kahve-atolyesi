/**
 * ortak.js — Tüm sayfaların paylaştığı yardımcılar (ES module, bağımlılık yok).
 *
 * Sayfaya ekleme:
 *   <script type="module" src="/js/ortak.js"></script>
 * Kendi betiğinizden kullanma:
 *   import { api, paraFormatla, bildirimGoster, menuGetir } from '/js/ortak.js';
 *
 * İçe aktarıldığı anda (bir kez) otomatik çalışanlar:
 *   - Mobil menü aç/kapa ([data-menu-dugmesi] + aria-controls ile bağlı nav)
 *   - Aktif gezinme bağlantısını işaretleme (aria-current="page")
 *   - Kaydırınca header gölgesi ([data-ust-bilgi])
 *   - Footer yılı ([data-yil])
 *   - Açık/kapalı rozeti ([data-acik-kapali]) ve bugünün saat satırı ([data-saat-grubu])
 *   - <dialog> yardımcıları ([data-diyalog-ac="id"], [data-diyalog-kapat], arka plana tıklayınca kapanma)
 */

const SAAT_DILIMI = 'Europe/Istanbul';
const VARSAYILAN_ZAMAN_ASIMI = 15000;

/* ==========================================================================
   API
   ========================================================================== */

/**
 * fetch sarmalayıcı. JSON gönderir/alır, aynı kökenli çerezleri taşır.
 *
 * @param {string} yol  Ör. '/api/menu', '/api/orders'
 * @param {object} [secenekler]  fetch seçenekleri + şunlar:
 *   - govde (veya body): Nesne verilirse JSON'a çevrilir ve Content-Type eklenir.
 *     Gövde varsa ve method verilmemişse method 'POST' olur.
 *   - zamanAsimi: ms (varsayılan 15000; 0 = sınırsız)
 *   - signal: İsteği iptal etmek için AbortSignal (iptalde AbortError fırlar)
 * @returns {Promise<any>} Çözümlenmiş JSON (boş yanıtta null)
 * @throws {Error} Hata mesajı sunucunun { hata } alanından gelir.
 *   hata.durum: HTTP durum kodu (ağ hatası/zaman aşımında 0), hata.veri: yanıt gövdesi
 *
 * Örnek:
 *   const { siparis } = await api('/api/orders', { govde: { tur: 'gel-al', ... } });
 *   await api(`/api/admin/orders/${id}`, { method: 'PATCH', govde: { durum: 'hazir' } });
 */
export async function api(yol, secenekler = {}) {
  const {
    govde,
    body,
    headers,
    zamanAsimi = VARSAYILAN_ZAMAN_ASIMI,
    signal,
    ...fetchSecenekleri
  } = secenekler;

  const basliklar = new Headers(headers || {});
  if (!basliklar.has('Accept')) basliklar.set('Accept', 'application/json');

  let gonderilecek = govde !== undefined ? govde : body;
  const hamGovde =
    typeof gonderilecek === 'string' ||
    gonderilecek instanceof FormData ||
    gonderilecek instanceof Blob ||
    gonderilecek instanceof URLSearchParams ||
    gonderilecek instanceof ArrayBuffer;

  if (gonderilecek != null && !hamGovde) {
    gonderilecek = JSON.stringify(gonderilecek);
    if (!basliklar.has('Content-Type')) basliklar.set('Content-Type', 'application/json');
  }

  const method = (fetchSecenekleri.method || (gonderilecek != null ? 'POST' : 'GET')).toUpperCase();

  const denetleyici = new AbortController();
  let zamanAsildi = false;
  const zamanlayici =
    zamanAsimi > 0
      ? setTimeout(() => {
          zamanAsildi = true;
          denetleyici.abort();
        }, zamanAsimi)
      : null;

  if (signal) {
    if (signal.aborted) denetleyici.abort(signal.reason);
    else signal.addEventListener('abort', () => denetleyici.abort(signal.reason), { once: true });
  }

  let yanit;
  try {
    yanit = await fetch(yol, {
      ...fetchSecenekleri,
      method,
      headers: basliklar,
      body: gonderilecek ?? undefined,
      credentials: 'same-origin',
      signal: denetleyici.signal,
    });
  } catch (sebep) {
    clearTimeout(zamanlayici);
    if (signal?.aborted) throw sebep; // çağıran iptal etti: AbortError olduğu gibi
    const hata = new Error(
      zamanAsildi
        ? 'Sunucu zamanında yanıt vermedi. Lütfen tekrar deneyin.'
        : 'Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.',
    );
    hata.durum = 0;
    hata.cause = sebep;
    throw hata;
  }

  let veri = null;
  let cozulemedi = false;
  try {
    const metin = await yanit.text();
    if (metin) {
      try {
        veri = JSON.parse(metin);
      } catch {
        cozulemedi = true;
      }
    }
  } finally {
    clearTimeout(zamanlayici);
  }

  if (!yanit.ok) {
    const sunucuMesaji = veri && typeof veri === 'object' && typeof veri.hata === 'string' ? veri.hata : '';
    const hata = new Error(sunucuMesaji || varsayilanHataMesaji(yanit.status));
    hata.durum = yanit.status;
    hata.veri = veri;
    throw hata;
  }

  if (cozulemedi) {
    const hata = new Error('Sunucudan beklenmeyen bir yanıt alındı.');
    hata.durum = yanit.status;
    throw hata;
  }

  return veri;
}

function varsayilanHataMesaji(durum) {
  if (durum === 400) return 'İstek geçersiz. Lütfen bilgileri kontrol edin.';
  if (durum === 401) return 'Bu işlem için oturum açmanız gerekiyor.';
  if (durum === 403) return 'Bu işlem için yetkiniz yok.';
  if (durum === 404) return 'Aradığınız kayıt bulunamadı.';
  if (durum === 409) return 'Bu işlem zaten yapılmış.';
  if (durum === 429) return 'Çok fazla istek gönderildi. Lütfen biraz bekleyin.';
  if (durum >= 500) return 'Sunucuda bir sorun oluştu. Lütfen biraz sonra tekrar deneyin.';
  return `İstek başarısız oldu (${durum}).`;
}

/* ==========================================================================
   Biçimlendirme
   ========================================================================== */

const paraBicimi = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });

/** Kuruş cinsinden tamsayıyı TL olarak biçimler: paraFormatla(9500) → "₺95,00" */
export function paraFormatla(kurus) {
  const sayi = Number(kurus);
  if (!Number.isFinite(sayi)) return '—';
  return paraBicimi.format(sayi / 100);
}

const saatBicimi = new Intl.DateTimeFormat('tr-TR', { timeZone: SAAT_DILIMI, hour: '2-digit', minute: '2-digit' });
const tarihSaatBicimi = new Intl.DateTimeFormat('tr-TR', {
  timeZone: SAAT_DILIMI,
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

/** ISO tarihi İstanbul saatine göre "14:30" biçiminde döndürür. */
export function saatFormatla(iso) {
  const tarih = new Date(iso);
  return Number.isNaN(tarih.getTime()) ? '—' : saatBicimi.format(tarih);
}

/** ISO tarihi "2 Aralık 14:30" biçiminde döndürür (İstanbul saati). */
export function tarihSaatFormatla(iso) {
  const tarih = new Date(iso);
  return Number.isNaN(tarih.getTime()) ? '—' : tarihSaatBicimi.format(tarih);
}

/** innerHTML'e konacak kullanıcı/sunucu metnini güvenli hale getirir. */
export function htmlKacis(metin) {
  return String(metin ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Türkçe karakterlere duyarsız arama için metni sadeleştirir:
 * küçük harf (tr), ı→i, ş→s, ğ→g, ü→u, ö→o, ç→c, fazla boşluklar tek boşluk.
 */
export function aramaIcinNormallestir(metin) {
  return String(metin ?? '')
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ==========================================================================
   Etiket / durum sözlükleri
   ========================================================================== */

const ETIKETLER = {
  imza: { ad: 'İmza', sinif: 'rozet--imza' },
  yeni: { ad: 'Yeni', sinif: 'rozet--yeni' },
  vegan: { ad: 'Vegan', sinif: 'rozet--vegan' },
  glutensiz: { ad: 'Glutensiz', sinif: 'rozet--glutensiz' },
};

/** Menü etiketinin Türkçe adı ve rozet sınıfı: etiketBilgisi('imza') → { ad: 'İmza', sinif: 'rozet--imza' } */
export function etiketBilgisi(etiket) {
  if (ETIKETLER[etiket]) return ETIKETLER[etiket];
  const ad = String(etiket ?? '').replace(/-/g, ' ');
  return { ad: ad.charAt(0).toLocaleUpperCase('tr') + ad.slice(1), sinif: 'rozet--notr' };
}

const DURUMLAR = {
  alindi: 'Alındı',
  hazirlaniyor: 'Hazırlanıyor',
  hazir: 'Hazır',
  'teslim-edildi': 'Teslim edildi',
  iptal: 'İptal edildi',
  acik: 'Açık',
  odendi: 'Ödendi',
};

/** Sipariş/hesap durumunun Türkçe adı ve rozet sınıfı: durumBilgisi('hazir') → { ad: 'Hazır', sinif: 'rozet--hazir' } */
export function durumBilgisi(durum) {
  return { ad: DURUMLAR[durum] ?? String(durum ?? ''), sinif: DURUMLAR[durum] ? `rozet--${durum}` : 'rozet--notr' };
}

/** Ödeme yöntemlerinin Türkçe adları. */
export const ODEME_YONTEMLERI = {
  'kart-online': 'Online kart',
  nakit: 'Nakit',
  'kart-kasada': 'Kasada kart',
};

/* ==========================================================================
   Menü verisi
   ========================================================================== */

let menuOnbellegi = null;

/**
 * /api/menu yanıtını bir kez çeker ve sayfa boyunca önbellekler.
 * Hata olursa önbellek temizlenir; tekrar çağırmak yeniden dener.
 * @param {{ yenile?: boolean }} [secenekler]  yenile: true → önbelleği yok say
 * @returns {Promise<{ kategoriler: {id, ad}[], urunler: object[], masaSayisi: number }>}
 *   Dönen nesneyi değiştirmeyin (paylaşılan önbellek).
 */
export function menuGetir({ yenile = false } = {}) {
  if (!menuOnbellegi || yenile) {
    menuOnbellegi = api('/api/menu')
      .then((veri) => {
        if (!veri || !Array.isArray(veri.kategoriler) || !Array.isArray(veri.urunler)) {
          throw new Error('Menü bilgisi okunamadı.');
        }
        return veri;
      })
      .catch((hata) => {
        menuOnbellegi = null;
        throw hata;
      });
  }
  return menuOnbellegi;
}

/** Kategori illüstrasyonunun yolu: kategoriGorseli('tatli') → '/img/kategori/tatli.svg' */
export function kategoriGorseli(kategoriId) {
  return `/img/kategori/${encodeURIComponent(kategoriId)}.svg`;
}

/**
 * Standart ürün kartı (<article class="urun-kart">) oluşturur.
 * @param {object} urun  /api/menu ürün nesnesi
 * @param {{ eylem?: Node|string, baslikSeviyesi?: number }} [secenekler]
 *   eylem: kartın altına eklenecek düğme/miktar seçici (Node veya HTML dizgisi)
 *   baslikSeviyesi: ürün adının başlık düzeyi (varsayılan 3 → <h3>)
 * @returns {HTMLElement}
 */
export function urunKarti(urun, { eylem = null, baslikSeviyesi = 3 } = {}) {
  const tukendi = urun.stokta === false;
  const h = Math.min(6, Math.max(2, Number(baslikSeviyesi) || 3));
  const etiketler = (Array.isArray(urun.etiketler) ? urun.etiketler : []).map((etiket) => {
    const bilgi = etiketBilgisi(etiket);
    return `<li class="rozet ${bilgi.sinif}">${htmlKacis(bilgi.ad)}</li>`;
  });
  if (tukendi) etiketler.unshift('<li class="rozet rozet--tukendi">Tükendi</li>');

  const kart = document.createElement('article');
  kart.className = tukendi ? 'urun-kart urun-kart--tukendi' : 'urun-kart';
  kart.dataset.urunId = urun.id;
  kart.innerHTML = `
    <div class="urun-kart__gorsel" data-kategori="${htmlKacis(urun.kategori)}">
      <img src="${kategoriGorseli(urun.kategori)}" alt="" width="72" height="72" loading="lazy" decoding="async">
    </div>
    <div class="urun-kart__govde">
      <div class="urun-kart__ust">
        <h${h} class="urun-kart__ad">${htmlKacis(urun.ad)}</h${h}>
        <p class="urun-kart__fiyat">${tukendi ? '<span class="ekran-okuyucu">Tükendi, fiyatı </span>' : ''}${paraFormatla(urun.fiyat)}</p>
      </div>
      ${urun.aciklama ? `<p class="urun-kart__aciklama">${htmlKacis(urun.aciklama)}</p>` : ''}
      ${etiketler.length ? `<ul class="urun-kart__etiketler" aria-label="Özellikler">${etiketler.join('')}</ul>` : ''}
    </div>`;

  if (eylem) {
    const alan = document.createElement('div');
    alan.className = 'urun-kart__eylem';
    if (typeof eylem === 'string') alan.innerHTML = eylem;
    else alan.append(eylem);
    kart.querySelector('.urun-kart__govde').append(alan);
  }
  return kart;
}

/* ==========================================================================
   Bildirim (toast)
   ========================================================================== */

const BILDIRIM_SIMGELERI = {
  bilgi: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  basari: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>',
  hata: '<path d="M12 3.5 2.8 19.5h18.4Z"/><path d="M12 10v4M12 17h.01"/>',
};

let bildirimAlani = null;

function bildirimAlaniniGetir() {
  if (bildirimAlani && document.body.contains(bildirimAlani)) return bildirimAlani;
  bildirimAlani = document.createElement('div');
  bildirimAlani.className = 'bildirim-alani';
  bildirimAlani.setAttribute('aria-live', 'polite');
  bildirimAlani.setAttribute('aria-relevant', 'additions');
  document.body.append(bildirimAlani);
  return bildirimAlani;
}

function hareketAzaltilmis() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Ekranın altında kısa bir bildirim gösterir (ekran okuyucuya da duyurulur).
 * @param {string} mesaj
 * @param {'bilgi'|'basari'|'hata'} [tur='bilgi']
 * @param {{ sure?: number }} [secenekler]  sure: ms (0 = kendiliğinden kapanmaz). Varsayılan 4.5 sn, hata 7 sn.
 * @returns {() => void} Bildirimi kapatan fonksiyon
 */
export function bildirimGoster(mesaj, tur = 'bilgi', { sure } = {}) {
  if (!BILDIRIM_SIMGELERI[tur]) tur = 'bilgi';
  const alan = bildirimAlaniniGetir();

  const oge = document.createElement('div');
  oge.className = `bildirim bildirim--${tur}`;
  oge.innerHTML = `
    <span class="bildirim__simge" aria-hidden="true"><svg class="simge" viewBox="0 0 24 24">${BILDIRIM_SIMGELERI[tur]}</svg></span>
    <p class="bildirim__metin"></p>
    <button type="button" class="bildirim__kapat" aria-label="Bildirimi kapat">
      <svg class="simge" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
    </button>`;
  oge.querySelector('.bildirim__metin').textContent = String(mesaj ?? '');

  // En fazla 3 bildirim: en eskisini kaldır
  while (alan.children.length >= 3) alan.firstElementChild.remove();
  alan.append(oge);

  const gosterimSuresi = sure ?? (tur === 'hata' ? 7000 : 4500);
  let zamanlayici = null;
  const baslat = (ms) => {
    clearTimeout(zamanlayici);
    if (ms > 0) zamanlayici = setTimeout(kapat, ms);
  };

  function kapat() {
    if (oge.dataset.kapaniyor) return;
    oge.dataset.kapaniyor = '1';
    clearTimeout(zamanlayici);
    if (hareketAzaltilmis()) {
      oge.remove();
      return;
    }
    oge.classList.add('bildirim--cikiyor');
    oge.addEventListener('animationend', () => oge.remove(), { once: true });
    setTimeout(() => oge.remove(), 400);
  }

  oge.querySelector('.bildirim__kapat').addEventListener('click', kapat);
  oge.addEventListener('mouseenter', () => clearTimeout(zamanlayici));
  oge.addEventListener('mouseleave', () => baslat(2000));
  oge.addEventListener('focusin', () => clearTimeout(zamanlayici));
  oge.addEventListener('focusout', () => baslat(2000));
  baslat(gosterimSuresi);
  return kapat;
}

/* ==========================================================================
   Form yardımcısı
   ========================================================================== */

let hataKimlikSayaci = 0;

/**
 * Bir form alanına hata mesajı yazar (mesaj boş/null ise temizler).
 * Girdinin en yakın .alan sarmalayıcısını kullanır; .alan__hata yoksa oluşturur,
 * aria-invalid ve aria-describedby'yi günceller.
 * @param {HTMLElement} girdi  input/select/textarea (veya fieldset)
 * @param {string|null} mesaj
 */
export function alanHatasi(girdi, mesaj) {
  if (!girdi) return;
  const alan = girdi.closest('.alan') || girdi.parentElement;
  let hataOgesi = alan.querySelector('.alan__hata');

  if (!mesaj) {
    girdi.removeAttribute('aria-invalid');
    alan.classList.remove('alan--hata');
    if (hataOgesi) {
      hataOgesi.textContent = '';
      hataOgesi.hidden = true;
    }
    return;
  }

  if (!hataOgesi) {
    hataOgesi = document.createElement('p');
    hataOgesi.className = 'alan__hata';
    alan.append(hataOgesi);
  }
  if (!hataOgesi.id) {
    hataKimlikSayaci += 1;
    hataOgesi.id = `${girdi.id || girdi.name || 'alan'}-hata-${hataKimlikSayaci}`;
  }
  hataOgesi.textContent = mesaj;
  hataOgesi.hidden = false;
  girdi.setAttribute('aria-invalid', 'true');
  alan.classList.add('alan--hata');

  const tanimlar = new Set((girdi.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
  tanimlar.add(hataOgesi.id);
  girdi.setAttribute('aria-describedby', [...tanimlar].join(' '));
}

/* ==========================================================================
   Çalışma saatleri
   ========================================================================== */

/** İşletmenin çalışma saatleri (İstanbul saati). Kapanış ertesi gün 01:00'dir. */
export const CALISMA_SAATLERI = {
  haftaIci: { acilis: '08:00', kapanis: '01:00' },
  haftaSonu: { acilis: '09:00', kapanis: '01:00' },
};

// Türkiye sabit UTC+3 kullanır. İş günü: İstanbul saatinden 05:00 çıkarılarak bulunan gün
// (kafe gece yarısından sonra da açık olduğu için 00:30 hâlâ bir önceki iş gününe aittir).
// 05:00 çıkarmak = UTC'den 2 saat çıkarmak (+3 - 5).
const ISTANBUL_FARKI_MS = 3 * 60 * 60 * 1000;
const IS_GUNU_KAYMASI_MS = 5 * 60 * 60 * 1000;
const IS_GUNU_BASLANGICI_DK = 5 * 60;

/**
 * İş gününün tarihi: "YYYY-MM-DD" (İstanbul, 05:00 kuralı). Sunucudaki bugununTarihi() ile aynı mantık.
 * @param {Date} [simdi=new Date()]
 */
export function isGunuTarihi(simdi = new Date()) {
  return new Date(simdi.getTime() + ISTANBUL_FARKI_MS - IS_GUNU_KAYMASI_MS).toISOString().slice(0, 10);
}

/**
 * Verilen anın İstanbul/iş günü bilgisi.
 * @returns {{ tarih: string, gun: number, dakika: number, isGunuDakikasi: number }}
 *   tarih: iş günü; gun: iş gününün haftanın günü (0=Pazar); dakika: İstanbul duvar saati (0-1439);
 *   isGunuDakikasi: iş günü başından beri dakika (00:30 → 1470; gece yarısını aşan kapanış 01:00 → 1500)
 */
export function isGunuBilgisi(simdi = new Date()) {
  const duvar = new Date(simdi.getTime() + ISTANBUL_FARKI_MS);
  const dakika = duvar.getUTCHours() * 60 + duvar.getUTCMinutes();
  const isGunu = new Date(simdi.getTime() + ISTANBUL_FARKI_MS - IS_GUNU_KAYMASI_MS);
  return {
    tarih: isGunu.toISOString().slice(0, 10),
    gun: isGunu.getUTCDay(),
    dakika,
    isGunuDakikasi: dakika < IS_GUNU_BASLANGICI_DK ? dakika + 1440 : dakika,
  };
}

const haftaSonuMu = (gun) => gun === 0 || gun === 6;
export const gununSaatleri = (gun) => (haftaSonuMu(gun) ? CALISMA_SAATLERI.haftaSonu : CALISMA_SAATLERI.haftaIci);
export const dakikaya = (ss) => {
  const [s, d] = ss.split(':').map(Number);
  return s * 60 + d;
};
/** Kapanış dakikası (iş günü başından); açılıştan küçükse ertesi gün sayılır: 01:00 → 1500 */
export function kapanisDakikasi(saatler) {
  const k = dakikaya(saatler.kapanis);
  return k <= dakikaya(saatler.acilis) ? k + 1440 : k;
}

/**
 * Verilen andaki açık/kapalı durumu (İstanbul saatine göre, iş gününe göre).
 * @param {Date} [tarih=new Date()]
 * @returns {{ acik: boolean, metin: string, kisaMetin: string }}
 */
export function calismaDurumu(tarih = new Date()) {
  const { gun, dakika, isGunuDakikasi } = isGunuBilgisi(tarih);
  const bugun = gununSaatleri(gun);
  if (isGunuDakikasi >= dakikaya(bugun.acilis) && isGunuDakikasi < kapanisDakikasi(bugun)) {
    return { acik: true, kisaMetin: 'Açık', metin: `Şu an açık · Kapanış ${bugun.kapanis}` };
  }
  if (isGunuDakikasi < dakikaya(bugun.acilis)) {
    return { acik: false, kisaMetin: 'Kapalı', metin: `Şu an kapalı · Bugün açılış ${bugun.acilis}` };
  }
  // Kapanıştan sonra: sonraki iş günü açılışı. Gece yarısından sonra (takvim günü değişmiş) hâlâ "bugün".
  const sonraki = gununSaatleri((gun + 1) % 7);
  const gunAdi = dakika < IS_GUNU_BASLANGICI_DK ? 'Bugün' : 'Yarın';
  return { acik: false, kisaMetin: 'Kapalı', metin: `Şu an kapalı · ${gunAdi} açılış ${sonraki.acilis}` };
}

function calismaRozetleriniGuncelle() {
  const durum = calismaDurumu();
  document.querySelectorAll('[data-acik-kapali]').forEach((oge) => {
    oge.dataset.durum = durum.acik ? 'acik' : 'kapali';
    oge.innerHTML = '<span class="acik-kapali__nokta" aria-hidden="true"></span><span></span>';
    oge.lastElementChild.textContent = durum.metin;
  });

  const grup = haftaSonuMu(isGunuBilgisi().gun) ? 'hafta-sonu' : 'hafta-ici';
  document.querySelectorAll('[data-saat-grubu]').forEach((oge) => {
    oge.classList.toggle('bugun', oge.dataset.saatGrubu === grup);
  });
}

/* ==========================================================================
   Sayfa başlatma (içe aktarıldığında bir kez)
   ========================================================================== */

function yoluSadelestir(yol) {
  let sade = yol.replace(/\/index(\.html)?$/, '/').replace(/\.html$/, '');
  if (sade.length > 1 && sade.endsWith('/')) sade = sade.slice(0, -1);
  return sade || '/';
}

function aktifBaglantiyiIsaretle() {
  const simdiki = yoluSadelestir(location.pathname);
  document.querySelectorAll('.ana-nav a[href]').forEach((baglanti) => {
    const hedef = new URL(baglanti.getAttribute('href'), location.href);
    if (hedef.origin === location.origin && yoluSadelestir(hedef.pathname) === simdiki) {
      baglanti.setAttribute('aria-current', 'page');
    } else {
      baglanti.removeAttribute('aria-current');
    }
  });
}

function mobilMenuyuBaslat() {
  const dugme = document.querySelector('[data-menu-dugmesi]');
  const nav = dugme && document.getElementById(dugme.getAttribute('aria-controls'));
  if (!dugme || !nav) return;
  const etiket = dugme.querySelector('.ekran-okuyucu');

  const acikMi = () => dugme.getAttribute('aria-expanded') === 'true';
  const ayarla = (acik) => {
    dugme.setAttribute('aria-expanded', String(acik));
    nav.classList.toggle('ana-nav--acik', acik);
    if (etiket) etiket.textContent = acik ? 'Menüyü kapat' : 'Menüyü aç';
  };

  dugme.addEventListener('click', () => ayarla(!acikMi()));
  nav.addEventListener('click', (olay) => {
    if (olay.target.closest('a')) ayarla(false);
  });
  document.addEventListener('keydown', (olay) => {
    if (olay.key === 'Escape' && acikMi()) {
      ayarla(false);
      dugme.focus();
    }
  });
  document.addEventListener('click', (olay) => {
    if (acikMi() && !nav.contains(olay.target) && !dugme.contains(olay.target)) ayarla(false);
  });
  window.matchMedia('(min-width: 880px)').addEventListener('change', (olay) => {
    if (olay.matches) ayarla(false);
  });
}

function ustBilgiGolgesiniBaslat() {
  const ustBilgi = document.querySelector('[data-ust-bilgi]');
  if (!ustBilgi) return;
  let bekliyor = false;
  const guncelle = () => {
    bekliyor = false;
    ustBilgi.classList.toggle('ust-bilgi--golgeli', window.scrollY > 4);
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!bekliyor) {
        bekliyor = true;
        requestAnimationFrame(guncelle);
      }
    },
    { passive: true },
  );
  guncelle();
}

function diyaloglariBaslat() {
  document.addEventListener('click', (olay) => {
    const kapatici = olay.target.closest('[data-diyalog-kapat]');
    if (kapatici) {
      kapatici.closest('dialog')?.close();
      return;
    }

    const acici = olay.target.closest('[data-diyalog-ac]');
    if (acici) {
      const diyalog = document.getElementById(acici.dataset.diyalogAc);
      if (diyalog && !diyalog.open) diyalog.showModal();
      return;
    }

    // Arka plana (backdrop) tıklama: hedef dialog'un kendisidir ve tıklama kutunun dışındadır
    const diyalog = olay.target;
    if (
      diyalog instanceof HTMLDialogElement &&
      diyalog.open &&
      diyalog.classList.contains('diyalog') &&
      !diyalog.hasAttribute('data-disari-kapatmaz') &&
      olay.detail > 0
    ) {
      const kutu = diyalog.getBoundingClientRect();
      const disarida =
        olay.clientX < kutu.left || olay.clientX > kutu.right || olay.clientY < kutu.top || olay.clientY > kutu.bottom;
      if (disarida) diyalog.close();
    }
  });
}

function baslat() {
  mobilMenuyuBaslat();
  aktifBaglantiyiIsaretle();
  ustBilgiGolgesiniBaslat();
  diyaloglariBaslat();

  const yil = String(new Date().getFullYear());
  document.querySelectorAll('[data-yil]').forEach((oge) => {
    oge.textContent = yil;
  });

  calismaRozetleriniGuncelle();
  setInterval(calismaRozetleriniGuncelle, 60 * 1000);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', baslat, { once: true });
} else {
  baslat();
}
