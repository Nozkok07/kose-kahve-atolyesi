/**
 * odeme.js — Simüle kart ödeme diyaloğu (ES module).
 *
 *   import { odemeDiyaloguAc } from '/js/odeme.js';
 *   const hesap = await odemeDiyaloguAc({ hesapId, tutar });   // tutar: kuruş (yalnızca gösterim)
 *   // hesap: ödenmiş hesap nesnesi | null (kullanıcı vazgeçti)
 *
 * Gerçek kart bilgisi İSTENMEZ: yalnızca test kartları. Kart verisi hiçbir yerde saklanmaz veya
 * loglanmaz; diyalog kapanınca alanlar temizlenir. autocomplete="off" kasıtlıdır (tarayıcı
 * kullanıcının gerçek kayıtlı kartını önermesin).
 */
import { alanHatasi, api, paraFormatla } from './ortak.js';

const TEST_KARTLARI = {
  basarili: { numara: '4242 4242 4242 4242', ad: 'TEST KULLANICI', skt: '12/30', cvv: '123' },
  reddedilen: { numara: '4000 0000 0000 0002', ad: 'TEST KULLANICI', skt: '12/30', cvv: '123' },
};

let diyalog = null;
let acikIslem = null; // { coz, hesapId }

function diyaloguOlustur() {
  const d = document.createElement('dialog');
  d.className = 'diyalog odeme-diyalogu';
  d.setAttribute('aria-labelledby', 'odeme-baslik');
  d.setAttribute('data-disari-kapatmaz', '');
  d.innerHTML = `
    <form class="diyalog__ic" novalidate autocomplete="off" data-odeme-form>
      <div class="diyalog__ust">
        <h2 class="diyalog__baslik" id="odeme-baslik">Kartla öde</h2>
        <button class="simge-dugme" type="button" data-odeme-kapat aria-label="Ödemeyi kapat">
          <svg class="simge" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </div>
      <div class="diyalog__govde">
        <div class="uyari-kutusu uyari-kutusu--uyari odeme-simulasyon" role="note">
          <svg class="uyari-kutusu__simge" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 2.8 19.5h18.4Z"/><path d="M12 10v4M12 17h.01"/></svg>
          <div>
            <strong class="uyari-kutusu__baslik">Bu bir simülasyondur, gerçek kart bilgisi girmeyin.</strong>
            <p>Yalnızca test kartları çalışır. Başarılı: <code>4242 4242 4242 4242</code> · Reddedilen: <code>4000 0000 0000 0002</code>. Son kullanma tarihi gelecekte herhangi bir ay, CVV herhangi 3 hane.</p>
            <div class="odeme-hizli">
              <button class="dugme dugme--hayalet dugme--kucuk" type="button" data-odeme-doldur="basarili">Başarılı test kartını doldur</button>
              <button class="dugme dugme--hayalet dugme--kucuk" type="button" data-odeme-doldur="reddedilen">Reddedilen kartı doldur</button>
            </div>
          </div>
        </div>

        <p class="odeme-tutar" aria-live="polite">Ödenecek tutar: <strong class="fiyat" data-odeme-tutar></strong></p>

        <div class="uyari-kutusu uyari-kutusu--hata" role="alert" data-odeme-hata hidden>
          <svg class="uyari-kutusu__simge" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 2.8 19.5h18.4Z"/><path d="M12 10v4M12 17h.01"/></svg>
          <p data-odeme-hata-metni></p>
        </div>

        <div class="yigin">
          <div class="alan">
            <label class="alan__etiket" for="odeme-ad">Kart üzerindeki ad</label>
            <input class="girdi" id="odeme-ad" name="odeme-test-ad" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="100" data-odeme-ad>
            <p class="alan__hata" hidden></p>
          </div>
          <div class="alan">
            <label class="alan__etiket" for="odeme-numara">Kart numarası</label>
            <input class="girdi" id="odeme-numara" name="odeme-test-numara" type="text" inputmode="numeric" autocomplete="off" placeholder="0000 0000 0000 0000" maxlength="19" spellcheck="false" data-odeme-numara>
            <p class="alan__hata" hidden></p>
          </div>
          <div class="odeme-satir">
            <div class="alan">
              <label class="alan__etiket" for="odeme-skt">Son kullanma (AA/YY)</label>
              <input class="girdi" id="odeme-skt" name="odeme-test-skt" type="text" inputmode="numeric" autocomplete="off" placeholder="AA/YY" maxlength="5" spellcheck="false" data-odeme-skt>
              <p class="alan__hata" hidden></p>
            </div>
            <div class="alan">
              <label class="alan__etiket" for="odeme-cvv">CVV</label>
              <input class="girdi" id="odeme-cvv" name="odeme-test-cvv" type="text" inputmode="numeric" autocomplete="off" placeholder="123" maxlength="3" spellcheck="false" data-odeme-cvv>
              <p class="alan__hata" hidden></p>
            </div>
          </div>
        </div>
      </div>
      <div class="diyalog__alt">
        <button class="dugme dugme--ikincil" type="button" data-odeme-kapat>Vazgeç</button>
        <button class="dugme dugme--birincil" type="submit" data-odeme-gonder>Öde</button>
      </div>
    </form>`;
  document.body.append(d);

  const alan = (sel) => d.querySelector(sel);
  const girdiler = {
    ad: alan('[data-odeme-ad]'),
    numara: alan('[data-odeme-numara]'),
    skt: alan('[data-odeme-skt]'),
    cvv: alan('[data-odeme-cvv]'),
  };

  // Otomatik biçimlendirme
  girdiler.numara.addEventListener('input', () => {
    const rakamlar = girdiler.numara.value.replace(/\D/g, '').slice(0, 16);
    girdiler.numara.value = rakamlar.replace(/(\d{4})(?=\d)/g, '$1 ');
    alanHatasi(girdiler.numara, null);
  });
  girdiler.skt.addEventListener('input', (olay) => {
    let rakamlar = girdiler.skt.value.replace(/D/g, '').slice(0, 4);
    if (rakamlar.length === 1 && Number(rakamlar) > 1) rakamlar = `0${rakamlar}`;
    const siliniyor = String(olay.inputType || '').startsWith('delete');
    if (rakamlar.length > 2) girdiler.skt.value = `${rakamlar.slice(0, 2)}/${rakamlar.slice(2)}`;
    else girdiler.skt.value = rakamlar.length === 2 && !siliniyor ? `${rakamlar}/` : rakamlar;
    alanHatasi(girdiler.skt, null);
  });
  girdiler.cvv.addEventListener('input', () => {
    girdiler.cvv.value = girdiler.cvv.value.replace(/\D/g, '').slice(0, 3);
    alanHatasi(girdiler.cvv, null);
  });
  girdiler.ad.addEventListener('input', () => alanHatasi(girdiler.ad, null));

  d.addEventListener('click', (olay) => {
    if (olay.target.closest('[data-odeme-kapat]')) {
      if (!d.querySelector('[data-odeme-gonder]').hasAttribute('aria-busy')) d.close();
      return;
    }
    const doldur = olay.target.closest('[data-odeme-doldur]');
    if (doldur) {
      const kart = TEST_KARTLARI[doldur.dataset.odemeDoldur];
      girdiler.ad.value = kart.ad;
      girdiler.numara.value = kart.numara;
      girdiler.skt.value = kart.skt;
      girdiler.cvv.value = kart.cvv;
      Object.values(girdiler).forEach((g) => alanHatasi(g, null));
      hatayiGoster(null);
      girdiler.numara.focus();
    }
  });

  // Gönderim sırasında Esc ile kapanmasın
  d.addEventListener('cancel', (olay) => {
    if (d.querySelector('[data-odeme-gonder]').hasAttribute('aria-busy')) olay.preventDefault();
  });

  d.addEventListener('close', () => {
    // Kart verisini temizle
    Object.values(girdiler).forEach((g) => {
      g.value = '';
      alanHatasi(g, null);
    });
    hatayiGoster(null);
    const dugme = d.querySelector('[data-odeme-gonder]');
    dugme.removeAttribute('aria-busy');
    dugme.disabled = false;
    const islem = acikIslem;
    acikIslem = null;
    islem?.coz(islem.sonuc ?? null);
  });

  d.querySelector('form').addEventListener('submit', (olay) => {
    olay.preventDefault();
    gonder();
  });

  function hatayiGoster(mesaj) {
    const kutu = alan('[data-odeme-hata]');
    kutu.hidden = !mesaj;
    alan('[data-odeme-hata-metni]').textContent = mesaj || '';
  }

  function onDogrula() {
    let ilkHata = null;
    const hata = (girdi, mesaj) => {
      alanHatasi(girdi, mesaj);
      ilkHata ??= girdi;
    };
    const ad = girdiler.ad.value.trim();
    if (ad.length < 2) hata(girdiler.ad, 'Kart üzerindeki adı girin.');

    const numara = girdiler.numara.value.replace(/\D/g, '');
    if (numara.length !== 16) hata(girdiler.numara, 'Kart numarası 16 haneli olmalı.');
    else if (!luhn(numara)) hata(girdiler.numara, 'Kart numarası geçersiz. Test kartlarından birini kullanın.');

    const skt = /^(\d{2})\/(\d{2})$/.exec(girdiler.skt.value);
    if (!skt) hata(girdiler.skt, 'AA/YY biçiminde girin (ör. 12/30).');
    else {
      const ay = Number(skt[1]);
      const yil = 2000 + Number(skt[2]);
      const simdi = new Date();
      if (ay < 1 || ay > 12) hata(girdiler.skt, 'Ay 01 ile 12 arasında olmalı.');
      else if (yil < simdi.getFullYear() || (yil === simdi.getFullYear() && ay < simdi.getMonth() + 1)) {
        hata(girdiler.skt, 'Kartın son kullanma tarihi geçmiş.');
      }
    }
    if (!/^\d{3}$/.test(girdiler.cvv.value)) hata(girdiler.cvv, 'CVV 3 haneli olmalı.');

    ilkHata?.focus();
    return !ilkHata;
  }

  function sunucuHatasiniAlanaYansit(mesaj) {
    const m = String(mesaj).toLocaleLowerCase('tr');
    const hedef = m.includes('numara') ? girdiler.numara : m.includes('ad soyad') ? girdiler.ad : m.includes('son kullanma') ? girdiler.skt : m.includes('cvv') ? girdiler.cvv : null;
    if (hedef) {
      alanHatasi(hedef, mesaj);
      hedef.focus();
    } else hatayiGoster(mesaj);
  }

  async function gonder() {
    const dugme = d.querySelector('[data-odeme-gonder]');
    if (dugme.hasAttribute('aria-busy') || !acikIslem) return;
    hatayiGoster(null);
    if (!onDogrula()) return;

    const { hesapId } = acikIslem;
    dugme.setAttribute('aria-busy', 'true');
    dugme.disabled = true;
    try {
      const yanit = await api(`/api/bills/${encodeURIComponent(hesapId)}/pay`, {
        govde: {
          kart: {
            adSoyad: girdiler.ad.value.trim(),
            numara: girdiler.numara.value.replace(/\D/g, ''),
            skt: girdiler.skt.value,
            cvv: girdiler.cvv.value,
          },
        },
      });
      sonuclandir(yanit.hesap);
    } catch (hata) {
      if (hata.durum === 409) {
        // Zaten ödenmiş: hesabı çekip başarı say
        try {
          const { hesap } = await api(`/api/bills/${encodeURIComponent(hesapId)}`);
          sonuclandir(hesap);
          return;
        } catch (hata2) {
          hatayiGoster(hata2.message);
        }
      } else if (hata.durum === 402) {
        hatayiGoster('Kart reddedildi. Lütfen başka bir kart deneyin.');
        girdiler.numara.focus();
      } else if (hata.durum === 400) {
        sunucuHatasiniAlanaYansit(hata.message);
      } else {
        hatayiGoster(hata.message);
      }
      dugme.removeAttribute('aria-busy');
      dugme.disabled = false;
    }
  }

  function sonuclandir(hesap) {
    if (acikIslem) acikIslem.sonuc = hesap;
    d.close();
  }

  return d;
}

function luhn(rakamlar) {
  let toplam = 0;
  for (let i = 0; i < rakamlar.length; i++) {
    let r = Number(rakamlar[rakamlar.length - 1 - i]);
    if (i % 2 === 1) {
      r *= 2;
      if (r > 9) r -= 9;
    }
    toplam += r;
  }
  return toplam % 10 === 0;
}

/**
 * Ödeme diyaloğunu açar.
 * @param {{ hesapId: string, tutar?: number }} secenekler
 * @returns {Promise<object|null>} Ödenmiş hesap ya da vazgeçilirse null
 */
export function odemeDiyaloguAc({ hesapId, tutar } = {}) {
  if (!hesapId) return Promise.resolve(null);
  if (acikIslem) return Promise.resolve(null);
  diyalog ??= diyaloguOlustur();
  diyalog.querySelector('[data-odeme-tutar]').textContent = Number.isFinite(tutar) ? paraFormatla(tutar) : '—';
  return new Promise((coz) => {
    acikIslem = { coz, hesapId, sonuc: null };
    diyalog.showModal();
    diyalog.querySelector('[data-odeme-ad]').focus();
  });
}
