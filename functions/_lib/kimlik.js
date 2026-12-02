import { gunKodundanTarih, tarihGecerliMi, tarihtenGunKodu } from './zaman.js';

const KIMLIK_KALIPLARI = {
  S: /^S-(\d{8})-[0-9a-f]{6}$/,
  H: /^H-(\d{8})-[0-9a-f]{16}$/,
};

export function rastgeleHex(baytSayisi) {
  const baytlar = crypto.getRandomValues(new Uint8Array(baytSayisi));
  return Array.from(baytlar, (bayt) => bayt.toString(16).padStart(2, '0')).join('');
}

export function siparisKimligiUret(tarih) {
  return `S-${tarihtenGunKodu(tarih)}-${rastgeleHex(3)}`;
}

// 16 hex = 64 bit rastgelelik: müşteri hesabına yalnızca bu kimlikle erişir, tahmin edilemez olmalı.
export function hesapKimligiUret(tarih) {
  return `H-${tarihtenGunKodu(tarih)}-${rastgeleHex(8)}`;
}

// Kimlikten gün anahtarının tarihini çıkarır; biçim geçersizse null.
export function kimliktenTarih(kimlik, onek) {
  if (typeof kimlik !== 'string') return null;
  const eslesme = KIMLIK_KALIPLARI[onek]?.exec(kimlik);
  if (!eslesme) return null;
  const tarih = gunKodundanTarih(eslesme[1]);
  return tarihGecerliMi(tarih) ? tarih : null;
}
