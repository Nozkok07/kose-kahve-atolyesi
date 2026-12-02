import { hataYaniti } from '../_lib/yanit.js';

// Tüm /api/* istekleri için ortak hata yakalayıcı: HttpHatasi → { hata } yanıtı.
export async function onRequest(context) {
  try {
    return await context.next();
  } catch (hata) {
    if (hata?.name === 'HttpHatasi' && Number.isInteger(hata.durum)) {
      return hataYaniti(hata.durum, hata.message);
    }
    // İstek gövdesi (ör. kart verisi) burada loglanmaz; yalnızca hatanın kendisi.
    console.error('Beklenmeyen sunucu hatası:', hata?.stack ?? hata);
    return hataYaniti(500, 'Sunucuda beklenmeyen bir hata oluştu.');
  }
}
