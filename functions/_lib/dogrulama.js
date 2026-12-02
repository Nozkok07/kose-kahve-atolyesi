import { MASA_SAYISI, urunBul } from './menu.js';
import { HttpHatasi } from './yanit.js';
import { istanbulZamani } from './zaman.js';

export const SIPARIS_TURLERI = ['masa', 'gel-al'];
export const SIPARIS_DURUMLARI = ['alindi', 'hazirlaniyor', 'hazir', 'teslim-edildi', 'iptal'];
export const KASA_ODEME_YONTEMLERI = ['nakit', 'kart-kasada'];

const AZAMI_NOT_UZUNLUGU = 200;
const AZAMI_KALEM_SAYISI = 30;
const AZAMI_ADET = 20;
const AZAMI_AD_UZUNLUGU = 60;

// Demo için her zaman reddedilen test kartı (CLAUDE.md).
const REDDEDILEN_TEST_KARTI = '4000000000000002';

function gecersiz(mesaj) {
  return new HttpHatasi(400, mesaj);
}

// Sayı ya da yalnızca rakamlardan oluşan metin kabul edilir (form alanlarından gelen "5" gibi).
function tamSayiyaCevir(deger) {
  if (typeof deger === 'number') return deger;
  if (typeof deger === 'string' && /^\s*\d+\s*$/.test(deger)) return Number(deger);
  return Number.NaN;
}

function notuDogrula(deger, alanAdi) {
  if (deger === undefined || deger === null) return '';
  if (typeof deger !== 'string') throw gecersiz(`${alanAdi} metin olmalı.`);
  const not = deger.trim();
  if (not.length > AZAMI_NOT_UZUNLUGU) throw gecersiz(`${alanAdi} en fazla ${AZAMI_NOT_UZUNLUGU} karakter olabilir.`);
  return not;
}

function musteriyiDogrula(musteri) {
  if (!musteri || typeof musteri !== 'object') throw gecersiz('Gel-al siparişi için müşteri adı ve telefonu zorunlu.');
  const ad = typeof musteri.ad === 'string' ? musteri.ad.trim() : '';
  const telefon = typeof musteri.telefon === 'string' ? musteri.telefon.trim() : '';
  if (!ad) throw gecersiz('Müşteri adı zorunlu.');
  if (ad.length > AZAMI_AD_UZUNLUGU) throw gecersiz(`Müşteri adı en fazla ${AZAMI_AD_UZUNLUGU} karakter olabilir.`);
  if (!telefon) throw gecersiz('Müşteri telefonu zorunlu.');
  const rakamSayisi = telefon.replace(/\D/g, '').length;
  if (!/^[+\d\s()-]+$/.test(telefon) || telefon.length > 25 || rakamSayisi < 7 || rakamSayisi > 15) {
    throw gecersiz('Geçerli bir telefon numarası girin.');
  }
  return { ad, telefon };
}

function teslimSaatiniDogrula(deger) {
  if (deger === undefined || deger === null || deger === '') return null;
  if (typeof deger !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(deger)) {
    throw gecersiz('Teslim saati SS:DD biçiminde olmalı (ör. 14:30).');
  }
  return deger;
}

// Fiyatlar her zaman menüden alınır; istemcinin gönderdiği fiyat/tutar alanları yok sayılır.
function kalemleriDogrula(kalemler) {
  if (!Array.isArray(kalemler) || kalemler.length === 0) throw gecersiz('Sipariş en az bir ürün içermeli.');
  if (kalemler.length > AZAMI_KALEM_SAYISI) throw gecersiz(`Bir siparişte en fazla ${AZAMI_KALEM_SAYISI} kalem olabilir.`);

  return kalemler.map((kalem, sira) => {
    if (!kalem || typeof kalem !== 'object') throw gecersiz(`${sira + 1}. kalem geçersiz.`);
    const urun = urunBul(kalem.id);
    if (!urun) throw gecersiz(`Menüde bulunmayan ürün: ${String(kalem.id).slice(0, 40)}`);
    if (!urun.stokta) throw gecersiz(`${urun.ad} şu anda stokta yok.`);
    const adet = tamSayiyaCevir(kalem.adet);
    if (!Number.isInteger(adet) || adet < 1 || adet > AZAMI_ADET) {
      throw gecersiz(`${urun.ad} için adet 1 ile ${AZAMI_ADET} arasında bir tamsayı olmalı.`);
    }
    return {
      id: urun.id,
      ad: urun.ad,
      birimFiyat: urun.fiyat,
      adet,
      tutar: urun.fiyat * adet,
      not: notuDogrula(kalem.not, `${urun.ad} notu`),
    };
  });
}

export function siparisGirdisiniDogrula(govde) {
  const { tur } = govde;
  if (!SIPARIS_TURLERI.includes(tur)) throw gecersiz('Sipariş türü "masa" veya "gel-al" olmalı.');

  let masa = null;
  let musteri = null;
  let teslimSaati = null;
  if (tur === 'masa') {
    masa = tamSayiyaCevir(govde.masa);
    if (!Number.isInteger(masa) || masa < 1 || masa > MASA_SAYISI) {
      throw gecersiz(`Masa numarası 1 ile ${MASA_SAYISI} arasında olmalı.`);
    }
  } else {
    musteri = musteriyiDogrula(govde.musteri);
    teslimSaati = teslimSaatiniDogrula(govde.teslimSaati);
  }

  const kalemler = kalemleriDogrula(govde.kalemler);
  const not = notuDogrula(govde.not, 'Sipariş notu');
  const toplam = kalemler.reduce((toplamTutar, kalem) => toplamTutar + kalem.tutar, 0);
  return { tur, masa, musteri, teslimSaati, kalemler, not, toplam };
}

export function luhnGecerliMi(rakamlar) {
  let toplam = 0;
  for (let i = 0; i < rakamlar.length; i++) {
    let rakam = Number(rakamlar[rakamlar.length - 1 - i]);
    if (i % 2 === 1) {
      rakam *= 2;
      if (rakam > 9) rakam -= 9;
    }
    toplam += rakam;
  }
  return toplam % 10 === 0;
}

// Simüle kart doğrulaması. Kart verisi yalnızca bu fonksiyonda bellekte kullanılır;
// hiçbir yere yazılmaz, loglanmaz ve hata mesajlarına bile eklenmez.
// Dönüş: { reddedildi: boolean }
export function kartiDogrula(kart) {
  if (!kart || typeof kart !== 'object') throw gecersiz('Kart bilgileri eksik.');

  const adSoyad = typeof kart.adSoyad === 'string' ? kart.adSoyad.trim() : '';
  if (adSoyad.length < 2 || adSoyad.length > 100) throw gecersiz('Kart üzerindeki ad soyad geçersiz.');

  const numara = typeof kart.numara === 'string' || typeof kart.numara === 'number' ? String(kart.numara).replace(/[\s-]/g, '') : '';
  if (!/^\d{16}$/.test(numara)) throw gecersiz('Kart numarası 16 haneli olmalı.');
  if (!luhnGecerliMi(numara)) throw gecersiz('Kart numarası geçersiz.');

  const skt = typeof kart.skt === 'string' ? /^(\d{2})\s*\/\s*(\d{2})$/.exec(kart.skt.trim()) : null;
  if (!skt) throw gecersiz('Son kullanma tarihi AA/YY biçiminde olmalı.');
  const ay = Number(skt[1]);
  const yil = 2000 + Number(skt[2]);
  if (ay < 1 || ay > 12) throw gecersiz('Son kullanma tarihindeki ay geçersiz.');
  const simdi = istanbulZamani();
  const buYil = simdi.getUTCFullYear();
  const buAy = simdi.getUTCMonth() + 1;
  // Kart, son kullanma ayının sonuna kadar geçerlidir.
  if (yil < buYil || (yil === buYil && ay < buAy)) throw gecersiz('Kartın son kullanma tarihi geçmiş.');

  const cvv = typeof kart.cvv === 'string' || typeof kart.cvv === 'number' ? String(kart.cvv).trim() : '';
  if (!/^\d{3}$/.test(cvv)) throw gecersiz('CVV 3 haneli olmalı.');

  return { reddedildi: numara === REDDEDILEN_TEST_KARTI };
}
