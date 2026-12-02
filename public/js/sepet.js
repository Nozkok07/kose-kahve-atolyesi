/**
 * sepet.js — Ortak sepet modülü + menü/sepet arayüzü (ES module).
 *
 * Dışa aktarımlar:
 *   SEPET_SINIRLARI                      { azamiAdet: 20, azamiKalem: 30, azamiNot: 200 }
 *   sepetOlustur(anahtar)                localStorage destekli sepet (bkz. aşağısı)
 *   siparisSayfasiniKur(secenekler)      siparis.html ve masa.html'in ortak menü + sepet arayüzü
 *
 * Sepet yalnızca { id, adet, not } tutar. Fiyat ve ad menüden okunur ve YALNIZCA gösterim içindir;
 * gerçek toplam her zaman sunucuda hesaplanır.
 *
 * sepetOlustur(anahtar) → {
 *   kalemler(), adetOku(id), adetToplami(), bos(),
 *   ekle(id)            → 'tamam' | 'adet-siniri' | 'kalem-siniri'
 *   azalt(id), adetAyarla(id, adet), sil(id), notAyarla(id, metin), temizle(),
 *   menuyeUydur(urunler) → [{ id, ad, neden: 'kalkti' | 'tukendi' }]  (sepetten ayıklananlar)
 *   toplam(urunler)     → kuruş (gösterim)
 *   siparisKalemleri()  → API'ye gönderilecek [{ id, adet, not? }]
 *   dinle(fn)           → değişiklikte fn() çağırır; dinlemeyi bırakan fonksiyon döner
 * }
 */
import { aramaIcinNormallestir, bildirimGoster, etiketBilgisi, htmlKacis, kategoriGorseli, menuGetir, paraFormatla, urunKarti } from './ortak.js';

export const SEPET_SINIRLARI = Object.freeze({ azamiAdet: 20, azamiKalem: 30, azamiNot: 200 });

/* ==========================================================================
   Yardımcılar
   ========================================================================== */

// localStorage kapalı/dolu olabilir: bellek yedeğiyle çalış.
const bellekYedegi = new Map();
export const depo = {
  oku(anahtar) {
    try {
      const deger = localStorage.getItem(anahtar);
      return deger ?? bellekYedegi.get(anahtar) ?? null;
    } catch {
      return bellekYedegi.get(anahtar) ?? null;
    }
  },
  yaz(anahtar, deger) {
    bellekYedegi.set(anahtar, deger);
    try {
      localStorage.setItem(anahtar, deger);
    } catch {
      /* depolama kullanılamıyor: yalnızca bellekte tutulur */
    }
  },
  sil(anahtar) {
    bellekYedegi.delete(anahtar);
    try {
      localStorage.removeItem(anahtar);
    } catch {
      /* yok say */
    }
  },
  jsonOku(anahtar) {
    try {
      return JSON.parse(this.oku(anahtar));
    } catch {
      return null;
    }
  },
  jsonYaz(anahtar, nesne) {
    this.yaz(anahtar, JSON.stringify(nesne));
  },
};

/**
 * Programatik odaklanan başlığı (tabindex="-1") yapışkan header'ın altında kalmadan göster.
 * Yeniden çizimler ve diyalogun odak/kaydırma geri yüklemesi sonrası da tutması için birkaç kez dener;
 * kullanıcı o arada başka bir öğeye odaklandıysa odağı çalmaz.
 */
export function basligaOdakla(id) {
  const dene = () => {
    const h = document.getElementById(id);
    if (!h) return;
    const a = document.activeElement;
    if (a === document.body || !a || a === h) {
      if (a !== h) h.focus({ preventScroll: true });
      const ust = document.querySelector('[data-ust-bilgi]')?.getBoundingClientRect().bottom ?? 0;
      const r = h.getBoundingClientRect();
      if (r.top < ust || r.bottom > innerHeight) h.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  };
  dene();
  requestAnimationFrame(dene);
  setTimeout(dene, 400);
  setTimeout(dene, 1200);
}

/* ==========================================================================
   Sepet
   ========================================================================== */

export function sepetOlustur(anahtar) {
  let liste = oku();
  const dinleyiciler = new Set();

  function oku() {
    const ham = depo.jsonOku(anahtar);
    const kaynak = Array.isArray(ham?.kalemler) ? ham.kalemler : [];
    const gorulen = new Set();
    const temiz = [];
    for (const k of kaynak) {
      if (!k || typeof k.id !== 'string' || gorulen.has(k.id)) continue;
      const adet = Math.trunc(Number(k.adet));
      if (!Number.isFinite(adet) || adet < 1) continue;
      gorulen.add(k.id);
      temiz.push({
        id: k.id,
        adet: Math.min(adet, SEPET_SINIRLARI.azamiAdet),
        not: typeof k.not === 'string' ? k.not.slice(0, SEPET_SINIRLARI.azamiNot) : '',
      });
      if (temiz.length >= SEPET_SINIRLARI.azamiKalem) break;
    }
    return temiz;
  }

  function kaydet() {
    depo.jsonYaz(anahtar, { kalemler: liste });
    bildir();
  }

  function bildir() {
    for (const fn of dinleyiciler) {
      try {
        fn();
      } catch (hata) {
        console.error(hata);
      }
    }
  }

  // Başka sekmede değişirse eşitle
  window.addEventListener('storage', (olay) => {
    if (olay.key === anahtar) {
      liste = oku();
      bildir();
    }
  });

  const bul = (id) => liste.find((k) => k.id === id);

  return {
    kalemler: () => liste.map((k) => ({ ...k })),
    adetOku: (id) => bul(id)?.adet ?? 0,
    adetToplami: () => liste.reduce((t, k) => t + k.adet, 0),
    bos: () => liste.length === 0,

    ekle(id) {
      const var_ = bul(id);
      if (var_) {
        if (var_.adet >= SEPET_SINIRLARI.azamiAdet) return 'adet-siniri';
        var_.adet += 1;
      } else {
        if (liste.length >= SEPET_SINIRLARI.azamiKalem) return 'kalem-siniri';
        liste.push({ id, adet: 1, not: '' });
      }
      kaydet();
      return 'tamam';
    },

    azalt(id) {
      const k = bul(id);
      if (!k) return;
      if (k.adet <= 1) liste = liste.filter((x) => x.id !== id);
      else k.adet -= 1;
      kaydet();
    },

    adetAyarla(id, adet) {
      const k = bul(id);
      const sayi = Math.trunc(Number(adet));
      if (!k || !Number.isFinite(sayi)) return;
      if (sayi < 1) liste = liste.filter((x) => x.id !== id);
      else k.adet = Math.min(sayi, SEPET_SINIRLARI.azamiAdet);
      kaydet();
    },

    sil(id) {
      if (!bul(id)) return;
      liste = liste.filter((x) => x.id !== id);
      kaydet();
    },

    notAyarla(id, metin) {
      const k = bul(id);
      if (!k) return;
      k.not = String(metin ?? '').slice(0, SEPET_SINIRLARI.azamiNot);
      kaydet();
    },

    temizle() {
      if (!liste.length) return;
      liste = [];
      kaydet();
    },

    menuyeUydur(urunler) {
      const harita = new Map(urunler.map((u) => [u.id, u]));
      const ayiklanan = [];
      liste = liste.filter((k) => {
        const urun = harita.get(k.id);
        if (!urun) {
          ayiklanan.push({ id: k.id, ad: k.id, neden: 'kalkti' });
          return false;
        }
        if (urun.stokta === false) {
          ayiklanan.push({ id: k.id, ad: urun.ad, neden: 'tukendi' });
          return false;
        }
        return true;
      });
      if (ayiklanan.length) kaydet();
      return ayiklanan;
    },

    toplam(urunler) {
      const harita = new Map(urunler.map((u) => [u.id, u]));
      return liste.reduce((t, k) => t + (harita.get(k.id)?.fiyat ?? 0) * k.adet, 0);
    },

    siparisKalemleri: () => liste.map((k) => (k.not.trim() ? { id: k.id, adet: k.adet, not: k.not.trim() } : { id: k.id, adet: k.adet })),

    dinle(fn) {
      dinleyiciler.add(fn);
      return () => dinleyiciler.delete(fn);
    },
  };
}

/* ==========================================================================
   Menü + sepet arayüzü (siparis.html ve masa.html ortak)
   ==========================================================================
   Sayfadaki beklenen öğeler (data-öznitelikleriyle):
     [data-sip-arama] [data-sip-cipler] [data-sip-liste] [data-sip-sonuc] [data-sip-bos] [data-sip-temizle]
     [data-sip-hata] [data-sip-hata-metni] [data-sip-yeniden]
     [data-sepet-panel]      tek sepet paneli (masaüstünde kenar sütun, mobilde diyalog içine taşınır)
     [data-sepet-kenar]      masaüstü yuvası            [data-sepet-diyalog-govde] mobil yuvası
     [data-sepet-liste] [data-sepet-bos] [data-sepet-toplam] [data-sepet-adet] [data-sepet-temizle]
     [data-sepet-cubuk] (alt çubuk) [data-cubuk-etiket] [data-cubuk-tutar]
     [data-sepet-diyalog] (dialog)  [data-sepet-duyuru] (aria-live)
*/

const TUMU = 'tumu';
const MASAUSTU = '(min-width: 960px)';

/**
 * @param {{ sepet: ReturnType<typeof sepetOlustur>, kok?: ParentNode }} secenekler
 * @returns {{ urunler: () => object[], toplam: () => number, yenidenYukle: () => Promise<void>,
 *            diyalogKapat: () => void, cubukGizle: (gizle: boolean) => void }}
 */
export function siparisSayfasiniKur({ sepet, kok = document }) {
  const bul = (sel) => kok.querySelector(sel);
  const el = {
    arama: bul('[data-sip-arama]'),
    cipler: bul('[data-sip-cipler]'),
    liste: bul('[data-sip-liste]'),
    sonuc: bul('[data-sip-sonuc]'),
    bos: bul('[data-sip-bos]'),
    temizle: bul('[data-sip-temizle]'),
    hata: bul('[data-sip-hata]'),
    hataMetni: bul('[data-sip-hata-metni]'),
    yeniden: bul('[data-sip-yeniden]'),
    panel: bul('[data-sepet-panel]'),
    kenar: bul('[data-sepet-kenar]'),
    diyalogGovde: bul('[data-sepet-diyalog-govde]'),
    sepetListe: bul('[data-sepet-liste]'),
    sepetBos: bul('[data-sepet-bos]'),
    sepetToplam: bul('[data-sepet-toplam]'),
    sepetAdet: bul('[data-sepet-adet]'),
    sepetTemizle: bul('[data-sepet-temizle]'),
    cubuk: bul('[data-sepet-cubuk]'),
    cubukEtiket: bul('[data-cubuk-etiket]'),
    cubukTutar: bul('[data-cubuk-tutar]'),
    diyalog: bul('[data-sepet-diyalog]'),
    duyuru: bul('[data-sepet-duyuru]'),
  };

  const listeIskeleti = el.liste.innerHTML;
  const ciplerIskeleti = el.cipler.innerHTML;
  const durum = { kategori: TUMU, arama: '' };
  let veri = null; // menü yanıtı
  let kayitlar = []; // { urun, kategori, kart, eylem, aramaMetni }
  let gruplar = new Map();
  let urunHaritasi = new Map();
  let aramaZamanlayici = null;
  let sonucZamanlayici = null;
  let duyuruZamanlayici = null;
  let sepetCizimiKilitli = false;

  /* --- Panel yerleşimi: masaüstünde kenar sütun, mobilde diyalog --- */
  const masaustu = window.matchMedia(MASAUSTU);
  function paneliYerlestir() {
    if (masaustu.matches) {
      if (el.diyalog.open) el.diyalog.close();
      if (el.panel.parentElement !== el.kenar) el.kenar.append(el.panel);
    } else if (el.panel.parentElement !== el.diyalogGovde) {
      el.diyalogGovde.append(el.panel);
    }
  }
  masaustu.addEventListener('change', paneliYerlestir);
  paneliYerlestir();

  /* --- Duyuru (aria-live) --- */
  function duyur(metin) {
    clearTimeout(duyuruZamanlayici);
    duyuruZamanlayici = setTimeout(() => {
      el.duyuru.textContent = metin;
    }, 250);
  }

  /* --- Menü olayları --- */
  el.arama.addEventListener('input', () => {
    clearTimeout(aramaZamanlayici);
    aramaZamanlayici = setTimeout(() => {
      durum.arama = aramaIcinNormallestir(el.arama.value);
      uygula();
    }, 120);
  });
  el.arama.addEventListener('keydown', (olay) => {
    if (olay.key === 'Escape' && el.arama.value) {
      olay.preventDefault();
      el.arama.value = '';
      durum.arama = '';
      uygula();
    }
  });
  el.cipler.addEventListener('click', (olay) => {
    const cip = olay.target.closest('[data-kategori-sec]');
    if (!cip || cip.dataset.kategoriSec === durum.kategori) return;
    durum.kategori = cip.dataset.kategoriSec;
    uygula();
  });
  el.temizle?.addEventListener('click', () => {
    el.arama.value = '';
    durum.arama = '';
    durum.kategori = TUMU;
    uygula();
    el.arama.focus();
  });
  el.yeniden?.addEventListener('click', () => yukle(true));

  /* --- Sepet olayları (olay delegasyonu) --- */
  el.sepetTemizle?.addEventListener('click', () => {
    sepet.temizle();
    duyur('Sepet boşaltıldı.');
  });

  el.sepetListe.addEventListener('click', (olay) => {
    const dugme = olay.target.closest('[data-eylem]');
    const satir = olay.target.closest('[data-kalem-id]');
    if (!dugme || !satir) return;
    const id = satir.dataset.kalemId;
    const ad = urunHaritasi.get(id)?.ad ?? 'Ürün';
    if (dugme.dataset.eylem === 'artir') limitUyarisi(sepet.ekle(id), ad);
    else if (dugme.dataset.eylem === 'azalt') sepet.azalt(id);
    else if (dugme.dataset.eylem === 'sil') {
      sepet.sil(id);
      duyur(`${ad} sepetten çıkarıldı.`);
    } else if (dugme.dataset.eylem === 'not-ac') {
      const alan = satir.querySelector('[data-not-alani]');
      alan.hidden = !alan.hidden;
      dugme.setAttribute('aria-expanded', String(!alan.hidden));
      if (!alan.hidden) alan.querySelector('input').focus();
    }
  });

  el.sepetListe.addEventListener('input', (olay) => {
    const girdi = olay.target.closest('[data-kalem-notu]');
    const satir = olay.target.closest('[data-kalem-id]');
    if (!girdi || !satir) return;
    sepetCizimiKilitli = true; // yazarken yeniden çizip odağı kaybetme
    sepet.notAyarla(satir.dataset.kalemId, girdi.value);
    sepetCizimiKilitli = false;
  });

  function limitUyarisi(sonuc, ad) {
    if (sonuc === 'adet-siniri') bildirimGoster(`${ad} için en fazla ${SEPET_SINIRLARI.azamiAdet} adet seçebilirsiniz.`, 'bilgi');
    else if (sonuc === 'kalem-siniri') bildirimGoster(`Bir siparişte en fazla ${SEPET_SINIRLARI.azamiKalem} farklı ürün olabilir.`, 'bilgi');
  }

  /* --- Yükleme --- */
  let yuklemeSayaci = 0;
  async function yukle(yenile) {
    const bu = ++yuklemeSayaci;
    el.hata.hidden = true;
    el.bos.hidden = true;
    el.liste.hidden = false;
    el.liste.innerHTML = listeIskeleti;
    el.liste.setAttribute('aria-busy', 'true');
    el.cipler.innerHTML = ciplerIskeleti;
    el.yeniden?.setAttribute('aria-busy', 'true');
    try {
      const menu = await menuGetir({ yenile });
      if (bu !== yuklemeSayaci) return veri;
      veri = menu;
      urunHaritasi = new Map(menu.urunler.map((u) => [u.id, u]));
      const ayiklanan = sepet.menuyeUydur(menu.urunler);
      kur(menu);
      if (ayiklanan.length) ayiklananlariBildir(ayiklanan);
      sepetiCiz();
      return menu;
    } catch (hata) {
      if (bu !== yuklemeSayaci) return null;
      el.liste.hidden = true;
      el.liste.removeAttribute('aria-busy');
      el.cipler.innerHTML = '';
      el.hataMetni.textContent = hata?.message || 'Menü şu anda yüklenemedi.';
      el.hata.hidden = false;
      return null;
    } finally {
      el.yeniden?.removeAttribute('aria-busy');
    }
  }

  function ayiklananlariBildir(ayiklanan) {
    const adlar = ayiklanan.map((a) => a.ad).join(', ');
    const tukenen = ayiklanan.some((a) => a.neden === 'tukendi');
    bildirimGoster(
      `${adlar} ${tukenen ? 'tükendiği veya menüden kalktığı için' : 'menüden kalktığı için'} sepetinizden çıkarıldı.`,
      'bilgi',
      { sure: 9000 },
    );
  }

  /* --- Menü kurulumu --- */
  function kur({ kategoriler, urunler }) {
    const bilinenler = new Set(kategoriler.map((k) => k.id));
    const tumKategoriler = [...kategoriler];
    if (urunler.some((u) => !bilinenler.has(u.kategori))) tumKategoriler.push({ id: 'diger', ad: 'Diğer' });
    const kategoriAdi = new Map(tumKategoriler.map((k) => [k.id, k.ad]));

    kayitlar = urunler.map((urun) => {
      const kategori = bilinenler.has(urun.kategori) ? urun.kategori : 'diger';
      const etiketler = Array.isArray(urun.etiketler) ? urun.etiketler : [];
      const aranacak = [
        urun.ad,
        urun.aciklama,
        kategoriAdi.get(kategori),
        ...etiketler,
        ...etiketler.map((e) => etiketBilgisi(e).ad),
        urun.stokta === false ? 'tükendi' : '',
      ].join(' ');
      const eylem = document.createElement('div');
      eylem.className = 'sip-eylem';
      eylem.dataset.urunId = urun.id;
      return { urun, kategori, kart: urunKarti(urun, { eylem }), eylem, aramaMetni: aramaIcinNormallestir(aranacak) };
    });

    gruplar = new Map();
    const parca = document.createDocumentFragment();
    for (const kategori of tumKategoriler) {
      const icerik = kayitlar.filter((k) => k.kategori === kategori.id);
      if (!icerik.length) continue;
      const id = htmlKacis(kategori.id);
      const bolum = document.createElement('section');
      bolum.className = 'menu-grubu';
      bolum.setAttribute('aria-labelledby', `sip-baslik-${id}`);
      bolum.innerHTML = `
        <header class="menu-grubu__baslik">
          ${
            bilinenler.has(kategori.id)
              ? `<span class="menu-grubu__simge" data-kategori="${id}"><img src="${kategoriGorseli(kategori.id)}" alt="" width="36" height="36"></span>`
              : ''
          }
          <h2 id="sip-baslik-${id}">${htmlKacis(kategori.ad)}</h2>
          <span class="menu-grubu__sayi" data-grup-sayi></span>
        </header>
        <div class="izgara sip-urun-izgara"></div>`;
      bolum.querySelector('.izgara').append(...icerik.map((k) => k.kart));
      gruplar.set(kategori.id, { bolum, sayac: bolum.querySelector('[data-grup-sayi]') });
      parca.append(bolum);
    }
    el.liste.replaceChildren(parca);
    el.liste.removeAttribute('aria-busy');

    const cipler = [cipHtml(TUMU, 'Tümü', kayitlar.length, false)];
    for (const kategori of tumKategoriler) {
      if (!gruplar.has(kategori.id)) continue;
      const sayi = kayitlar.filter((k) => k.kategori === kategori.id).length;
      cipler.push(cipHtml(kategori.id, kategori.ad, sayi, bilinenler.has(kategori.id)));
    }
    el.cipler.innerHTML = cipler.join('');
    if (durum.kategori !== TUMU && !gruplar.has(durum.kategori)) durum.kategori = TUMU;
    durum.arama = aramaIcinNormallestir(el.arama.value);
    uygula();
    kayitlar.forEach(eylemiCiz);
  }

  function uygula() {
    if (!veri) return;
    const parcalar = durum.arama ? durum.arama.split(' ') : [];
    const grupSayilari = new Map();
    let gorunen = 0;
    for (const kayit of kayitlar) {
      const goster =
        (durum.kategori === TUMU || kayit.kategori === durum.kategori) && parcalar.every((p) => kayit.aramaMetni.includes(p));
      kayit.kart.hidden = !goster;
      if (goster) {
        gorunen += 1;
        grupSayilari.set(kayit.kategori, (grupSayilari.get(kayit.kategori) || 0) + 1);
      }
    }
    for (const [id, grup] of gruplar) {
      const sayi = grupSayilari.get(id) || 0;
      grup.bolum.hidden = sayi === 0;
      grup.sayac.textContent = `${sayi} ürün`;
    }
    el.cipler.querySelectorAll('[data-kategori-sec]').forEach((cip) => {
      cip.setAttribute('aria-pressed', String(cip.dataset.kategoriSec === durum.kategori));
    });
    el.liste.hidden = gorunen === 0;
    el.bos.hidden = gorunen > 0;
    const filtreli = durum.kategori !== TUMU || parcalar.length > 0;
    const metin = gorunen === 0 ? 'Eşleşen ürün bulunamadı.' : filtreli ? `${gorunen} ürün gösteriliyor` : `Menüde ${gorunen} ürün var`;
    clearTimeout(sonucZamanlayici);
    sonucZamanlayici = setTimeout(() => {
      el.sonuc.textContent = metin;
    }, 350);
  }

  /* --- Ürün kartı eylemi: "Ekle" ya da miktar seçici --- */
  function eylemiCiz(kayit) {
    const { urun, eylem } = kayit;
    const adet = sepet.adetOku(urun.id);
    if (urun.stokta === false) {
      eylem.innerHTML = '<button class="dugme dugme--ikincil dugme--kucuk sip-dugme" type="button" disabled>Tükendi</button>';
      return;
    }
    if (!adet) {
      eylem.innerHTML = `<button class="dugme dugme--birincil dugme--kucuk sip-dugme" type="button" data-eylem="ekle" aria-label="${htmlKacis(urun.ad)} ekle">Ekle</button>`;
      return;
    }
    eylem.innerHTML = `
      <div class="miktar miktar--kucuk sip-miktar" role="group" aria-label="${htmlKacis(urun.ad)} adedi">
        <button class="miktar__dugme" type="button" data-eylem="azalt" aria-label="${htmlKacis(urun.ad)} azalt">−</button>
        <output class="miktar__deger">${adet}</output>
        <button class="miktar__dugme" type="button" data-eylem="artir" aria-label="${htmlKacis(urun.ad)} artır" ${adet >= SEPET_SINIRLARI.azamiAdet ? 'disabled' : ''}>+</button>
      </div>`;
  }

  el.liste.addEventListener('click', (olay) => {
    const dugme = olay.target.closest('[data-eylem]');
    const eylem = olay.target.closest('.sip-eylem');
    if (!dugme || !eylem) return;
    const id = eylem.dataset.urunId;
    const urun = urunHaritasi.get(id);
    if (!urun || urun.stokta === false) return;
    const oncekiEylem = dugme.dataset.eylem;
    if (oncekiEylem === 'azalt') sepet.azalt(id);
    else limitUyarisi(sepet.ekle(id), urun.ad);
    // Düğme yeniden çizildi: odağı koru
    const yeni = eylem.querySelector(`[data-eylem="${oncekiEylem === 'ekle' ? 'artir' : oncekiEylem}"]`) || eylem.querySelector('button');
    if (yeni && document.activeElement !== yeni) yeni.focus();
  });

  /* --- Sepet çizimi --- */
  function sepetiCiz() {
    if (sepetCizimiKilitli) {
      toplamlariGuncelle();
      return;
    }
    kayitlar.forEach(eylemiCiz);

    const kalemler = sepet.kalemler();
    const aktif = document.activeElement;
    const odak =
      aktif && el.sepetListe.contains(aktif) && aktif.dataset.eylem
        ? { id: aktif.closest('[data-kalem-id]')?.dataset.kalemId, eylem: aktif.dataset.eylem }
        : null;

    el.sepetBos.hidden = kalemler.length > 0;
    el.sepetListe.hidden = kalemler.length === 0;
    if (el.sepetTemizle) el.sepetTemizle.hidden = kalemler.length === 0;

    const acikNotlar = new Set([...el.sepetListe.querySelectorAll('[data-not-alani]:not([hidden])')].map((n) => n.closest('[data-kalem-id]').dataset.kalemId));
    el.sepetListe.replaceChildren(
      ...kalemler.map((k) => {
        const urun = urunHaritasi.get(k.id);
        const ad = urun?.ad ?? k.id;
        const li = document.createElement('li');
        li.className = 'sepet-kalem';
        li.dataset.kalemId = k.id;
        const notAcik = acikNotlar.has(k.id) || Boolean(k.not);
        li.innerHTML = `
          <div class="sepet-kalem__ust">
            <span class="sepet-kalem__ad"></span>
            <span class="sepet-kalem__tutar">${urun ? paraFormatla(urun.fiyat * k.adet) : '—'}</span>
          </div>
          <div class="sepet-kalem__alt">
            <div class="miktar miktar--kucuk sip-miktar" role="group" aria-label="${htmlKacis(ad)} adedi">
              <button class="miktar__dugme" type="button" data-eylem="azalt" aria-label="${htmlKacis(ad)} azalt">−</button>
              <output class="miktar__deger">${k.adet}</output>
              <button class="miktar__dugme" type="button" data-eylem="artir" aria-label="${htmlKacis(ad)} artır" ${k.adet >= SEPET_SINIRLARI.azamiAdet ? 'disabled' : ''}>+</button>
            </div>
            <button class="dugme dugme--hayalet dugme--kucuk sip-dugme" type="button" data-eylem="not-ac" aria-expanded="${notAcik}">Not</button>
            <button class="simge-dugme sip-sil" type="button" data-eylem="sil" aria-label="${htmlKacis(ad)} sepetten çıkar">
              <svg class="simge" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg>
            </button>
          </div>
          <div class="sepet-kalem__not" data-not-alani ${notAcik ? '' : 'hidden'}>
            <label class="ekran-okuyucu" for="kalem-not-${htmlKacis(k.id)}">${htmlKacis(ad)} için not</label>
            <input class="girdi" id="kalem-not-${htmlKacis(k.id)}" data-kalem-notu type="text" maxlength="${SEPET_SINIRLARI.azamiNot}" placeholder="Ör. yulaf sütü, şekersiz" autocomplete="off" value="${htmlKacis(k.not)}">
          </div>`;
        li.querySelector('.sepet-kalem__ad').textContent = `${k.adet} × ${ad}`;
        return li;
      }),
    );
    if (odak) {
      const satir = [...el.sepetListe.children].find((li) => li.dataset.kalemId === odak.id);
      const hedef = satir?.querySelector(`[data-eylem="${odak.eylem}"]:not(:disabled)`) || satir?.querySelector('[data-eylem="artir"]') || el.sepetListe.querySelector('button');
      hedef?.focus();
    }
    toplamlariGuncelle();
  }

  let oncekiAdet = -1;
  function toplamlariGuncelle() {
    const adet = sepet.adetToplami();
    const tutar = veri ? paraFormatla(sepet.toplam(veri.urunler)) : '—';
    if (el.sepetToplam) el.sepetToplam.textContent = tutar;
    if (el.sepetAdet) el.sepetAdet.textContent = adet ? `${adet} ürün` : 'Sepet boş';
    if (el.cubukEtiket) el.cubukEtiket.textContent = adet ? `${adet} ürün` : 'Sepet boş';
    if (el.cubukTutar) el.cubukTutar.textContent = adet ? tutar : '—';
    if (adet !== oncekiAdet && oncekiAdet !== -1) duyur(adet ? `Sepette ${adet} ürün, toplam ${tutar}.` : 'Sepet boş.');
    oncekiAdet = adet;
  }

  sepet.dinle(sepetiCiz);
  yukle(false);

  return {
    yenidenYukle: () => yukle(true).then(() => undefined),
    urunler: () => veri?.urunler ?? [],
    toplam: () => (veri ? sepet.toplam(veri.urunler) : 0),
    diyalogKapat: () => {
      if (el.diyalog.open) el.diyalog.close();
    },
    cubukGizle: (gizle) => {
      el.cubuk.hidden = gizle;
    },
  };
}

function cipHtml(id, ad, sayi, gorselli) {
  const gorsel = gorselli ? `<img src="${kategoriGorseli(id)}" alt="" width="22" height="22">` : '';
  return `<button class="cip" type="button" aria-pressed="false" data-kategori-sec="${htmlKacis(id)}">${gorsel}${htmlKacis(ad)} <span class="cip__sayi" aria-hidden="true">${sayi}</span></button>`;
}
