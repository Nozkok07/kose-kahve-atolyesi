/**
 * siparis.js — Gel-al online sipariş sayfası (/siparis.html).
 *
 * Akış: menü + sepet (sepet.js) → form → POST /api/orders (tur: "gel-al") →
 * (online ödeme seçildiyse) ödeme diyaloğu (odeme.js) → onay/takip görünümü (15 sn'de bir yenilenir).
 * Bugünkü siparişlerin (id, hesapId, tarih) kaydı localStorage'da tutulur: "Siparişlerim".
 * Not: GET /api/orders/:id yanıtında hesapId yoktur; hesap kimliği yalnızca POST yanıtından alınır.
 */
import { alanHatasi, api, bildirimGoster, calismaDurumu, dakikaya, durumBilgisi, gununSaatleri, htmlKacis, isGunuBilgisi, isGunuTarihi, kapanisDakikasi, ODEME_YONTEMLERI, paraFormatla, saatFormatla } from './ortak.js';
import { odemeDiyaloguAc } from './odeme.js';
import { basligaOdakla, depo, SEPET_SINIRLARI, sepetOlustur, siparisSayfasiniKur } from './sepet.js';

const SIPARIS_ANAHTARI = 'kka-siparisler';
const SEPET_ANAHTARI = 'kka-sepet-gelal';
const YOKLAMA_ARALIGI = 15000;
const BITMIS_DURUMLAR = ['teslim-edildi', 'iptal'];

const $ = (sel) => document.querySelector(sel);
const el = {
  form: $('[data-siparis-formu]'),
  gonder: $('[data-gonder]'),
  formHata: $('[data-form-hata]'),
  ad: $('[data-alan="ad"]'),
  telefon: $('[data-alan="telefon"]'),
  saat: $('[data-alan="teslimSaati"]'),
  not: $('[data-alan="not"]'),
  notSayac: $('[data-not-sayac]'),
  kapaliUyari: $('[data-kapali-uyari]'),
  kapaliMetin: $('[data-kapali-metin]'),
  siparislerim: $('[data-siparislerim]'),
  siparislerimListe: $('[data-siparislerim-liste]'),
  siparisGorunumu: $('[data-siparis-gorunumu]'),
  onay: $('[data-onay]'),
  onayIcerik: $('[data-onay-icerik]'),
  baslik: $('.sip-baslik'),
};

const sepet = sepetOlustur(SEPET_ANAHTARI);
const ui = siparisSayfasiniKur({ sepet });

/* ==========================================================================
   Kayıtlı siparişler (localStorage)
   ========================================================================== */
function kayitlariOku() {
  const bugun = isGunuTarihi();
  const ham = depo.jsonOku(SIPARIS_ANAHTARI);
  const liste = (Array.isArray(ham) ? ham : []).filter((k) => k && typeof k.id === 'string' && k.tarih === bugun);
  return liste.slice(0, 10);
}
function kayitlariYaz(liste) {
  depo.jsonYaz(SIPARIS_ANAHTARI, liste.slice(0, 10));
}
function kayitEkleVeyaGuncelle(kayit) {
  const liste = kayitlariOku().filter((k) => k.id !== kayit.id);
  kayitlariYaz([kayit, ...liste]);
}
function kayitSil(id) {
  kayitlariYaz(kayitlariOku().filter((k) => k.id !== id));
}
const kayitBul = (id) => kayitlariOku().find((k) => k.id === id);
function kayitGuncelle(id, yama) {
  const kayit = kayitBul(id);
  if (kayit) kayitEkleVeyaGuncelle({ ...kayit, ...yama });
}

/* ==========================================================================
   Kafe durumu uyarısı (siparişi ENGELLEMEZ)
   ========================================================================== */
function kapaliUyarisiniGuncelle() {
  const durum = calismaDurumu();
  el.kapaliUyari.hidden = durum.acik;
  if (!durum.acik) {
    el.kapaliMetin.textContent = `${durum.metin}. Yine de sipariş verebilirsiniz; siparişiniz kafe açıldığında hazırlanır.`;
  }
}
kapaliUyarisiniGuncelle();
setInterval(kapaliUyarisiniGuncelle, 60000);

/* ==========================================================================
   Teslim saati seçenekleri (İstanbul saati, 15 dk adımlarla kapanışa — ertesi gün 01:00 — kadar)
   ========================================================================== */
const ssdd = (dk) => {
  const g = dk % 1440; // gece yarısını geçen dilimler: 1470 → "00:30"
  return `${String(Math.floor(g / 60)).padStart(2, '0')}:${String(g % 60).padStart(2, '0')}`;
};

function teslimSaatleriniDoldur() {
  const { gun, isGunuDakikasi } = isGunuBilgisi();
  let saatler = gununSaatleri(gun);
  let simdi = isGunuDakikasi;
  // Bugünkü kapanıştan sonra (01:00–05:00) bir sonraki iş gününün açılışından itibaren sun.
  if (simdi >= kapanisDakikasi(saatler)) {
    saatler = gununSaatleri((gun + 1) % 7);
    simdi = -Infinity;
  }
  const kapanis = kapanisDakikasi(saatler);
  const baslangic = Math.max(Math.ceil((simdi + 15) / 15) * 15, dakikaya(saatler.acilis));
  const secili = el.saat.value;
  const secenekler = [new Option('En kısa sürede', '')];
  for (let t = baslangic; t <= kapanis; t += 15) secenekler.push(new Option(ssdd(t), ssdd(t)));
  el.saat.replaceChildren(...secenekler);
  el.saat.value = [...el.saat.options].some((o) => o.value === secili) ? secili : '';
}
teslimSaatleriniDoldur();
setInterval(teslimSaatleriniDoldur, 60000);

/* ==========================================================================
   Form
   ========================================================================== */
const alanlar = { ad: el.ad, telefon: el.telefon, teslimSaati: el.saat, not: el.not };
let gonderiliyor = false;

for (const girdi of [el.ad, el.telefon, el.saat, el.not]) {
  girdi.addEventListener('input', () => {
    alanHatasi(girdi, null);
    formHatasi(null);
  });
}
el.not.addEventListener('input', () => {
  el.notSayac.textContent = `${el.not.value.length} / ${SEPET_SINIRLARI.azamiNot}`;
});

function formHatasi(mesaj) {
  el.formHata.hidden = !mesaj;
  el.formHata.textContent = mesaj || '';
}

function formuDogrula() {
  let ilk = null;
  const hata = (girdi, mesaj) => {
    alanHatasi(girdi, mesaj);
    ilk ??= girdi;
  };
  const ad = el.ad.value.trim();
  if (!ad) hata(el.ad, 'Adınızı girin.');
  else if (ad.length > 60) hata(el.ad, 'Ad en fazla 60 karakter olabilir.');

  const telefon = el.telefon.value.trim();
  const rakam = telefon.replace(/\D/g, '').length;
  if (!telefon) hata(el.telefon, 'Telefon numaranızı girin.');
  else if (!/^[+\d\s()-]+$/.test(telefon) || rakam < 7 || rakam > 15) hata(el.telefon, 'Geçerli bir telefon numarası girin (ör. 0532 123 45 67).');

  if (el.not.value.trim().length > SEPET_SINIRLARI.azamiNot) hata(el.not, `Not en fazla ${SEPET_SINIRLARI.azamiNot} karakter olabilir.`);
  return ilk;
}

el.form.addEventListener('submit', async (olay) => {
  olay.preventDefault();
  if (gonderiliyor) return;
  formHatasi(null);
  Object.values(alanlar).forEach((g) => alanHatasi(g, null));

  if (sepet.bos()) {
    formHatasi('Sepetiniz boş. Önce menüden en az bir ürün ekleyin.');
    bildirimGoster('Sepetiniz boş. Önce menüden ürün ekleyin.', 'hata');
    return;
  }
  const ilkHata = formuDogrula();
  if (ilkHata) {
    ilkHata.focus();
    return;
  }

  const odemeTercihi = el.form.elements.odeme.value === 'kasada' ? 'kasada' : 'online';
  const govde = {
    tur: 'gel-al',
    musteri: { ad: el.ad.value.trim(), telefon: el.telefon.value.trim() },
    kalemler: sepet.siparisKalemleri(),
  };
  if (el.saat.value) govde.teslimSaati = el.saat.value;
  if (el.not.value.trim()) govde.not = el.not.value.trim();

  gonderiliyor = true;
  el.gonder.setAttribute('aria-busy', 'true');
  el.gonder.disabled = true;
  try {
    const { siparis, hesap } = await api('/api/orders', { govde });
    sepet.temizle();
    el.not.value = '';
    el.notSayac.textContent = `0 / ${SEPET_SINIRLARI.azamiNot}`;
    kayitEkleVeyaGuncelle({ id: siparis.id, hesapId: hesap.id, tarih: isGunuTarihi(), ad: siparis.musteri?.ad ?? govde.musteri.ad, toplam: siparis.toplam, odeme: odemeTercihi });
    ui.diyalogKapat();
    await onayiGoster({ siparis, hesap, odemeTercihi });
    if (odemeTercihi === 'online') await onlineOde();
  } catch (hata) {
    sunucuHatasiniGoster(hata);
  } finally {
    gonderiliyor = false;
    el.gonder.removeAttribute('aria-busy');
    el.gonder.disabled = false;
  }
});

function sunucuHatasiniGoster(hata) {
  const mesaj = hata?.message || 'Sipariş gönderilemedi.';
  const m = mesaj.toLocaleLowerCase('tr');
  let hedef = null;
  if (hata?.durum === 400) {
    if (m.includes('müşteri adı')) hedef = el.ad;
    else if (m.includes('telefon')) hedef = el.telefon;
    else if (m.includes('teslim saati')) hedef = el.saat;
    else if (m.startsWith('sipariş notu')) hedef = el.not;
    if (m.includes('stokta yok') || m.includes('menüde bulunmayan')) ui.yenidenYukle();
  }
  if (hedef) {
    alanHatasi(hedef, mesaj);
    hedef.focus();
  } else {
    formHatasi(mesaj);
  }
  bildirimGoster(mesaj, 'hata');
}

/* ==========================================================================
   Onay / takip görünümü
   ========================================================================== */
const onay = { siparis: null, hesapId: null, hesap: null, tercih: 'online', zamanlayici: null, sonGuncelleme: null, imza: '', durumHatasi: null };

async function onayiGoster({ siparis, hesap, hesapId, odemeTercihi }) {
  durdur();
  Object.assign(onay, {
    siparis,
    hesapId: hesap?.id ?? hesapId ?? null,
    hesap: hesap ?? null,
    tercih: odemeTercihi || 'online',
    sonGuncelleme: new Date(),
    imza: '',
    durumHatasi: null,
  });
  el.siparisGorunumu.hidden = true;
  el.siparislerim.hidden = true;
  ui.cubukGizle(true);
  el.baslik.hidden = false;
  el.onay.hidden = false;
  onayiCiz(true);
  window.scrollTo({ top: 0, behavior: 'auto' });
  zamanlayiciKur();
}

function onayImzasi() {
  return [onay.siparis?.durum, onay.hesap?.durum, onay.hesap?.odeme?.yontem, onay.tercih, onay.durumHatasi].join('|');
}

let sonOnayHtml = null;
function onayiCiz(odakla = false) {
  const { siparis, hesap } = onay;
  const durum = durumBilgisi(siparis.durum);
  const iptal = siparis.durum === 'iptal';
  const odendi = hesap?.durum === 'odendi';

  let odemeHtml = '';
  if (iptal) {
    odemeHtml = '<div class="uyari-kutusu uyari-kutusu--hata"><p><strong>Sipariş iptal edildi.</strong> Ödeme alınmaz; bir sorun olduğunu düşünüyorsanız kasada görevliye sorun.</p></div>';
  } else if (odendi) {
    const yontem = ODEME_YONTEMLERI[hesap.odeme?.yontem] ?? 'Kart';
    odemeHtml = `<div class="uyari-kutusu uyari-kutusu--basari"><p><strong>Ödemeniz alındı.</strong> ${htmlKacis(yontem)} ile ödendi${hesap.odeme?.tarih ? ` (${htmlKacis(saatFormatla(hesap.odeme.tarih))})` : ''}.</p></div>`;
  } else if (onay.tercih === 'kasada') {
    odemeHtml = `<div class="uyari-kutusu uyari-kutusu--bilgi"><div><strong class="uyari-kutusu__baslik">Kasada ödeyeceksiniz</strong><p>Siparişinizi alırken kasada ödeme yapabilirsiniz.</p></div></div>
      <div class="satir onay-eylemler"><button class="dugme dugme--ikincil" type="button" data-onay-eylem="online-ode">Bunun yerine şimdi online öde</button></div>`;
  } else {
    odemeHtml = `<div class="uyari-kutusu uyari-kutusu--uyari"><div><strong class="uyari-kutusu__baslik">Ödeme henüz tamamlanmadı</strong><p>Siparişiniz geçerli. Şimdi online ödeyebilir ya da kasada ödemeyi seçebilirsiniz.</p></div></div>
      <div class="satir onay-eylemler">
        <button class="dugme dugme--birincil" type="button" data-onay-eylem="online-ode">Tekrar dene</button>
        <button class="dugme dugme--ikincil" type="button" data-onay-eylem="kasada-ode">Kasada öderim</button>
      </div>`;
  }

  const kalemler = siparis.kalemler
    .map(
      (k) => `<li class="ozet-satir"><span class="ozet-satir__ad">${htmlKacis(k.adet)} × ${htmlKacis(k.ad)}${k.not ? `<small class="ozet-satir__not">${htmlKacis(k.not)}</small>` : ''}</span><span class="ozet-satir__tutar">${paraFormatla(k.tutar)}</span></li>`,
    )
    .join('');

  const mesaj = {
    alindi: 'Siparişiniz alındı; birazdan hazırlamaya başlayacağız.',
    hazirlaniyor: 'Siparişiniz hazırlanıyor.',
    hazir: 'Siparişiniz hazır! Kasadan teslim alabilirsiniz.',
    'teslim-edildi': 'Siparişiniz teslim edildi. Afiyet olsun!',
    iptal: 'Siparişiniz iptal edildi.',
  }[siparis.durum] ?? '';

  const onayHtml = `
    <article class="kart kart--vurgulu onay-karti">
      <div class="kart__govde yigin yigin--genis">
        <div>
          <p class="ust-baslik">${iptal ? 'Sipariş iptal edildi' : 'Siparişiniz alındı'}</p>
          <h2 id="onay-baslik" tabindex="-1">Sipariş <span class="onay-no">${htmlKacis(siparis.id)}</span></h2>
          <div class="satir onay-rozetler">
            <span class="rozet rozet--nokta rozet--buyuk ${durum.sinif}">${htmlKacis(durum.ad)}</span>
            <span class="rozet rozet--buyuk ${odendi ? 'rozet--odendi' : 'rozet--acik'}">${odendi ? 'Ödendi' : 'Ödeme bekliyor'}</span>
          </div>
          <p class="onay-durum-metni" role="status">${htmlKacis(mesaj)}</p>
        </div>

        <dl class="onay-bilgi">
          <div><dt>Ad</dt><dd>${htmlKacis(siparis.musteri?.ad ?? '')}</dd></div>
          <div><dt>Teslim saati</dt><dd>${siparis.teslimSaati ? htmlKacis(siparis.teslimSaati) : 'En kısa sürede'}</dd></div>
        </dl>

        <ul class="ozet-liste" aria-label="Sipariş kalemleri">
          ${kalemler}
          <li class="ozet-satir ozet-satir--toplam"><span>Toplam</span><span class="ozet-satir__tutar">${paraFormatla(siparis.toplam)}</span></li>
        </ul>
        ${siparis.not ? `<p class="metin-kucuk"><strong>Sipariş notu:</strong> ${htmlKacis(siparis.not)}</p>` : ''}

        ${odemeHtml}

        <p class="metin-kucuk metin-ikincil" data-onay-guncelleme></p>
        <div class="satir onay-eylemler">
          <button class="dugme dugme--ikincil" type="button" data-onay-eylem="yeni">Yeni sipariş ver</button>
          <a class="dugme dugme--hayalet" href="/menu.html">Menüye dön</a>
        </div>
      </div>
    </article>`;
  if (onayHtml !== sonOnayHtml) {
    sonOnayHtml = onayHtml;
    el.onayIcerik.innerHTML = onayHtml;
  }
  onay.imza = onayImzasi();
  guncellemeMetniniYaz();
  if (odakla) basligaOdakla('onay-baslik');
}

function guncellemeMetniniYaz() {
  const yer = $('[data-onay-guncelleme]');
  if (!yer || !onay.siparis) return;
  const bitti = BITMIS_DURUMLAR.includes(onay.siparis.durum);
  yer.textContent = `Son güncelleme: ${saatFormatla(onay.sonGuncelleme.toISOString())}${bitti ? '' : ' · Durum 15 saniyede bir kendiliğinden yenilenir.'}${onay.durumHatasi ? ` ${onay.durumHatasi}` : ''}`;
}

el.onayIcerik.addEventListener('click', async (olay) => {
  const dugme = olay.target.closest('[data-onay-eylem]');
  if (!dugme) return;
  const eylem = dugme.dataset.onayEylem;
  if (eylem === 'yeni') formGorunumunaDon();
  else if (eylem === 'kasada-ode') {
    onay.tercih = 'kasada';
    kayitGuncelle(onay.siparis.id, { odeme: 'kasada' });
    onayiCiz();
    $('[data-onay-eylem="online-ode"]')?.focus();
    bildirimGoster('Tamam, siparişinizi alırken kasada ödeyebilirsiniz.', 'basari');
  } else if (eylem === 'online-ode') {
    dugme.setAttribute('aria-busy', 'true');
    await onlineOde();
  }
});

async function onlineOde() {
  if (!onay.hesapId || onay.hesap?.durum === 'odendi') return;
  const odenmis = await odemeDiyaloguAc({ hesapId: onay.hesapId, tutar: onay.siparis.toplam });
  if (odenmis) {
    onay.hesap = odenmis;
    onay.tercih = 'online';
    kayitGuncelle(onay.siparis.id, { odeme: 'online' });
    onayiCiz();
    bildirimGoster('Ödemeniz alındı. Teşekkürler!', 'basari');
  } else {
    onayiCiz();
  }
  basligaOdakla('onay-baslik');
}

function formGorunumunaDon() {
  durdur();
  onay.siparis = null;
  el.onay.hidden = true;
  el.siparisGorunumu.hidden = false;
  ui.cubukGizle(false);
  siparislerimiGuncelle();
  window.scrollTo({ top: 0, behavior: 'auto' });
  $('#sayfa-baslik')?.setAttribute('tabindex', '-1');
  $('#sayfa-baslik')?.focus({ preventScroll: true });
}

/* --- Durum takibi --- */
function zamanlayiciKur() {
  durdur();
  if (BITMIS_DURUMLAR.includes(onay.siparis.durum)) return;
  onay.zamanlayici = setInterval(() => {
    if (!document.hidden) durumuYokla();
  }, YOKLAMA_ARALIGI);
}
function durdur() {
  clearInterval(onay.zamanlayici);
  onay.zamanlayici = null;
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && onay.zamanlayici) durumuYokla();
});

let yoklaniyor = false;
async function durumuYokla() {
  if (yoklaniyor || !onay.siparis) return;
  yoklaniyor = true;
  const id = onay.siparis.id;
  try {
    const { siparis } = await api(`/api/orders/${encodeURIComponent(id)}`);
    if (onay.siparis?.id !== id) return;
    const onceki = onay.siparis.durum;
    // Telefon ve hesapId yanıtta yoktur; mevcut verileri koru
    onay.siparis = { ...onay.siparis, ...siparis, musteri: siparis.musteri ?? onay.siparis.musteri };
    if (onay.hesapId && onay.hesap?.durum !== 'odendi') {
      try {
        const { hesap } = await api(`/api/bills/${encodeURIComponent(onay.hesapId)}`);
        onay.hesap = hesap;
      } catch {
        /* ödeme durumu bir sonraki turda tekrar denenir */
      }
    }
    onay.durumHatasi = null;
    onay.sonGuncelleme = new Date();
    if (onceki !== onay.siparis.durum) {
      const ad = durumBilgisi(onay.siparis.durum).ad;
      bildirimGoster(`Sipariş durumu: ${ad}`, onay.siparis.durum === 'iptal' ? 'hata' : 'bilgi');
    }
    if (onayImzasi() !== onay.imza) onayiCiz();
    else guncellemeMetniniYaz();
    if (BITMIS_DURUMLAR.includes(onay.siparis.durum)) durdur();
  } catch (hata) {
    if (hata.durum === 404) {
      durdur();
      kayitSil(id);
      onay.durumHatasi = 'Sipariş kaydı artık bulunamıyor.';
    } else {
      onay.durumHatasi = 'Durum şu an yenilenemedi, tekrar denenecek.';
    }
    guncellemeMetniniYaz();
  } finally {
    yoklaniyor = false;
  }
}

/* ==========================================================================
   Siparişlerim (bugünkü siparişler)
   ========================================================================== */
async function siparislerimiGuncelle() {
  const kayitlar = kayitlariOku();
  el.siparislerim.hidden = kayitlar.length === 0;
  if (!kayitlar.length) return;
  el.siparislerimListe.replaceChildren(
    ...kayitlar.map((k) => {
      const li = document.createElement('li');
      li.dataset.siparisId = k.id;
      li.innerHTML = `<button class="siparislerim-oge" type="button" data-takip="${htmlKacis(k.id)}">
          <span class="siparislerim-oge__no">${htmlKacis(k.id)}</span>
          <span class="siparislerim-oge__tutar">${paraFormatla(k.toplam)}</span>
          <span class="rozet rozet--notr" data-durum-rozeti>Yükleniyor…</span>
        </button>`;
      return li;
    }),
  );
  await Promise.all(
    kayitlar.slice(0, 5).map(async (k) => {
      const li = el.siparislerimListe.querySelector(`[data-siparis-id="${CSS.escape(k.id)}"]`);
      const rozet = li?.querySelector('[data-durum-rozeti]');
      try {
        const { siparis } = await api(`/api/orders/${encodeURIComponent(k.id)}`);
        const d = durumBilgisi(siparis.durum);
        if (rozet) {
          rozet.className = `rozet rozet--nokta ${d.sinif}`;
          rozet.textContent = d.ad;
        }
      } catch (hata) {
        if (hata.durum === 404) {
          kayitSil(k.id);
          li?.remove();
        } else if (rozet) rozet.textContent = 'Durum alınamadı';
      }
    }),
  );
  el.siparislerim.hidden = el.siparislerimListe.children.length === 0;
}

el.siparislerimListe.addEventListener('click', async (olay) => {
  const dugme = olay.target.closest('[data-takip]');
  if (!dugme) return;
  const kayit = kayitBul(dugme.dataset.takip);
  if (!kayit) return;
  dugme.disabled = true;
  try {
    const { siparis } = await api(`/api/orders/${encodeURIComponent(kayit.id)}`);
    let hesap = null;
    try {
      ({ hesap } = await api(`/api/bills/${encodeURIComponent(kayit.hesapId)}`));
    } catch {
      /* hesap alınamazsa ödeme durumu bilinmez; yalnızca sipariş gösterilir */
    }
    await onayiGoster({ siparis, hesap, hesapId: kayit.hesapId, odemeTercihi: kayit.odeme });
  } catch (hata) {
    if (hata.durum === 404) {
      kayitSil(kayit.id);
      siparislerimiGuncelle();
    }
    bildirimGoster(hata.message, 'hata');
  } finally {
    dugme.disabled = false;
  }
});

siparislerimiGuncelle();
