/**
 * admin.js — Yönetim paneli (ES module).
 *
 * Güvenlik notları:
 *  - Şifre hiçbir yerde saklanmaz; giriş formundan doğrudan sunucuya gider, oturum HttpOnly çerezdedir.
 *  - Müşteriden gelen tüm metinler (ad, telefon, notlar) yalnızca DOM düğümü olarak (textContent) basılır;
 *    bu dosyada innerHTML'e veri yazılmaz.
 */
import {
  api,
  paraFormatla,
  bildirimGoster,
  durumBilgisi,
  isGunuTarihi,
  ODEME_YONTEMLERI,
  saatFormatla,
  tarihSaatFormatla,
  menuGetir,
} from '/js/ortak.js';

/* ==========================================================================
   Yardımcılar
   ========================================================================== */

const $ = (secici, kok = document) => kok.querySelector(secici);
const $$ = (secici, kok = document) => [...kok.querySelectorAll(secici)];

/** Güvenli DOM üretici: metinler daima text düğümü olur. */
function el(etiket, ozellikler = {}, ...cocuklar) {
  const oge = document.createElement(etiket);
  for (const [anahtar, deger] of Object.entries(ozellikler)) {
    if (deger == null || deger === false) continue;
    if (anahtar === 'sinif') oge.className = deger;
    else if (anahtar === 'metin') oge.textContent = deger;
    else if (anahtar === 'veri') for (const [a, b] of Object.entries(deger)) oge.dataset[a] = b;
    else oge.setAttribute(anahtar, deger === true ? '' : deger);
  }
  oge.append(...cocuklar.flat().filter((c) => c != null && c !== false));
  return oge;
}

/** İş günü (İstanbul, 05:00 kuralı): gece 00:30 hâlâ bir önceki iş günüdür. */
const bugununTarihi = () => isGunuTarihi();

const DURUM_SIRASI = ['alindi', 'hazirlaniyor', 'hazir', 'teslim-edildi'];
const ILERI_ETIKETI = {
  alindi: 'Hazırlamaya başla',
  hazirlaniyor: 'Hazır',
  hazir: 'Teslim edildi',
};
const YENILEME_ARALIGI = 10000;
const VURGU_SURESI = 7000;

function rozet(durum, ek = '') {
  const bilgi = durumBilgisi(durum);
  return el('span', { sinif: `rozet rozet--nokta ${bilgi.sinif} ${ek}`.trim(), metin: bilgi.ad });
}

function kacanDakika(iso) {
  const fark = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  return Math.max(0, fark);
}

function gecenSure(iso) {
  const dk = kacanDakika(iso);
  if (dk < 1) return 'az önce';
  if (dk < 60) return `${dk} dk önce`;
  const sa = Math.floor(dk / 60);
  if (sa < 24) return `${sa} sa ${dk % 60} dk önce`;
  return tarihSaatFormatla(iso);
}

/** Süre metni her 30 sn'de yeniden yazılır (data-zaman = ISO). */
function sureleriGuncelle() {
  for (const oge of $$('[data-zaman]')) oge.textContent = gecenSure(oge.dataset.zaman);
}

/* ==========================================================================
   Durum
   ========================================================================== */

const durum = {
  tarih: bugununTarihi(),
  siparisler: [],
  hesaplar: [],
  ozet: null,
  menu: null,
  sekme: 'siparisler',
  siparisFiltresi: 'hepsi',
  hesapFiltresi: 'acik',
  acikHesapId: null,
  bilinenIdler: null, // null = ilk yükleme (vurgulama yok)
  vurgu: new Map(), // sipariş id → bitiş zamanı
  surum: 0, // yerel değişiklik sayacı (eski yenileme yanıtını yok saymak için)
  yenileniyor: false,
  girisYapildi: false,
  imza: '',
  sesAcik: false,
  ses: null,
  sonYenileme: null,
  zamanlayici: null,
};

const bugunMu = () => durum.tarih === bugununTarihi();

/* ==========================================================================
   Ağ: 401 → oturum düştü
   ========================================================================== */

async function istek(yol, secenekler) {
  try {
    return await api(yol, secenekler);
  } catch (hata) {
    if (hata.durum === 401 && durum.girisYapildi) {
      oturumDustu();
      hata.oturumDustu = true;
    }
    throw hata;
  }
}

/* ==========================================================================
   Görünümler: yükleniyor / giriş / panel
   ========================================================================== */

const gorunumler = {
  yukleniyor: $('#yukleniyor'),
  giris: $('#giris-gorunumu'),
  panel: $('#panel-gorunumu'),
};

function gorunumGoster(ad) {
  for (const [anahtar, oge] of Object.entries(gorunumler)) oge.hidden = anahtar !== ad;
  document.body.classList.toggle('admin--panel', ad === 'panel');
  baslikGuncelle();
}

function baslikGuncelle() {
  const sayac = durum.girisYapildi && bugunMu() ? durum.siparisler.filter((s) => s.durum === 'alindi').length : 0;
  document.title = `${sayac > 0 ? `(${sayac}) ` : ''}Yönetim Paneli · Köşe Kahve Atölyesi`;
}

function verileriTemizle() {
  durum.siparisler = [];
  durum.hesaplar = [];
  durum.ozet = null;
  durum.bilinenIdler = null;
  durum.vurgu.clear();
  durum.imza = '';
  durum.acikHesapId = null;
  for (const diyalog of $$('dialog')) if (diyalog.open) diyalog.close();
  for (const liste of $$('[data-liste]')) liste.replaceChildren();
  $('#hesap-listesi').replaceChildren();
  $('#hesap-ozeti').replaceChildren();
  $('#ozet-icerik').replaceChildren();
  $('#hesap-detay').replaceChildren();
  $('#hesap-diyalog-baslik').textContent = 'Hesap';
  $('#odeme-onayla').textContent = 'Ödemeyi onayla';
  $('#masa-kartlari').replaceChildren();
  delete $('#masa-kartlari').dataset.hazir;
  for (const s of $$('[data-sutun-sayi],[data-sayi],[data-hsayi],.sekme__sayi')) s.textContent = '0';
  $('#siparis-alani').setAttribute('aria-busy', 'true');
  hataSeridi(null);
}

function girisEkraniniGoster(uyari = '') {
  clearInterval(durum.zamanlayici);
  durum.zamanlayici = null;
  durum.girisYapildi = false;
  verileriTemizle();
  gorunumGoster('giris');
  $('#sifre').value = '';
  const kutu = $('#giris-uyari');
  kutu.hidden = !uyari;
  $('#giris-uyari-metin').textContent = uyari;
  sifreHatasi('');
  $('#sifre').focus();
}

function oturumDustu() {
  if (!durum.girisYapildi) return;
  girisEkraniniGoster('Oturumunuz sona erdi. Devam etmek için tekrar giriş yapın.');
}

function sifreHatasi(mesaj) {
  const girdi = $('#sifre');
  const hata = $('#sifre-hata');
  hata.textContent = mesaj;
  hata.hidden = !mesaj;
  girdi.closest('.alan').classList.toggle('alan--hata', Boolean(mesaj));
  if (mesaj) {
    girdi.setAttribute('aria-invalid', 'true');
    girdi.setAttribute('aria-describedby', 'sifre-hata');
  } else {
    girdi.removeAttribute('aria-invalid');
    girdi.removeAttribute('aria-describedby');
  }
}

function hataSeridi(mesaj) {
  const kutu = $('#hata-seridi');
  kutu.hidden = !mesaj;
  $('#hata-seridi-metin').textContent = mesaj || '';
}

/* ==========================================================================
   Giriş / çıkış
   ========================================================================== */

$('#giris-formu').addEventListener('submit', async (olay) => {
  olay.preventDefault();
  const girdi = $('#sifre');
  const dugme = $('#giris-dugmesi');
  if (!girdi.value) {
    sifreHatasi('Lütfen şifrenizi girin.');
    girdi.focus();
    return;
  }
  sifreHatasi('');
  dugme.setAttribute('aria-busy', 'true');
  dugme.disabled = true;
  try {
    // Şifre yalnızca bu istekte gönderilir; hiçbir yerde saklanmaz.
    await api('/api/admin/login', { govde: { sifre: girdi.value } });
    girdi.value = '';
    await panelBaslat();
  } catch (hata) {
    girdi.value = hata.durum === 401 ? '' : girdi.value;
    sifreHatasi(hata.durum === 401 ? 'Şifre hatalı. Lütfen tekrar deneyin.' : hata.message);
    girdi.focus();
  } finally {
    dugme.removeAttribute('aria-busy');
    dugme.disabled = false;
  }
});

$('#cikis-dugmesi').addEventListener('click', async () => {
  const dugme = $('#cikis-dugmesi');
  dugme.disabled = true;
  try {
    await api('/api/admin/logout', { method: 'POST', govde: {} });
  } catch (hata) {
    if (hata.durum !== 401) {
      bildirimGoster(`Çıkış yapılamadı: ${hata.message}`, 'hata');
      dugme.disabled = false;
      return;
    }
  }
  dugme.disabled = false;
  girisEkraniniGoster('');
  bildirimGoster('Çıkış yapıldı.', 'bilgi');
});

/* ==========================================================================
   Veri yenileme
   ========================================================================== */

function yenilemeDurumuGuncelle(ek = '') {
  const kutu = $('#yenileme-durumu');
  const metin = $('#yenileme-metni');
  let ad = 'canli';
  let yazi = 'Canlı';
  if (!bugunMu()) {
    ad = 'durdu';
    yazi = 'Geçmiş tarih · otomatik yenileme kapalı';
  } else if (document.hidden) {
    ad = 'durdu';
    yazi = 'Sekme gizli · duraklatıldı';
  }
  if (ek === 'hata') {
    ad = 'hata';
    yazi = 'Bağlantı sorunu · yeniden denenecek';
  } else if (ad === 'canli' && durum.sonYenileme) {
    yazi = `Canlı · ${saatFormatla(durum.sonYenileme)}`;
  }
  kutu.dataset.durum = ad;
  metin.textContent = yazi;
}

async function verileriYukle({ sessiz = false } = {}) {
  if (durum.yenileniyor || !durum.girisYapildi) return;
  durum.yenileniyor = true;
  const surum = durum.surum;
  const tarih = durum.tarih;
  const yenileDugmesi = $('#yenile-dugmesi');
  yenileDugmesi.classList.add('donuyor');
  try {
    const sorgu = `?tarih=${encodeURIComponent(tarih)}`;
    const istekler = [
      istek(`/api/admin/orders${sorgu}`),
      istek(`/api/admin/bills${sorgu}`),
      durum.sekme === 'ozet' ? istek(`/api/admin/summary${sorgu}`) : null,
    ];
    const [siparisYaniti, hesapYaniti, ozetYaniti] = await Promise.all(istekler);

    // Bu arada tarih değiştiyse ya da yerel bir değişiklik yapıldıysa bu yanıt eskidir.
    if (tarih !== durum.tarih || !durum.girisYapildi) return;
    if (surum === durum.surum) {
      const imza = JSON.stringify([siparisYaniti.siparisler, hesapYaniti.hesaplar]);
      const degisti = imza !== durum.imza;
      durum.imza = imza;
      yeniSiparisleriIsle(siparisYaniti.siparisler);
      durum.siparisler = siparisYaniti.siparisler;
      durum.hesaplar = hesapYaniti.hesaplar;
      if (degisti || durum.bilinenIdler === null) hepsiniCiz();
    }
    if (ozetYaniti) {
      durum.ozet = ozetYaniti;
      ozetiCiz();
    }
    durum.sonYenileme = new Date();
    hataSeridi(null);
    yenilemeDurumuGuncelle();
  } catch (hata) {
    if (hata.oturumDustu) return;
    if (sessiz) yenilemeDurumuGuncelle('hata');
    else hataSeridi(`Veriler alınamadı: ${hata.message}`);
    if (!sessiz) yenilemeDurumuGuncelle('hata');
  } finally {
    durum.yenileniyor = false;
    yenileDugmesi.classList.remove('donuyor');
    $('#siparis-alani').removeAttribute('aria-busy');
  }
}

function otomatikYenile() {
  if (document.hidden || !bugunMu()) return;
  verileriYukle({ sessiz: true });
}

function yeniSiparisleriIsle(yeniListe) {
  const idler = new Set(yeniListe.map((s) => s.id));
  if (durum.bilinenIdler === null) {
    durum.bilinenIdler = idler;
    return;
  }
  const yeniler = yeniListe.filter((s) => !durum.bilinenIdler.has(s.id));
  durum.bilinenIdler = idler;
  if (!yeniler.length) return;
  const bitis = Date.now() + VURGU_SURESI;
  for (const s of yeniler) durum.vurgu.set(s.id, bitis);
  const ilk = yeniler[0];
  const nerede = ilk.tur === 'masa' ? `Masa ${ilk.masa}` : `Gel-al${ilk.musteri?.ad ? ` · ${ilk.musteri.ad}` : ''}`;
  bildirimGoster(yeniler.length > 1 ? `${yeniler.length} yeni sipariş geldi.` : `Yeni sipariş: ${nerede}`, 'basari');
  if (durum.sesAcik) bipCal();
}

/* ==========================================================================
   Sesli uyarı (Web Audio; varsayılan kapalı)
   ========================================================================== */

function bipCal() {
  try {
    const ctx = durum.ses;
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume();
    const simdi = ctx.currentTime;
    [880, 1175].forEach((frekans, i) => {
      const osc = ctx.createOscillator();
      const kazanc = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = frekans;
      const baslangic = simdi + i * 0.16;
      kazanc.gain.setValueAtTime(0.0001, baslangic);
      kazanc.gain.exponentialRampToValueAtTime(0.25, baslangic + 0.02);
      kazanc.gain.exponentialRampToValueAtTime(0.0001, baslangic + 0.14);
      osc.connect(kazanc).connect(ctx.destination);
      osc.start(baslangic);
      osc.stop(baslangic + 0.16);
    });
  } catch {
    /* ses desteklenmiyorsa sessizce geç */
  }
}

$('#ses-dugmesi').addEventListener('click', () => {
  durum.sesAcik = !durum.sesAcik;
  if (durum.sesAcik) {
    // Otomatik oynatma kuralı: bağlam kullanıcı etkileşimiyle oluşturulur.
    try {
      durum.ses ??= new (window.AudioContext || window.webkitAudioContext)();
      durum.ses.resume?.();
      bipCal();
    } catch {
      durum.sesAcik = false;
      bildirimGoster('Bu tarayıcıda sesli uyarı kullanılamıyor.', 'hata');
    }
  }
  $('#ses-dugmesi').setAttribute('aria-pressed', String(durum.sesAcik));
  $('#ses-metni').textContent = `Sesli uyarı: ${durum.sesAcik ? 'açık' : 'kapalı'}`;
});

/* ==========================================================================
   Sekmeler
   ========================================================================== */

function sekmeSec(ad, { odakla = false } = {}) {
  durum.sekme = ad;
  for (const sekme of $$('[data-sekme]')) {
    const secili = sekme.dataset.sekme === ad;
    sekme.setAttribute('aria-selected', String(secili));
    sekme.tabIndex = secili ? 0 : -1;
    if (secili && odakla) sekme.focus();
  }
  for (const panel of $$('.sekme-paneli')) panel.hidden = panel.id !== `p-${ad}`;
  if (ad === 'ozet') {
    durum.ozet = null;
    ozetiCiz();
    verileriYukle({ sessiz: false });
  }
  if (ad === 'masalar') masaKartlariniCiz();
}

$('#sekme-listesi').addEventListener('click', (olay) => {
  const sekme = olay.target.closest('[data-sekme]');
  if (sekme) sekmeSec(sekme.dataset.sekme);
});

$('#sekme-listesi').addEventListener('keydown', (olay) => {
  const sekmeler = $$('[data-sekme]');
  const simdiki = sekmeler.findIndex((s) => s.getAttribute('aria-selected') === 'true');
  let hedef = -1;
  if (olay.key === 'ArrowRight') hedef = (simdiki + 1) % sekmeler.length;
  else if (olay.key === 'ArrowLeft') hedef = (simdiki - 1 + sekmeler.length) % sekmeler.length;
  else if (olay.key === 'Home') hedef = 0;
  else if (olay.key === 'End') hedef = sekmeler.length - 1;
  if (hedef >= 0) {
    olay.preventDefault();
    sekmeSec(sekmeler[hedef].dataset.sekme, { odakla: true });
  }
});

/* ==========================================================================
   Tarih seçici / yenile
   ========================================================================== */

function tarihiAyarla(tarih) {
  if (!tarih || tarih === durum.tarih) return;
  durum.tarih = tarih;
  durum.bilinenIdler = null;
  durum.vurgu.clear();
  durum.imza = '';
  durum.siparisler = [];
  durum.hesaplar = [];
  durum.ozet = null;
  durum.surum += 1;
  $('#bugun-dugmesi').hidden = bugunMu();
  $('#siparis-alani').setAttribute('aria-busy', 'true');
  hepsiniCiz();
  yenilemeDurumuGuncelle();
  baslikGuncelle();
  // Çalışan bir yenileme varsa bitmesini bekleyip yeniden çek
  const dene = () => (durum.yenileniyor ? setTimeout(dene, 100) : verileriYukle());
  dene();
}

$('#tarih-girdisi').addEventListener('change', (olay) => {
  const deger = olay.target.value;
  if (!deger) {
    olay.target.value = durum.tarih;
    return;
  }
  tarihiAyarla(deger);
});

$('#bugun-dugmesi').addEventListener('click', () => {
  const bugun = bugununTarihi();
  $('#tarih-girdisi').value = bugun;
  tarihiAyarla(bugun);
});

$('#yenile-dugmesi').addEventListener('click', () => verileriYukle());

document.addEventListener('visibilitychange', () => {
  yenilemeDurumuGuncelle();
  if (!document.hidden && durum.girisYapildi && bugunMu()) verileriYukle({ sessiz: true });
});

/* ==========================================================================
   Sekme 1 — Siparişler
   ========================================================================== */

function hesapBul(id) {
  return durum.hesaplar.find((h) => h.id === id);
}

function siparisKartiOlustur(siparis) {
  const hesap = hesapBul(siparis.hesapId);
  const iptal = siparis.durum === 'iptal';
  const vurgulu = (durum.vurgu.get(siparis.id) ?? 0) > Date.now();

  const baslik =
    siparis.tur === 'masa'
      ? `Masa ${siparis.masa}`
      : `Gel-al${siparis.musteri?.ad ? ` · ${siparis.musteri.ad}` : ''}`;

  const meta = [];
  if (siparis.tur === 'gel-al') {
    if (siparis.musteri?.telefon) meta.push(el('span', { metin: siparis.musteri.telefon }));
    meta.push(
      el('span', {
        sinif: 'siparis-karti__teslim',
        metin: siparis.teslimSaati ? `Teslim saati ${siparis.teslimSaati}` : 'En kısa sürede',
      }),
    );
  }

  const kalemler = (siparis.kalemler || []).map((kalem) =>
    el(
      'li',
      { sinif: 'siparis-kalem' },
      el('span', { sinif: 'siparis-kalem__adet', metin: `${kalem.adet} ×` }),
      el(
        'span',
        { sinif: 'siparis-kalem__ad' },
        kalem.ad,
        kalem.not ? el('span', { sinif: 'kalem-notu', metin: kalem.not }) : null,
      ),
    ),
  );

  const eylemler = [];
  if (!iptal) {
    const indeks = DURUM_SIRASI.indexOf(siparis.durum);
    if (indeks < DURUM_SIRASI.length - 1) {
      eylemler.push(
        el('button', {
          sinif: `dugme dugme--buyuk dugme--tam ${indeks === 2 ? 'dugme--basari' : 'dugme--birincil'}`,
          type: 'button',
          metin: ILERI_ETIKETI[siparis.durum],
          veri: { eylem: 'ileri', id: siparis.id },
        }),
      );
    }
    const ikincil = [];
    if (indeks > 0) {
      ikincil.push(
        el('button', {
          sinif: 'dugme dugme--ikincil dugme--kucuk',
          type: 'button',
          metin: '← Geri al',
          title: `${durumBilgisi(DURUM_SIRASI[indeks - 1]).ad} durumuna döndür`,
          veri: { eylem: 'geri', id: siparis.id },
        }),
      );
    }
    ikincil.push(
      el('button', {
        sinif: 'dugme dugme--hayalet dugme--kucuk dugme-iptal',
        type: 'button',
        metin: 'İptal et',
        veri: { eylem: 'iptal', id: siparis.id },
      }),
    );
    eylemler.push(el('div', { sinif: 'siparis-karti__ikincil' }, ikincil));
  }

  return el(
    'article',
    {
      sinif: `siparis-karti${iptal ? ' siparis-karti--iptal' : ''}${vurgulu ? ' siparis-karti--yeni' : ''}`,
      veri: { id: siparis.id },
    },
    el(
      'header',
      { sinif: 'siparis-karti__ust' },
      el('h3', { sinif: 'siparis-karti__baslik', metin: baslik }),
      el('span', { sinif: 'siparis-karti__zaman', 'data-zaman': siparis.olusturma, metin: gecenSure(siparis.olusturma) }),
    ),
    el(
      'p',
      { sinif: 'siparis-karti__meta' },
      el('span', { sinif: 'siparis-karti__no', metin: siparis.id }),
      meta,
    ),
    el('ul', { sinif: 'siparis-kalemler' }, kalemler),
    siparis.not
      ? el('p', { sinif: 'siparis-notu' }, el('strong', { metin: 'Not: ' }), siparis.not)
      : null,
    el(
      'div',
      { sinif: 'siparis-karti__alt' },
      el('strong', { sinif: 'siparis-karti__toplam fiyat', metin: paraFormatla(siparis.toplam) }),
      hesap
        ? el(
            'span',
            { sinif: 'siparis-karti__hesap' },
            el('span', { sinif: 'metin-kucuk metin-ikincil', metin: 'Hesap' }),
            rozet(hesap.durum),
          )
        : null,
    ),
    eylemler.length ? el('div', { sinif: 'siparis-karti__eylemler' }, eylemler) : null,
  );
}

function siparisleriCiz() {
  const odak = document.activeElement?.closest?.('[data-eylem]');
  const odakAnahtari = odak ? `${odak.dataset.eylem}|${odak.dataset.id}` : null;

  const gruplar = Object.fromEntries([...DURUM_SIRASI, 'iptal'].map((d) => [d, []]));
  for (const s of durum.siparisler) (gruplar[s.durum] ?? gruplar.alindi).push(s);

  const eskidenYeniye = (a, b) => new Date(a.olusturma) - new Date(b.olusturma);
  const yenidenEskiye = (a, b) => new Date(b.olusturma) - new Date(a.olusturma);

  for (const [ad, liste] of Object.entries(gruplar)) {
    const sirali = [...liste].sort(ad === 'teslim-edildi' || ad === 'iptal' ? yenidenEskiye : eskidenYeniye);
    const kap = $(`[data-liste="${ad}"]`);
    kap.replaceChildren(
      ...(sirali.length
        ? sirali.map(siparisKartiOlustur)
        : [el('p', { sinif: 'sutun__bos', metin: ad === 'iptal' ? 'İptal edilen sipariş yok.' : 'Sipariş yok' })]),
    );
    $(`[data-sutun-sayi="${ad}"]`).textContent = String(liste.length);
    const cipSayisi = $(`[data-sayi="${ad}"]`);
    if (cipSayisi) cipSayisi.textContent = String(liste.length);
  }
  $('[data-sayi="hepsi"]').textContent = String(durum.siparisler.length);

  const bekleyen = gruplar.alindi.length + gruplar.hazirlaniyor.length + gruplar.hazir.length;
  $('#sayi-siparisler').textContent = String(bekleyen);

  if (odakAnahtari) {
    const [eylem, id] = odakAnahtari.split('|');
    const hedef = $$('[data-eylem]').find((d) => d.dataset.eylem === eylem && d.dataset.id === id);
    hedef?.focus({ preventScroll: true });
  }
}

$('#siparis-cipleri').addEventListener('click', (olay) => {
  const cip = olay.target.closest('[data-filtre]');
  if (!cip) return;
  durum.siparisFiltresi = cip.dataset.filtre;
  for (const c of $$('#siparis-cipleri .cip')) c.setAttribute('aria-pressed', String(c === cip));
  $('#siparis-alani').dataset.filtre = durum.siparisFiltresi;
  $('#iptal-bolumu').open = durum.siparisFiltresi === 'iptal';
});

async function siparisDurumunuDegistir(id, yeniDurum) {
  durum.surum += 1;
  const sonuc = await istek(`/api/admin/orders/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    govde: { durum: yeniDurum },
  });
  const i = durum.siparisler.findIndex((s) => s.id === id);
  if (i >= 0) durum.siparisler[i] = sonuc.siparis;
  const h = durum.hesaplar.findIndex((x) => x.id === sonuc.hesap.id);
  if (h >= 0) durum.hesaplar[h] = sonuc.hesap;
  durum.surum += 1;
  durum.imza = '';
  hepsiniCiz();
  return sonuc;
}

$('#siparis-alani').addEventListener('click', async (olay) => {
  const dugme = olay.target.closest('button[data-eylem]');
  if (!dugme) return;
  const id = dugme.dataset.id;
  const siparis = durum.siparisler.find((s) => s.id === id);
  if (!siparis) return;
  const indeks = DURUM_SIRASI.indexOf(siparis.durum);

  if (dugme.dataset.eylem === 'iptal') {
    const baslik = siparis.tur === 'masa' ? `Masa ${siparis.masa}` : `Gel-al · ${siparis.musteri?.ad ?? ''}`;
    onayIste({
      baslik: 'Siparişi iptal et',
      metin: `${baslik} · ${siparis.id} siparişi (${paraFormatla(siparis.toplam)}) iptal edilecek ve hesap toplamından düşülecek. Bu işlem geri alınamaz.`,
      onayEtiketi: 'Siparişi iptal et',
      vazgecEtiketi: 'Vazgeç',
      islem: async () => {
        await siparisDurumunuDegistir(id, 'iptal');
        bildirimGoster('Sipariş iptal edildi.', 'bilgi');
      },
    });
    return;
  }

  const hedef = dugme.dataset.eylem === 'ileri' ? DURUM_SIRASI[indeks + 1] : DURUM_SIRASI[indeks - 1];
  if (!hedef) return;
  dugme.disabled = true;
  dugme.setAttribute('aria-busy', 'true');
  try {
    await siparisDurumunuDegistir(id, hedef);
  } catch (hata) {
    if (!hata.oturumDustu) {
      bildirimGoster(hata.message, 'hata');
      verileriYukle({ sessiz: true });
    }
  } finally {
    dugme.disabled = false;
    dugme.removeAttribute('aria-busy');
  }
});

/* ==========================================================================
   Onay diyaloğu
   ========================================================================== */

const onayDiyalog = $('#onay-diyalog');
let onayIslemi = null;

function onayIste({ baslik, metin, onayEtiketi, vazgecEtiketi = 'Vazgeç', islem }) {
  $('#onay-baslik').textContent = baslik;
  $('#onay-metin').textContent = metin;
  $('#onay-tamam').textContent = onayEtiketi;
  $('#onay-vazgec').textContent = vazgecEtiketi;
  const hata = $('#onay-hata');
  hata.hidden = true;
  $('p', hata).textContent = '';
  onayIslemi = islem;
  onayDiyalog.showModal();
  $('#onay-vazgec').focus();
}

$('#onay-vazgec').addEventListener('click', () => onayDiyalog.close());

$('#onay-tamam').addEventListener('click', async () => {
  const dugme = $('#onay-tamam');
  const hata = $('#onay-hata');
  hata.hidden = true;
  dugme.disabled = true;
  dugme.setAttribute('aria-busy', 'true');
  try {
    await onayIslemi?.();
    onayDiyalog.close();
  } catch (sebep) {
    if (sebep.oturumDustu) return;
    $('p', hata).textContent = sebep.message;
    hata.hidden = false;
    if (sebep.durum === 409) verileriYukle({ sessiz: true });
  } finally {
    dugme.disabled = false;
    dugme.removeAttribute('aria-busy');
  }
});

/* ==========================================================================
   Sekme 2 — Hesaplar
   ========================================================================== */

function hesapBasligi(hesap) {
  if (hesap.tur === 'masa') return `Masa ${hesap.masa}`;
  const ilk = siparisleriBul(hesap)[0];
  return `Gel-al · ${ilk?.musteri?.ad ?? 'müşteri'}`;
}

function siparisleriBul(hesap) {
  const harita = new Map(durum.siparisler.map((s) => [s.id, s]));
  return (hesap.siparisIdleri || [])
    .map((id) => harita.get(id))
    .filter(Boolean)
    .sort((a, b) => new Date(a.olusturma) - new Date(b.olusturma));
}

function odemeMetni(hesap) {
  if (!hesap.odeme) return '';
  return `${ODEME_YONTEMLERI[hesap.odeme.yontem] ?? hesap.odeme.yontem} · ${saatFormatla(hesap.odeme.tarih)}`;
}

function kpi(etiket, deger, alt = '') {
  return el(
    'div',
    { sinif: 'kpi' },
    el('span', { sinif: 'kpi__etiket', metin: etiket }),
    el('strong', { sinif: 'kpi__deger', metin: deger }),
    alt ? el('span', { sinif: 'kpi__alt', metin: alt }) : null,
  );
}

function hesaplariCiz() {
  const acik = durum.hesaplar.filter((h) => h.durum === 'acik' && h.toplam > 0);
  const odenmis = durum.hesaplar.filter((h) => h.durum === 'odendi');
  const sayilar = { acik: acik.length, odendi: odenmis.length, hepsi: durum.hesaplar.length };
  for (const [ad, sayi] of Object.entries(sayilar)) $(`[data-hsayi="${ad}"]`).textContent = String(sayi);
  $('#sayi-hesaplar').textContent = String(acik.length);

  $('#hesap-ozeti').replaceChildren(
    kpi('Açık hesap', String(acik.length)),
    kpi('Açık hesap toplamı', paraFormatla(acik.reduce((t, h) => t + h.toplam, 0)), 'tahsil edilecek'),
  );

  let liste = durum.hesaplar;
  if (durum.hesapFiltresi === 'acik') liste = acik; // toplamı 0 olan (hepsi iptal) hesaplar yalnızca "Tümü"nde görünür
  else if (durum.hesapFiltresi === 'odendi') liste = odenmis;

  const kap = $('#hesap-listesi');
  if (!liste.length) {
    kap.replaceChildren(
      el(
        'div',
        { sinif: 'bos-durum' },
        el('img', { sinif: 'bos-durum__gorsel', src: '/img/bos-fincan.svg', alt: '', width: '120', height: '120' }),
        el('h3', { sinif: 'bos-durum__baslik', metin: 'Gösterilecek hesap yok' }),
        el('p', { sinif: 'bos-durum__metin', metin: 'Bu tarih ve filtre için hesap bulunamadı.' }),
      ),
    );
    return;
  }

  const satirlar = liste.map((hesap) => {
    const siparisler = siparisleriBul(hesap);
    const gecerli = siparisler.filter((s) => s.durum !== 'iptal').length;
    const iptalSayisi = siparisler.length - gecerli;
    return el(
      'tr',
      { sinif: 'hesap-satiri', tabindex: '0', veri: { id: hesap.id }, role: 'button', 'aria-label': `${hesapBasligi(hesap)} hesabının ayrıntısını aç` },
      el('td', { 'data-etiket': 'Hesap', sinif: 'hesap-satiri__ad' }, el('strong', { metin: hesapBasligi(hesap) })),
      el('td', { 'data-etiket': 'Sipariş', sinif: 'sayi' }, `${gecerli}`, iptalSayisi ? el('small', { sinif: 'metin-ikincil', metin: ` (+${iptalSayisi} iptal)` }) : null),
      el('td', { 'data-etiket': 'Toplam', sinif: 'sayi fiyat', metin: paraFormatla(hesap.toplam) }),
      el('td', { 'data-etiket': 'Açılış', metin: saatFormatla(hesap.olusturma) }),
      el('td', { 'data-etiket': 'Durum' }, rozet(hesap.durum)),
      el('td', { 'data-etiket': 'Ödeme', metin: odemeMetni(hesap) || '—' }),
    );
  });

  kap.replaceChildren(
    el(
      'div',
      { sinif: 'tablo-sarmal' },
      el(
        'table',
        { sinif: 'tablo tablo--hesaplar' },
        el(
          'thead',
          {},
          el(
            'tr',
            {},
            el('th', { scope: 'col', metin: 'Hesap' }),
            el('th', { scope: 'col', sinif: 'sayi', metin: 'Sipariş' }),
            el('th', { scope: 'col', sinif: 'sayi', metin: 'Toplam' }),
            el('th', { scope: 'col', metin: 'Açılış' }),
            el('th', { scope: 'col', metin: 'Durum' }),
            el('th', { scope: 'col', metin: 'Ödeme' }),
          ),
        ),
        el('tbody', {}, satirlar),
      ),
    ),
  );
}

$('#hesap-cipleri').addEventListener('click', (olay) => {
  const cip = olay.target.closest('[data-hfiltre]');
  if (!cip) return;
  durum.hesapFiltresi = cip.dataset.hfiltre;
  for (const c of $$('#hesap-cipleri .cip')) c.setAttribute('aria-pressed', String(c === cip));
  hesaplariCiz();
});

function hesapSatiriniAc(olay) {
  const satir = olay.target.closest('.hesap-satiri');
  if (satir) hesapDiyaloguAc(satir.dataset.id);
}
$('#hesap-listesi').addEventListener('click', hesapSatiriniAc);
$('#hesap-listesi').addEventListener('keydown', (olay) => {
  if (olay.key === 'Enter' || olay.key === ' ') {
    olay.preventDefault();
    hesapSatiriniAc(olay);
  }
});

/* ---- Hesap ayrıntı diyaloğu ---- */

const hesapDiyalog = $('#hesap-diyalog');

function hesapDiyaloguAc(id) {
  durum.acikHesapId = id;
  odemeFormunuKapat();
  hesapDetayiniCiz();
  if (!hesapDiyalog.open) hesapDiyalog.showModal();
}

hesapDiyalog.addEventListener('close', () => {
  durum.acikHesapId = null;
  odemeFormunuKapat();
});

function hesapDetayiniCiz() {
  if (!hesapDiyalog.open && !durum.acikHesapId) return;
  const hesap = hesapBul(durum.acikHesapId);
  if (!hesap) {
    if (hesapDiyalog.open) hesapDiyalog.close();
    return;
  }
  $('#hesap-diyalog-baslik').textContent = `${hesapBasligi(hesap)} · hesap`;
  const siparisler = siparisleriBul(hesap);

  const bloklar = siparisler.map((s) => {
    const iptal = s.durum === 'iptal';
    return el(
      'section',
      { sinif: `hesap-siparis${iptal ? ' hesap-siparis--iptal' : ''}` },
      el(
        'header',
        { sinif: 'hesap-siparis__ust' },
        el('span', { sinif: 'hesap-siparis__no', metin: `${s.id} · ${saatFormatla(s.olusturma)}` }),
        rozet(s.durum),
      ),
      el(
        'ul',
        { sinif: 'ozet-liste' },
        (s.kalemler || []).map((k) =>
          el(
            'li',
            { sinif: 'ozet-satir' },
            el(
              'span',
              { sinif: 'ozet-satir__ad' },
              `${k.adet} × ${k.ad}`,
              k.not ? el('small', { sinif: 'ozet-satir__not', metin: k.not }) : null,
            ),
            el('span', { sinif: 'ozet-satir__tutar', metin: paraFormatla(k.tutar) }),
          ),
        ),
      ),
      s.not ? el('p', { sinif: 'siparis-notu' }, el('strong', { metin: 'Not: ' }), s.not) : null,
      iptal ? el('p', { sinif: 'metin-kucuk metin-ikincil', metin: 'İptal edildi — toplama dahil değil.' }) : null,
    );
  });

  const ozet = [
    el('div', { sinif: 'hesap-ozeti-satiri' }, rozet(hesap.durum), el('span', { sinif: 'metin-ikincil', metin: `Açılış ${saatFormatla(hesap.olusturma)}` }), hesap.odeme ? el('span', { sinif: 'metin-ikincil', metin: `Ödeme: ${odemeMetni(hesap)}` }) : null),
    ...(bloklar.length ? bloklar : [el('p', { sinif: 'metin-ikincil', metin: 'Bu hesapta sipariş bulunamadı.' })]),
    el('ul', { sinif: 'ozet-liste' }, el('li', { sinif: 'ozet-satir ozet-satir--toplam' }, el('span', { metin: 'Toplam' }), el('span', { sinif: 'ozet-satir__tutar', metin: paraFormatla(hesap.toplam) }))),
  ];
  $('#hesap-detay').replaceChildren(...ozet);

  const odeBtn = $('#odeme-ac');
  const odenmis = hesap.durum === 'odendi';
  odeBtn.hidden = odenmis;
  odeBtn.disabled = hesap.toplam <= 0;
  odeBtn.title = hesap.toplam <= 0 ? 'Toplamı 0 olan hesaptan ödeme alınamaz' : '';
  $('#odeme-onayla').textContent = `Ödemeyi onayla · ${paraFormatla(hesap.toplam)}`;
  if (odenmis) odemeFormunuKapat();
}

function odemeFormunuKapat() {
  $('#odeme-formu').hidden = true;
  $('#hesap-alt').hidden = false;
  const hata = $('#odeme-hata');
  hata.hidden = true;
  $('p', hata).textContent = '';
}

$('#odeme-ac').addEventListener('click', () => {
  $('#odeme-formu').hidden = false;
  $('#hesap-alt').hidden = true;
  $('input[name="yontem"]:checked', $('#odeme-formu')).focus();
  $('#odeme-formu').scrollIntoView({ block: 'nearest' });
});

$('#odeme-vazgec').addEventListener('click', odemeFormunuKapat);

$('#odeme-formu').addEventListener('submit', async (olay) => {
  olay.preventDefault();
  const hesap = hesapBul(durum.acikHesapId);
  if (!hesap) return;
  const yontem = new FormData(olay.currentTarget).get('yontem');
  const dugme = $('#odeme-onayla');
  const hataKutusu = $('#odeme-hata');
  hataKutusu.hidden = true;
  dugme.disabled = true;
  dugme.setAttribute('aria-busy', 'true');
  try {
    durum.surum += 1;
    const { hesap: yeni } = await istek(`/api/admin/bills/${encodeURIComponent(hesap.id)}/pay`, {
      govde: { yontem },
    });
    const i = durum.hesaplar.findIndex((h) => h.id === yeni.id);
    if (i >= 0) durum.hesaplar[i] = yeni;
    durum.surum += 1;
    durum.imza = '';
    hepsiniCiz();
    bildirimGoster(`${hesapBasligi(yeni)} hesabı ödendi (${ODEME_YONTEMLERI[yontem]}).`, 'basari');
    odemeFormunuKapat();
  } catch (hata) {
    if (hata.oturumDustu) return;
    $('p', hataKutusu).textContent = hata.message;
    hataKutusu.hidden = false;
    if (hata.durum === 409) verileriYukle({ sessiz: true });
  } finally {
    dugme.disabled = false;
    dugme.removeAttribute('aria-busy');
  }
});

/* ==========================================================================
   Sekme 3 — Günün özeti
   ========================================================================== */

function ozetiCiz() {
  const kap = $('#ozet-icerik');
  const veri = durum.ozet;
  if (!veri) {
    kap.replaceChildren(
      el(
        'div',
        { sinif: 'kpi-seridi', 'aria-busy': 'true' },
        ...[1, 2, 3, 4].map(() => el('div', { sinif: 'kpi' }, el('span', { sinif: 'iskelet iskelet--metin iskelet--kisa', 'aria-hidden': 'true' }), el('span', { sinif: 'iskelet iskelet--baslik', 'aria-hidden': 'true' }))),
      ),
    );
    return;
  }

  const enCok = veri.enCokSatanlar || [];
  const maks = Math.max(1, ...enCok.map((u) => u.adet));

  kap.replaceChildren(
    el(
      'div',
      { sinif: 'kpi-seridi kpi-seridi--buyuk' },
      kpi('Sipariş sayısı', String(veri.siparisSayisi), 'iptal edilenler hariç'),
      kpi('Ciro', paraFormatla(veri.ciro), 'ödenmiş hesapların toplamı'),
      kpi('Açık hesap', String(veri.acikHesapSayisi), 'henüz ödenmedi'),
      kpi('Açık hesap toplamı', paraFormatla(veri.acikHesapToplami), 'tahsil edilecek'),
    ),
    el(
      'section',
      { sinif: 'kart kart--duz cok-satan' },
      el(
        'div',
        { sinif: 'kart__govde' },
        el('h2', { sinif: 'cok-satan__baslik', metin: 'En çok satanlar' }),
        enCok.length
          ? el(
              'ol',
              { sinif: 'cubuk-liste' },
              enCok.map((urun, i) =>
                el(
                  'li',
                  { sinif: 'cubuk' },
                  el('span', { sinif: 'cubuk__sira', metin: String(i + 1) }),
                  el('span', { sinif: 'cubuk__ad', metin: urun.ad }),
                  el('span', { sinif: 'cubuk__iz', 'aria-hidden': 'true' }, el('span', { sinif: 'cubuk__dolgu', style: `width:${Math.max(4, (urun.adet / maks) * 100)}%` })),
                  el('span', { sinif: 'cubuk__deger', metin: `${urun.adet} adet` }),
                ),
              ),
            )
          : el('p', { sinif: 'metin-ikincil', metin: 'Bu tarihte henüz satış yok.' }),
      ),
    ),
  );
}

/* ==========================================================================
   Sekme 4 — Masa bağlantıları
   ========================================================================== */

async function masaKartlariniCiz() {
  const kap = $('#masa-kartlari');
  let masaSayisi = durum.menu?.masaSayisi;
  if (!masaSayisi) {
    try {
      durum.menu = await menuGetir();
      masaSayisi = durum.menu.masaSayisi;
    } catch (hata) {
      kap.replaceChildren(
        el(
          'div',
          { sinif: 'bos-durum bos-durum--hata' },
          el('h3', { sinif: 'bos-durum__baslik', metin: 'Masa bilgisi alınamadı' }),
          el('p', { sinif: 'bos-durum__metin', metin: hata.message }),
          el('button', { sinif: 'dugme dugme--ikincil', type: 'button', metin: 'Yeniden dene', veri: { yeniden: '1' } }),
        ),
      );
      return;
    }
  }
  if (kap.dataset.hazir === String(masaSayisi)) return;
  kap.dataset.hazir = String(masaSayisi);

  const kartlar = [];
  for (let n = 1; n <= masaSayisi; n += 1) {
    const baglanti = `${location.origin}/masa.html?masa=${n}`;
    kartlar.push(
      el(
        'article',
        { sinif: 'masa-kart' },
        el('h3', { sinif: 'masa-kart__no' }, el('span', { sinif: 'masa-kart__etiket', metin: 'Masa' }), el('span', { metin: String(n) })),
        el('p', { sinif: 'masa-kart__yonerge', metin: 'Sipariş vermek için bu bağlantıyı açın' }),
        el('p', { sinif: 'masa-kart__baglanti', metin: baglanti }),
        el(
          'div',
          { sinif: 'masa-kart__eylemler' },
          el('button', { sinif: 'dugme dugme--ikincil dugme--kucuk', type: 'button', metin: 'Kopyala', veri: { kopyala: baglanti } }),
          el('a', { sinif: 'dugme dugme--hayalet dugme--kucuk', href: baglanti, target: '_blank', rel: 'noopener', metin: 'Yeni sekmede aç' }),
        ),
      ),
    );
  }
  kap.replaceChildren(...kartlar);
}

async function panoyaKopyala(metin) {
  try {
    await navigator.clipboard.writeText(metin);
    return true;
  } catch {
    const alan = el('textarea', { sinif: 'ekran-okuyucu', 'aria-hidden': 'true' });
    alan.value = metin;
    document.body.append(alan);
    alan.select();
    let basarili = false;
    try {
      basarili = document.execCommand('copy');
    } catch {
      basarili = false;
    }
    alan.remove();
    return basarili;
  }
}

$('#masa-kartlari').addEventListener('click', async (olay) => {
  if (olay.target.closest('[data-yeniden]')) {
    masaKartlariniCiz();
    return;
  }
  const dugme = olay.target.closest('[data-kopyala]');
  if (!dugme) return;
  const tamam = await panoyaKopyala(dugme.dataset.kopyala);
  if (tamam) {
    bildirimGoster('Bağlantı kopyalandı.', 'basari');
    const eski = dugme.textContent;
    dugme.textContent = 'Kopyalandı ✓';
    setTimeout(() => {
      dugme.textContent = eski;
    }, 1800);
  } else {
    bildirimGoster('Kopyalanamadı. Bağlantıyı elle seçip kopyalayın.', 'hata');
  }
});

$('#yazdir-dugmesi').addEventListener('click', () => window.print());

/* ==========================================================================
   Çizim ve başlatma
   ========================================================================== */

function hepsiniCiz() {
  siparisleriCiz();
  hesaplariCiz();
  hesapDetayiniCiz();
  baslikGuncelle();
}

async function panelBaslat() {
  durum.girisYapildi = true;
  durum.tarih = bugununTarihi();
  const tarihGirdisi = $('#tarih-girdisi');
  tarihGirdisi.value = durum.tarih;
  tarihGirdisi.max = durum.tarih;
  $('#bugun-dugmesi').hidden = true;
  durum.bilinenIdler = null;
  durum.imza = '';
  gorunumGoster('panel');
  sekmeSec('siparisler');
  hepsiniCiz();
  yenilemeDurumuGuncelle();
  clearInterval(durum.zamanlayici);
  durum.zamanlayici = setInterval(() => {
    otomatikYenile();
    sureleriGuncelle();
    // Vurgu süresi dolanları temizle
    const simdi = Date.now();
    for (const [id, bitis] of durum.vurgu) {
      if (bitis <= simdi) {
        durum.vurgu.delete(id);
        $(`.siparis-karti[data-id="${CSS.escape(id)}"]`)?.classList.remove('siparis-karti--yeni');
      }
    }
  }, YENILEME_ARALIGI);
  await verileriYukle();
}

// Dakika bazında süre metinlerini yenile (10 sn aralığında zaten yapılıyor)
window.addEventListener('beforeunload', () => clearInterval(durum.zamanlayici));

(async function ac() {
  try {
    await api('/api/admin/me');
    await panelBaslat();
  } catch (hata) {
    if (hata.durum === 401) {
      girisEkraniniGoster('');
    } else {
      girisEkraniniGoster('');
      $('#giris-uyari').hidden = false;
      $('#giris-uyari-metin').textContent = `Sunucuya ulaşılamadı: ${hata.message}`;
    }
  }
})();
