/**
 * masa.js — Masadan sipariş + kalkarken ödeme (/masa.html?masa=N).
 *   Masa numarası yoksa/geçersizse masa seçici gösterilir (masa siteden seçilir).
 *
 * - "Sipariş ver": menü + sepet (sepet.js) → POST /api/orders (tur: "masa"). Yanıttaki hesap.id her zaman
 *   `kka-hesap-masa-N` anahtarına (iş gününün tarihiyle) yazılır; farklı günden kalan kayıt yok sayılır.
 * - "Hesabım": GET /api/bills/:id → tüm siparişler, durumlar, hesap toplamı; 15 sn'de bir yenilenir.
 *   "Hesabı öde" → odeme.js; hesap ödenince (online ya da personel kasada) teşekkür/fiş görünümü, kayıt temizlenir.
 */
import { alanHatasi, api, bildirimGoster, durumBilgisi, htmlKacis, isGunuTarihi, menuGetir, ODEME_YONTEMLERI, paraFormatla, saatFormatla } from './ortak.js';
import { odemeDiyaloguAc } from './odeme.js';
import { basligaOdakla, depo, SEPET_SINIRLARI, sepetOlustur, siparisSayfasiniKur } from './sepet.js';

const YOKLAMA_ARALIGI = 15000;
const $ = (sel) => document.querySelector(sel);

const el = {
  baslik: $('[data-masa-baslik]'),
  giris: $('[data-masa-giris]'),
  hata: $('[data-masa-hata]'),
  hataBaslik: $('[data-masa-hata-baslik]'),
  hataMetni: $('[data-masa-hata-metni]'),
  yeniden: $('[data-masa-yeniden]'),
  uygulama: $('[data-masa-uygulama]'),
  degistir: $('[data-masa-degistir]'),
  secici: $('[data-masa-secici]'),
  seciciUyari: $('[data-masa-secici-uyari]'),
  seciciUyariMetni: $('[data-masa-secici-uyari-metni]'),
  seciciListe: $('[data-masa-secici-liste]'),
};

function hataEkrani({ baslik, metin, yenidenDene = false }) {
  el.uygulama.hidden = true;
  el.giris.hidden = true;
  el.hata.hidden = false;
  el.hataBaslik.textContent = baslik;
  el.hataMetni.textContent = metin;
  el.yeniden.hidden = !yenidenDene;
  const ana = $('#ana-icerik');
  ana.querySelectorAll('.alt-cubuk').forEach((c) => (c.hidden = true));
  document.querySelector('[data-sepet-cubuk]').hidden = true;
}

function seciciGoster(masaSayisi, uyari = '') {
  el.uygulama.hidden = true;
  el.hata.hidden = true;
  el.degistir.hidden = true;
  el.baslik.textContent = 'Masa seçin';
  el.giris.textContent = 'Siparişiniz doğrudan masanıza gelsin diye önce masanızı seçin.';
  document.title = 'Masa seçin · Köşe Kahve Atölyesi';
  el.seciciUyari.hidden = !uyari;
  el.seciciUyariMetni.textContent = uyari;
  el.seciciListe.replaceChildren(
    ...Array.from({ length: masaSayisi }, (_, i) => {
      const n = i + 1;
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.className = 'masa-secici__dugme';
      a.href = `/masa.html?masa=${n}`;
      a.setAttribute('aria-label', `Masa ${n}`);
      a.innerHTML = '<span class="masa-secici__etiket" aria-hidden="true">Masa</span><span class="masa-secici__no" aria-hidden="true"></span>';
      a.lastElementChild.textContent = String(n);
      li.append(a);
      return li;
    }),
  );
  el.secici.hidden = false;
  const ana = $('#ana-icerik');
  ana.querySelectorAll('.alt-cubuk').forEach((c) => (c.hidden = true));
  document.querySelector('[data-sepet-cubuk]').hidden = true;
}

async function baslat() {
  const ham = new URLSearchParams(location.search).get('masa');
  const masa = ham !== null && /^\d{1,3}$/.test(ham.trim()) ? Number(ham.trim()) : NaN;
  let menu;
  try {
    menu = await menuGetir();
  } catch (hata) {
    hataEkrani({ baslik: 'Sayfa yüklenemedi', metin: hata.message || 'Bağlantınızı kontrol edip tekrar deneyin.', yenidenDene: true });
    return;
  }
  const masaSayisi = Number(menu.masaSayisi) || 12;
  if (ham === null || ham.trim() === '') {
    seciciGoster(masaSayisi);
    return;
  }
  if (!Number.isInteger(masa) || masa < 1 || masa > masaSayisi) {
    seciciGoster(masaSayisi, 'Böyle bir masa yok, lütfen listeden seçin.');
    return;
  }
  el.baslik.textContent = `Masa ${masa}`;
  el.degistir.hidden = false;
  document.title = `Masa ${masa} · Köşe Kahve Atölyesi`;
  el.hata.hidden = true;
  el.secici.hidden = true;
  el.uygulama.hidden = false;
  masaUygulamasi(masa);
}

el.yeniden.addEventListener('click', () => location.reload());

/* ==========================================================================
   Masa uygulaması
   ========================================================================== */
function masaUygulamasi(masa) {
  const sepet = sepetOlustur(`kka-sepet-masa-${masa}`);
  const ui = siparisSayfasiniKur({ sepet });
  const HESAP_ANAHTARI = `kka-hesap-masa-${masa}`;

  const form = $('[data-siparis-formu]');
  const gonder = $('[data-gonder]');
  const formHata = $('[data-form-hata]');
  const notGirdisi = $('[data-alan="not"]');
  const notSayac = $('[data-not-sayac]');
  const hesapKutusu = $('[data-hesap-icerik]');
  const hesapSayisi = $('[data-hesap-sayi]');
  const sekmeler = [...document.querySelectorAll('[data-sekme]')];
  const paneller = { siparis: $('#panel-siparis'), hesap: $('#panel-hesap') };

  const durum = {
    hesapId: null,
    hesap: null,
    siparisler: [],
    fis: null, // ödenmiş hesap görünümü (bellekte)
    sonGuncelleme: null,
    yuklendi: false,
    hata: null,
    aktifSekme: 'siparis',
    ilkYukleme: true,
  };

  /* --- Kayıtlı hesap kimliği --- */
  function kayitliHesapId() {
    const kayit = depo.jsonOku(HESAP_ANAHTARI);
    if (!kayit || typeof kayit.hesapId !== 'string') return null;
    if (kayit.tarih !== isGunuTarihi()) {
      depo.sil(HESAP_ANAHTARI);
      return null;
    }
    return kayit.hesapId;
  }
  function hesapIdYaz(id) {
    depo.jsonYaz(HESAP_ANAHTARI, { hesapId: id, tarih: isGunuTarihi() });
    durum.hesapId = id;
  }
  function hesabiUnut() {
    depo.sil(HESAP_ANAHTARI);
    durum.hesapId = null;
    durum.hesap = null;
    durum.siparisler = [];
  }
  durum.hesapId = kayitliHesapId();

  /* --- Sekmeler --- */
  function sekmeSec(ad, { odak = false } = {}) {
    durum.aktifSekme = ad;
    for (const s of sekmeler) {
      const secili = s.dataset.sekme === ad;
      s.setAttribute('aria-selected', String(secili));
      s.tabIndex = secili ? 0 : -1;
      if (secili && odak) s.focus();
    }
    paneller.siparis.hidden = ad !== 'siparis';
    paneller.hesap.hidden = ad !== 'hesap';
    ui.cubukGizle(ad !== 'siparis');
    if (ad === 'hesap' && durum.hesapId) hesabiYukle({ sessiz: true });
    if (ad !== 'siparis') ui.diyalogKapat();
  }
  sekmeler.forEach((s, i) => {
    s.addEventListener('click', () => sekmeSec(s.dataset.sekme));
    s.addEventListener('keydown', (olay) => {
      const yon = olay.key === 'ArrowRight' ? 1 : olay.key === 'ArrowLeft' ? -1 : 0;
      if (olay.key === 'Home' || olay.key === 'End') {
        olay.preventDefault();
        sekmeSec(sekmeler[olay.key === 'Home' ? 0 : sekmeler.length - 1].dataset.sekme, { odak: true });
      } else if (yon) {
        olay.preventDefault();
        sekmeSec(sekmeler[(i + yon + sekmeler.length) % sekmeler.length].dataset.sekme, { odak: true });
      }
    });
  });

  /* --- Sipariş notu sayacı --- */
  notGirdisi.addEventListener('input', () => {
    alanHatasi(notGirdisi, null);
    formHatasi(null);
    notSayac.textContent = `${notGirdisi.value.length} / ${SEPET_SINIRLARI.azamiNot}`;
  });
  function formHatasi(mesaj) {
    formHata.hidden = !mesaj;
    formHata.textContent = mesaj || '';
  }

  /* --- Sipariş gönderme --- */
  let gonderiliyor = false;
  form.addEventListener('submit', async (olay) => {
    olay.preventDefault();
    if (gonderiliyor) return;
    formHatasi(null);
    alanHatasi(notGirdisi, null);
    if (sepet.bos()) {
      formHatasi('Sepetiniz boş. Önce menüden en az bir ürün ekleyin.');
      bildirimGoster('Sepetiniz boş. Önce menüden ürün ekleyin.', 'hata');
      return;
    }
    if (notGirdisi.value.trim().length > SEPET_SINIRLARI.azamiNot) {
      alanHatasi(notGirdisi, `Not en fazla ${SEPET_SINIRLARI.azamiNot} karakter olabilir.`);
      notGirdisi.focus();
      return;
    }
    const govde = { tur: 'masa', masa, kalemler: sepet.siparisKalemleri() };
    if (notGirdisi.value.trim()) govde.not = notGirdisi.value.trim();

    gonderiliyor = true;
    gonder.setAttribute('aria-busy', 'true');
    gonder.disabled = true;
    try {
      const { siparis, hesap } = await api('/api/orders', { govde });
      hesapIdYaz(hesap.id); // her zaman yanıttaki hesap kimliği
      durum.fis = null;
      sepet.temizle();
      notGirdisi.value = '';
      notSayac.textContent = `0 / ${SEPET_SINIRLARI.azamiNot}`;
      ui.diyalogKapat();
      bildirimGoster(`Siparişiniz alındı (${siparis.id}). Masanıza getireceğiz.`, 'basari');
      sekmeSec('hesap');
      await hesabiYukle({ sessiz: false });
      basligaOdakla('hesap-baslik');
    } catch (hata) {
      const mesaj = hata?.message || 'Sipariş gönderilemedi.';
      const m = mesaj.toLocaleLowerCase('tr');
      if (hata?.durum === 400 && (m.includes('stokta yok') || m.includes('menüde bulunmayan'))) ui.yenidenYukle();
      if (hata?.durum === 400 && m.startsWith('sipariş notu')) {
        alanHatasi(notGirdisi, mesaj);
        notGirdisi.focus();
      } else formHatasi(mesaj);
      bildirimGoster(mesaj, 'hata');
    } finally {
      gonderiliyor = false;
      gonder.removeAttribute('aria-busy');
      gonder.disabled = false;
    }
  });

  /* --- Hesap yükleme / yoklama --- */
  let yukleniyor = null;
  function hesabiYukle({ sessiz = true } = {}) {
    if (!durum.hesapId) {
      durum.yuklendi = true;
      hesapCiz();
      return Promise.resolve();
    }
    if (yukleniyor) return yukleniyor;
    const id = durum.hesapId;
    if (!sessiz && !durum.hesap) hesapCiz(); // iskelet
    yukleniyor = (async () => {
      try {
        const { hesap, siparisler } = await api(`/api/bills/${encodeURIComponent(id)}`);
        if (durum.hesapId !== id) return;
        degisiklikleriBildir(siparisler);
        durum.hesap = hesap;
        durum.siparisler = siparisler;
        durum.sonGuncelleme = new Date();
        durum.hata = null;
        durum.yuklendi = true;
        if (hesap.durum === 'odendi') odendiyiIsle(hesap, siparisler);
      } catch (hata) {
        if (hata.durum === 404) {
          hesabiUnut();
          durum.hata = null;
          bildirimGoster('Hesabınız bulunamadı; kayıt temizlendi. Yeni sipariş verebilirsiniz.', 'bilgi');
        } else {
          durum.hata = hata.message;
        }
        durum.yuklendi = true;
      } finally {
        yukleniyor = null;
        hesapCiz();
      }
    })();
    return yukleniyor;
  }

  function degisiklikleriBildir(yeniSiparisler) {
    if (!durum.siparisler.length) return;
    const eski = new Map(durum.siparisler.map((s) => [s.id, s.durum]));
    for (const s of yeniSiparisler) {
      if (eski.has(s.id) && eski.get(s.id) !== s.durum) {
        bildirimGoster(`${s.id} numaralı siparişiniz: ${durumBilgisi(s.durum).ad}`, s.durum === 'iptal' ? 'hata' : 'bilgi');
      }
    }
  }

  function odendiyiIsle(hesap, siparisler) {
    durum.fis = { hesap, siparisler };
    hesabiUnut();
    sepet.temizle();
    bildirimGoster('Hesabınız ödendi. Teşekkür ederiz!', 'basari');
  }

  setInterval(() => {
    if (!document.hidden && durum.hesapId) hesabiYukle({ sessiz: true });
  }, YOKLAMA_ARALIGI);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && durum.hesapId) hesabiYukle({ sessiz: true });
  });

  /* --- Hesap görünümü --- */
  function siparisKarti(s) {
    const d = durumBilgisi(s.durum);
    const iptal = s.durum === 'iptal';
    const kalemler = s.kalemler
      .map(
        (k) =>
          `<li class="ozet-satir"><span class="ozet-satir__ad">${htmlKacis(k.adet)} × ${htmlKacis(k.ad)}${k.not ? `<small class="ozet-satir__not">${htmlKacis(k.not)}</small>` : ''}</span><span class="ozet-satir__tutar">${paraFormatla(k.tutar)}</span></li>`,
      )
      .join('');
    return `<article class="kart kart--duz hesap-siparis${iptal ? ' hesap-siparis--iptal' : ''}">
      <div class="kart__govde">
        <div class="satir satir--arali hesap-siparis__ust">
          <div>
            <h3 class="hesap-siparis__no">${htmlKacis(s.id)}</h3>
            <p class="metin-kucuk metin-ikincil">${htmlKacis(saatFormatla(s.olusturma))}</p>
          </div>
          <span class="rozet rozet--nokta ${d.sinif}">${htmlKacis(d.ad)}</span>
        </div>
        <ul class="ozet-liste hesap-siparis__kalemler" aria-label="${htmlKacis(s.id)} kalemleri">${kalemler}</ul>
        ${s.not ? `<p class="metin-kucuk"><strong>Not:</strong> ${htmlKacis(s.not)}</p>` : ''}
        <p class="hesap-siparis__toplam"><span>Sipariş tutarı${iptal ? ' (iptal)' : ''}</span><span class="fiyat">${paraFormatla(s.toplam)}</span></p>
      </div>
    </article>`;
  }

  let sonHtml = null;
  function kutuyaYaz(html) {
    if (html === sonHtml) return;
    sonHtml = html;
    const a = document.activeElement;
    const geri = a && hesapKutusu.contains(a) && a.dataset.hesapEylem ? a.dataset.hesapEylem : null;
    hesapKutusu.innerHTML = html;
    if (geri) hesapKutusu.querySelector(`[data-hesap-eylem="${geri}"]`)?.focus({ preventScroll: true });
  }

  const kutu = {
    set html(v) {
      kutuyaYaz(v);
    },
  };

  function hesapCiz() {
    const adet = durum.siparisler.length;
    hesapSayisi.hidden = adet === 0;
    hesapSayisi.textContent = String(adet);

    // Ödenmiş hesap: teşekkür/fiş
    if (durum.fis) {
      const { hesap, siparisler } = durum.fis;
      const gecerli = siparisler.filter((s) => s.durum !== 'iptal');
      const yontem = ODEME_YONTEMLERI[hesap.odeme?.yontem] ?? 'Kart';
      kutu.html = `
        <article class="kart kart--vurgulu fis">
          <div class="kart__govde yigin yigin--genis">
            <div class="metin-ortala">
              <p class="ust-baslik">Teşekkürler</p>
              <h2 id="hesap-baslik" tabindex="-1">Hesabınız ödendi</h2>
              <p class="metin-ikincil">Masa ${htmlKacis(masa)} · Bizi tercih ettiğiniz için teşekkür ederiz, yine bekleriz.</p>
            </div>
            <ul class="ozet-liste" aria-label="Fiş dökümü">
              ${gecerli
                .flatMap((s) => s.kalemler)
                .map((k) => `<li class="ozet-satir"><span class="ozet-satir__ad">${htmlKacis(k.adet)} × ${htmlKacis(k.ad)}</span><span class="ozet-satir__tutar">${paraFormatla(k.tutar)}</span></li>`)
                .join('')}
              <li class="ozet-satir ozet-satir--toplam"><span>Toplam</span><span class="ozet-satir__tutar">${paraFormatla(hesap.toplam)}</span></li>
            </ul>
            <p class="metin-kucuk metin-ikincil">Ödeme: ${htmlKacis(yontem)}${hesap.odeme?.tarih ? ` · ${htmlKacis(saatFormatla(hesap.odeme.tarih))}` : ''} · Hesap ${htmlKacis(hesap.id)}</p>
            <div class="satir satir--sona">
              <button class="dugme dugme--birincil" type="button" data-hesap-eylem="yeni">Yeni sipariş ver</button>
            </div>
          </div>
        </article>`;
      return;
    }

    // Hesap yok
    if (!durum.hesapId) {
      kutu.html = `
        <div class="bos-durum">
          <img class="bos-durum__gorsel" src="/img/bos-fincan.svg" alt="" width="120" height="120">
          <h2 class="bos-durum__baslik" id="hesap-baslik" tabindex="-1">Henüz siparişiniz yok</h2>
          <p class="bos-durum__metin">Verdiğiniz siparişler ve hesabınız burada görünür. Aynı masadan farklı telefonlarla verilen siparişler de aynı hesapta toplanır.</p>
          <button class="dugme dugme--birincil" type="button" data-hesap-eylem="siparis-ver">Sipariş ver</button>
        </div>`;
      return;
    }

    // Yükleniyor
    if (!durum.hesap) {
      kutu.html = durum.hata
        ? `<div class="bos-durum bos-durum--hata" role="alert"><h2 class="bos-durum__baslik" id="hesap-baslik" tabindex="-1">Hesap yüklenemedi</h2><p class="bos-durum__metin">${htmlKacis(durum.hata)}</p><button class="dugme dugme--birincil" type="button" data-hesap-eylem="yenile">Yeniden dene</button></div>`
        : `<div aria-busy="true"><p class="ekran-okuyucu">Hesabınız yükleniyor…</p><div class="iskelet-kart" aria-hidden="true"><span class="iskelet iskelet--baslik"></span><span class="iskelet iskelet--metin"></span><span class="iskelet iskelet--metin iskelet--kisa"></span></div></div>`;
      return;
    }

    // Açık hesap
    const { hesap, siparisler } = durum;
    const odenebilir = hesap.toplam > 0;
    kutu.html = `
      <div class="yigin yigin--genis">
        <div class="satir satir--arali">
          <h2 class="hesap-baslik" id="hesap-baslik" tabindex="-1">Masa ${htmlKacis(masa)} hesabı</h2>
          <span class="rozet rozet--nokta rozet--buyuk rozet--acik">Açık</span>
        </div>
        ${durum.hata ? `<div class="uyari-kutusu uyari-kutusu--uyari" role="status"><p>Hesap şu an yenilenemedi (${htmlKacis(durum.hata)}). Tekrar denenecek.</p></div>` : ''}
        <div class="yigin">${siparisler.map(siparisKarti).join('')}</div>

        <div class="hesap-toplam">
          <span>Hesap toplamı</span>
          <strong class="fiyat" aria-live="polite">${paraFormatla(hesap.toplam)}</strong>
        </div>
        ${odenebilir ? '' : '<p class="metin-kucuk metin-ikincil">Ödenecek tutar yok (tüm siparişler iptal edildi).</p>'}

        <div class="yigin">
          <button class="dugme dugme--birincil dugme--buyuk dugme--tam" type="button" data-hesap-eylem="ode" ${odenebilir ? '' : 'disabled'}>Hesabı öde${odenebilir ? ` · ${paraFormatla(hesap.toplam)}` : ''}</button>
          <div class="uyari-kutusu uyari-kutusu--bilgi">
            <svg class="uyari-kutusu__simge" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>
            <div><strong class="uyari-kutusu__baslik">Kasada ödeyeceğim</strong><p>Kasada ödemek isterseniz görevliye haber verin; hesabınızı kasada kapatacaktır. Siz bir şey yapmanız gerekmez.</p></div>
          </div>
          <div class="satir satir--arali">
            <p class="metin-kucuk metin-ikincil" data-hesap-guncelleme>Son güncelleme: ${durum.sonGuncelleme ? htmlKacis(saatFormatla(durum.sonGuncelleme.toISOString())) : '—'} · 15 saniyede bir yenilenir</p>
            <button class="dugme dugme--hayalet dugme--kucuk" type="button" data-hesap-eylem="yenile">Şimdi yenile</button>
          </div>
        </div>
      </div>`;
  }

  hesapKutusu.addEventListener('click', async (olay) => {
    const dugme = olay.target.closest('[data-hesap-eylem]');
    if (!dugme) return;
    const eylem = dugme.dataset.hesapEylem;
    if (eylem === 'siparis-ver' || eylem === 'yeni') {
      durum.fis = null;
      hesapCiz();
      sekmeSec('siparis', { odak: true });
    } else if (eylem === 'yenile') {
      dugme.setAttribute('aria-busy', 'true');
      await hesabiYukle({ sessiz: true });
      $('[data-hesap-eylem="yenile"]')?.focus();
    } else if (eylem === 'ode') {
      dugme.setAttribute('aria-busy', 'true');
      dugme.disabled = true;
      await hesabiYukle({ sessiz: true }); // güncel tutarı göster
      if (durum.hesap && durum.hesap.durum !== 'odendi' && durum.hesap.toplam > 0) {
        const odenmis = await odemeDiyaloguAc({ hesapId: durum.hesapId, tutar: durum.hesap.toplam });
        if (odenmis) {
          await hesabiYukle({ sessiz: true });
          if (!durum.fis) {
            // yoklama henüz ödendi demediyse (KV gecikmesi) yanıttaki hesapla fişi göster
            odendiyiIsle(odenmis, durum.siparisler);
            hesapCiz();
          }
          basligaOdakla('hesap-baslik');
        } else {
          hesapCiz();
          $('[data-hesap-eylem="ode"]')?.focus();
        }
      } else {
        hesapCiz();
      }
    }
  });

  /* --- Başlangıç --- */
  hesapCiz();
  if (durum.hesapId) hesabiYukle({ sessiz: true });
  if (new URLSearchParams(location.search).get('sekme') === 'hesap') sekmeSec('hesap');
}

baslat();
