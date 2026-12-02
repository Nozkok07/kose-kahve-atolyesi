import { kimliktenTarih } from './kimlik.js';
import { HttpHatasi } from './yanit.js';

// Ücretsiz plan limitleri nedeniyle KV list kullanılmaz: her gün tek anahtar (gun:YYYY-MM-DD).
//
// EŞZAMANLILIK SINIRLAMASI: KV'de işlem (transaction) veya karşılaştır-yaz yoktur. Her yazma
// "gün dokümanını oku → değiştir → tamamını yaz" biçimindedir; aynı anda gelen iki yazmadan
// sonuncusu öncekini ezebilir (kayıp güncelleme). Ayrıca KV dünya genelinde ~60 sn içinde
// tutarlı hale gelir. Ödev kapsamında kabul edilmiştir (bkz. CLAUDE.md).

function kvDeposu(env) {
  if (!env.KAFE_KV) throw new HttpHatasi(500, 'Sunucu yapılandırma hatası: KAFE_KV bağlaması tanımlı değil.');
  return env.KAFE_KV;
}

function gunAnahtari(tarih) {
  return `gun:${tarih}`;
}

export async function gunOku(env, tarih) {
  const gun = await kvDeposu(env).get(gunAnahtari(tarih), 'json');
  return {
    siparisler: Array.isArray(gun?.siparisler) ? gun.siparisler : [],
    hesaplar: Array.isArray(gun?.hesaplar) ? gun.hesaplar : [],
  };
}

export async function gunYaz(env, tarih, gun) {
  await kvDeposu(env).put(gunAnahtari(tarih), JSON.stringify(gun));
}

export async function siparisiGetir(env, siparisId) {
  const tarih = kimliktenTarih(siparisId, 'S');
  if (!tarih) throw new HttpHatasi(404, 'Sipariş bulunamadı.');
  const gun = await gunOku(env, tarih);
  const siparis = gun.siparisler.find((s) => s.id === siparisId);
  if (!siparis) throw new HttpHatasi(404, 'Sipariş bulunamadı.');
  return { tarih, gun, siparis };
}

export async function hesabiGetir(env, hesapId) {
  const tarih = kimliktenTarih(hesapId, 'H');
  if (!tarih) throw new HttpHatasi(404, 'Hesap bulunamadı.');
  const gun = await gunOku(env, tarih);
  const hesap = gun.hesaplar.find((h) => h.id === hesapId);
  if (!hesap) throw new HttpHatasi(404, 'Hesap bulunamadı.');
  return { tarih, gun, hesap };
}
