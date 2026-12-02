/**
 * menu.js — /api/menu verisini gösteren sayfa kodu (ES module).
 *
 *  - /menu.html  : [data-menu-uygulamasi] içinde kategori çipleri, Türkçe duyarsız arama,
 *                  kategorilere göre gruplanmış ürün kartları, iskelet, boş ve hata durumları.
 *                  Seçili kategori adres çubuğunda ?kategori=<id> olarak tutulur.
 *  - /index.html : [data-one-cikanlar] bölümünde "imza" etiketli ürünler. API yanıt
 *                  vermezse ya da imza ürün yoksa bölüm sessizce gizli kalır.
 *
 * Bu sayfa yalnızca bilgi amaçlıdır; sepete ekleme siparis.js / masa.js içindedir.
 */
import {
  aramaIcinNormallestir,
  etiketBilgisi,
  htmlKacis,
  kategoriGorseli,
  menuGetir,
  urunKarti,
} from './ortak.js';

const TUMU = 'tumu';
const ONE_CIKAN_SAYISI = 6;

const oneCikanBolum = document.querySelector('[data-one-cikanlar]');
if (oneCikanBolum) oneCikanlariGoster(oneCikanBolum);

const menuKoku = document.querySelector('[data-menu-uygulamasi]');
if (menuKoku) menuSayfasiniBaslat(menuKoku);

/* ==========================================================================
   Ana sayfa: öne çıkan (imza) ürünler
   ========================================================================== */
async function oneCikanlariGoster(bolum) {
  const liste = bolum.querySelector('[data-one-cikanlar-liste]');
  if (!liste) return;
  try {
    const { urunler } = await menuGetir();
    const secilenler = urunler
      .filter((urun) => Array.isArray(urun.etiketler) && urun.etiketler.includes('imza'))
      .sort((a, b) => Number(b.stokta !== false) - Number(a.stokta !== false))
      .slice(0, ONE_CIKAN_SAYISI);
    if (!secilenler.length) return;
    liste.replaceChildren(...secilenler.map((urun) => urunKarti(urun)));
    bolum.hidden = false;
  } catch {
    // API yoksa bölüm gizli kalır; kullanıcıya hata gösterilmez.
  }
}

/* ==========================================================================
   Menü sayfası
   ========================================================================== */
function menuSayfasiniBaslat(kok) {
  const el = {
    arama: kok.querySelector('[data-menu-arama]'),
    aracCubugu: kok.querySelector('.menu-arac-cubugu'),
    cipler: kok.querySelector('[data-menu-cipler]'),
    liste: kok.querySelector('[data-menu-liste]'),
    sonuc: kok.querySelector('[data-menu-sonuc]'),
    bos: kok.querySelector('[data-menu-bos]'),
    temizle: kok.querySelector('[data-menu-temizle]'),
    hata: kok.querySelector('[data-menu-hata]'),
    hataMetni: kok.querySelector('[data-menu-hata-metni]'),
    yeniden: kok.querySelector('[data-menu-yeniden]'),
  };

  // İlk HTML'deki iskeletleri "yeniden dene" için sakla
  const listeIskeleti = el.liste.innerHTML;
  const ciplerIskeleti = el.cipler.innerHTML;

  const durum = { kategori: adrestekiKategori(), arama: '' };
  let yuklendi = false;
  let kayitlar = []; // { urun, kategori, kart, aramaMetni }
  let gruplar = new Map(); // kategoriId → { bolum, sayac }
  let aramaZamanlayici = null;
  let sonucZamanlayici = null;

  /* --- Olaylar --- */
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
    adresiGuncelle();
    uygula({ kaydir: true });
  });

  el.temizle?.addEventListener('click', () => {
    el.arama.value = '';
    durum.arama = '';
    durum.kategori = TUMU;
    adresiGuncelle();
    uygula();
    el.arama.focus();
  });

  el.yeniden?.addEventListener('click', () => yukle(true));

  yukle(false);

  /* --- Yükleme --- */
  async function yukle(yenile) {
    yuklendi = false;
    clearTimeout(sonucZamanlayici);
    el.hata.hidden = true;
    el.bos.hidden = true;
    if (el.aracCubugu) el.aracCubugu.hidden = false;
    el.liste.hidden = false;
    el.liste.innerHTML = listeIskeleti;
    el.liste.setAttribute('aria-busy', 'true');
    el.cipler.innerHTML = ciplerIskeleti;
    el.sonuc.textContent = '';
    if (el.yeniden) el.yeniden.setAttribute('aria-busy', 'true');

    try {
      const veri = await menuGetir({ yenile });
      kur(veri);
    } catch (hata) {
      el.liste.hidden = true;
      el.liste.removeAttribute('aria-busy');
      el.cipler.innerHTML = '';
      if (el.aracCubugu) el.aracCubugu.hidden = true;
      el.hataMetni.textContent = hata?.message || 'Menü şu anda yüklenemedi.';
      el.hata.hidden = false;
    } finally {
      if (el.yeniden) el.yeniden.removeAttribute('aria-busy');
    }
  }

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
      return { urun, kategori, kart: urunKarti(urun), aramaMetni: aramaIcinNormallestir(aranacak) };
    });

    // Kategori grupları
    gruplar = new Map();
    const parca = document.createDocumentFragment();
    for (const kategori of tumKategoriler) {
      const icerik = kayitlar.filter((k) => k.kategori === kategori.id);
      if (!icerik.length) continue;
      const id = htmlKacis(kategori.id);
      const bolum = document.createElement('section');
      bolum.className = 'menu-grubu';
      bolum.id = `kategori-${kategori.id}`;
      bolum.setAttribute('aria-labelledby', `baslik-${kategori.id}`);
      bolum.innerHTML = `
        <header class="menu-grubu__baslik">
          ${
            bilinenler.has(kategori.id)
              ? `<span class="menu-grubu__simge" data-kategori="${id}"><img src="${kategoriGorseli(kategori.id)}" alt="" width="36" height="36"></span>`
              : ''
          }
          <h2 id="baslik-${id}">${htmlKacis(kategori.ad)}</h2>
          <span class="menu-grubu__sayi" data-grup-sayi></span>
        </header>
        <div class="izgara izgara--urun"></div>`;
      bolum.querySelector('.izgara').append(...icerik.map((k) => k.kart));
      gruplar.set(kategori.id, { bolum, sayac: bolum.querySelector('[data-grup-sayi]') });
      parca.append(bolum);
    }
    el.liste.replaceChildren(parca);
    el.liste.removeAttribute('aria-busy');

    // Filtre çipleri
    const cipler = [cipHtml(TUMU, 'Tümü', kayitlar.length, false)];
    for (const kategori of tumKategoriler) {
      if (!gruplar.has(kategori.id)) continue;
      const sayi = kayitlar.filter((k) => k.kategori === kategori.id).length;
      cipler.push(cipHtml(kategori.id, kategori.ad, sayi, bilinenler.has(kategori.id)));
    }
    el.cipler.innerHTML = cipler.join('');

    if (durum.kategori !== TUMU && !gruplar.has(durum.kategori)) {
      durum.kategori = TUMU;
      adresiGuncelle();
    }

    // Arama kutusu yükleme sırasında doldurulduysa onu da uygula
    durum.arama = aramaIcinNormallestir(el.arama.value);
    yuklendi = true;
    uygula();
  }

  /* --- Filtreleme --- */
  function uygula({ kaydir = false } = {}) {
    if (!yuklendi) return;

    const parcalar = durum.arama ? durum.arama.split(' ') : [];
    const grupSayilari = new Map();
    let gorunen = 0;

    for (const kayit of kayitlar) {
      const kategoriUygun = durum.kategori === TUMU || kayit.kategori === durum.kategori;
      const aramaUygun = parcalar.every((p) => kayit.aramaMetni.includes(p));
      const goster = kategoriUygun && aramaUygun;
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

    // Sonuç metni (ekran okuyucu için biraz geciktirilir; her tuşta konuşmasın)
    const filtreli = durum.kategori !== TUMU || parcalar.length > 0;
    const metin =
      gorunen === 0 ? 'Eşleşen ürün bulunamadı.' : filtreli ? `${gorunen} ürün gösteriliyor` : `Menüde ${gorunen} ürün var`;
    clearTimeout(sonucZamanlayici);
    sonucZamanlayici = setTimeout(() => {
      el.sonuc.textContent = metin;
    }, 350);

    if (kaydir) listeBasinaKaydir();
  }

  function listeBasinaKaydir() {
    const ustBilgi = document.querySelector('[data-ust-bilgi]');
    const pay = (ustBilgi?.offsetHeight || 0) + (el.aracCubugu?.offsetHeight || 0) + 16;
    const hedef = el.liste.getBoundingClientRect().top + window.scrollY - pay;
    if (window.scrollY > hedef) {
      const hareketAz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: Math.max(0, hedef), behavior: hareketAz ? 'auto' : 'smooth' });
    }
  }

  function adresiGuncelle() {
    const adres = new URL(location.href);
    if (durum.kategori === TUMU) adres.searchParams.delete('kategori');
    else adres.searchParams.set('kategori', durum.kategori);
    history.replaceState(null, '', adres);
  }
}

function adrestekiKategori() {
  return new URLSearchParams(location.search).get('kategori') || TUMU;
}

function cipHtml(id, ad, sayi, gorselli) {
  const gorsel = gorselli ? `<img src="${kategoriGorseli(id)}" alt="" width="22" height="22">` : '';
  return `<button class="cip" type="button" aria-pressed="false" data-kategori-sec="${htmlKacis(id)}">${gorsel}${htmlKacis(
    ad,
  )} <span class="cip__sayi" aria-hidden="true">${sayi}</span></button>`;
}
