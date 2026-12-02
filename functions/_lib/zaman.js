import { HttpHatasi } from './yanit.js';

// Türkiye 2016'dan beri yaz saati uygulamadan sabit UTC+3 kullanır.
const ISTANBUL_FARKI_MS = 3 * 60 * 60 * 1000;

// Dönen Date nesnesinin UTC alanları (getUTCFullYear vb.) İstanbul yerel saatini verir.
export function istanbulZamani(zamanMs = Date.now()) {
  return new Date(zamanMs + ISTANBUL_FARKI_MS);
}

// İŞ GÜNÜ: kafe gece 01:00'e kadar açık olduğundan "gün" takvim günü değil, İstanbul saatinden
// 05:00 çıkarılarak bulunan tarihtir (3 Aralık 00:30 → "2026-12-02"). Böylece gece yarısını geçen
// siparişler aynı gün anahtarına/açık masa hesabına düşer. Gün anahtarı, kimlikler ve ?tarih varsayılanı bunu kullanır.
const IS_GUNU_KAYMASI_MS = 5 * 60 * 60 * 1000;

export function bugununTarihi(zamanMs = Date.now()) {
  return istanbulZamani(zamanMs - IS_GUNU_KAYMASI_MS).toISOString().slice(0, 10);
}

export function simdiISO() {
  return new Date().toISOString();
}

export function tarihtenGunKodu(tarih) {
  return tarih.replaceAll('-', '');
}

export function gunKodundanTarih(gunKodu) {
  return `${gunKodu.slice(0, 4)}-${gunKodu.slice(4, 6)}-${gunKodu.slice(6, 8)}`;
}

export function tarihGecerliMi(tarih) {
  if (typeof tarih !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(tarih)) return false;
  const [yil, ay, gun] = tarih.split('-').map(Number);
  const zaman = new Date(Date.UTC(yil, ay - 1, gun));
  return zaman.getUTCFullYear() === yil && zaman.getUTCMonth() === ay - 1 && zaman.getUTCDate() === gun;
}

// ?tarih=YYYY-MM-DD sorgu parametresi; yoksa bugün (İstanbul).
export function sorgudakiTarih(request) {
  const tarih = new URL(request.url).searchParams.get('tarih');
  if (tarih === null || tarih === '') return bugununTarihi();
  if (!tarihGecerliMi(tarih)) throw new HttpHatasi(400, 'tarih parametresi YYYY-MM-DD biçiminde geçerli bir tarih olmalı.');
  return tarih;
}
