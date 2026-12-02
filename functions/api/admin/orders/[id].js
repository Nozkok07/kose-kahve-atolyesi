import { SIPARIS_DURUMLARI } from '../../../_lib/dogrulama.js';
import { gunYaz, siparisiGetir } from '../../../_lib/kv.js';
import { hesapToplaminiGuncelle } from '../../../_lib/siparis.js';
import { desteklenmeyenMetot, HttpHatasi, jsonGovdeOku, jsonYanit } from '../../../_lib/yanit.js';
import { simdiISO } from '../../../_lib/zaman.js';

export async function onRequestPatch({ request, env, params }) {
  const { durum } = await jsonGovdeOku(request);
  if (!SIPARIS_DURUMLARI.includes(durum)) {
    throw new HttpHatasi(400, `Geçersiz durum. Geçerli değerler: ${SIPARIS_DURUMLARI.join(', ')}.`);
  }

  const { tarih, gun, siparis } = await siparisiGetir(env, params.id);
  const hesap = gun.hesaplar.find((h) => h.id === siparis.hesapId);
  if (!hesap) throw new HttpHatasi(500, 'Siparişin bağlı olduğu hesap bulunamadı.');

  if (siparis.durum === durum) return jsonYanit({ siparis, hesap });
  if (siparis.durum === 'iptal') throw new HttpHatasi(409, 'İptal edilmiş sipariş yeniden açılamaz.');
  if (durum === 'iptal' && hesap.durum === 'odendi') {
    throw new HttpHatasi(409, 'Ödenmiş hesaptaki sipariş iptal edilemez.');
  }

  siparis.durum = durum;
  siparis.guncelleme = simdiISO();
  hesapToplaminiGuncelle(gun, hesap);

  await gunYaz(env, tarih, gun);
  return jsonYanit({ siparis, hesap });
}

export const onRequest = desteklenmeyenMetot('PATCH');
