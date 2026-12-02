const TEMEL_BASLIKLAR = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

const AZAMI_GOVDE_BOYUTU = 16 * 1024;

// Uç kodundan fırlatılır; functions/api/_middleware.js bunu { hata } yanıtına çevirir.
export class HttpHatasi extends Error {
  constructor(durum, mesaj) {
    super(mesaj);
    this.name = 'HttpHatasi';
    this.durum = durum;
  }
}

export function jsonYanit(veri, durum = 200, ekBasliklar = {}) {
  const basliklar = new Headers(TEMEL_BASLIKLAR);
  for (const [ad, deger] of Object.entries(ekBasliklar)) basliklar.set(ad, deger);
  return new Response(JSON.stringify(veri), { status: durum, headers: basliklar });
}

export function hataYaniti(durum, mesaj, ekBasliklar = {}) {
  return jsonYanit({ hata: mesaj }, durum, ekBasliklar);
}

export async function jsonGovdeOku(request) {
  const metin = await request.text();
  if (metin.length > AZAMI_GOVDE_BOYUTU) throw new HttpHatasi(413, 'İstek gövdesi çok büyük.');
  let veri;
  try {
    veri = JSON.parse(metin);
  } catch {
    throw new HttpHatasi(400, 'Geçersiz JSON gövdesi.');
  }
  if (veri === null || typeof veri !== 'object' || Array.isArray(veri)) {
    throw new HttpHatasi(400, 'İstek gövdesi bir JSON nesnesi olmalı.');
  }
  return veri;
}

// Dosyada tanımlı metoda özel işleyicilerle eşleşmeyen istekler için 405 döndüren yedek işleyici.
export function desteklenmeyenMetot(...izinliMetotlar) {
  return () =>
    hataYaniti(405, 'Bu adres için desteklenmeyen HTTP metodu.', { Allow: izinliMetotlar.join(', ') });
}
