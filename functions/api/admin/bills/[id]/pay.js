import { KASA_ODEME_YONTEMLERI } from '../../../../_lib/dogrulama.js';
import { gunYaz, hesabiGetir } from '../../../../_lib/kv.js';
import { desteklenmeyenMetot, HttpHatasi, jsonGovdeOku, jsonYanit } from '../../../../_lib/yanit.js';
import { simdiISO } from '../../../../_lib/zaman.js';

// Kasada ödeme alma (nakit veya kasadaki POS). Kart bilgisi alınmaz.
export async function onRequestPost({ request, env, params }) {
  const { yontem } = await jsonGovdeOku(request);
  if (!KASA_ODEME_YONTEMLERI.includes(yontem)) {
    throw new HttpHatasi(400, 'Ödeme yöntemi "nakit" veya "kart-kasada" olmalı.');
  }

  const { tarih, gun, hesap } = await hesabiGetir(env, params.id);
  if (hesap.durum === 'odendi') throw new HttpHatasi(409, 'Bu hesap zaten ödenmiş.');
  if (hesap.toplam <= 0) throw new HttpHatasi(400, 'Hesapta ödenecek tutar yok.');

  hesap.durum = 'odendi';
  hesap.odeme = { yontem, tarih: simdiISO() };
  await gunYaz(env, tarih, gun);
  return jsonYanit({ hesap });
}

export const onRequest = desteklenmeyenMetot('POST');
