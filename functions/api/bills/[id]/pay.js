import { kartiDogrula } from '../../../_lib/dogrulama.js';
import { gunYaz, hesabiGetir } from '../../../_lib/kv.js';
import { desteklenmeyenMetot, HttpHatasi, jsonGovdeOku, jsonYanit } from '../../../_lib/yanit.js';
import { simdiISO } from '../../../_lib/zaman.js';

// Simüle online kart ödemesi. Kart verisi yalnızca doğrulama için bellekte kullanılır:
// KV'ye yazılmaz, loglanmaz, yanıtta geri dönmez. Hesaba yalnızca yöntem ve tarih kaydedilir.
export async function onRequestPost({ request, env, params }) {
  const govde = await jsonGovdeOku(request);
  const { tarih, gun, hesap } = await hesabiGetir(env, params.id);

  if (hesap.durum === 'odendi') throw new HttpHatasi(409, 'Bu hesap zaten ödenmiş.');
  if (hesap.toplam <= 0) throw new HttpHatasi(400, 'Hesapta ödenecek tutar yok.');

  const { reddedildi } = kartiDogrula(govde.kart);
  if (reddedildi) throw new HttpHatasi(402, 'Kart bankanız tarafından reddedildi. Lütfen başka bir kart deneyin.');

  hesap.durum = 'odendi';
  hesap.odeme = { yontem: 'kart-online', tarih: simdiISO() };
  await gunYaz(env, tarih, gun);
  return jsonYanit({ hesap });
}

export const onRequest = desteklenmeyenMetot('POST');
