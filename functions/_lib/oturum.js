// Durumsuz yönetici oturumu: çerez değeri "<bitis>.<HMAC-SHA256(bitis, ADMIN_PASSWORD)>".
// Sunucuda oturum kaydı tutulmaz; şifre değişirse tüm oturumlar geçersiz olur.

export const OTURUM_CEREZI = 'admin_oturum';
const OTURUM_SURESI_SN = 12 * 60 * 60;
const CEREZ_OZELLIKLERI = 'HttpOnly; Secure; SameSite=Strict; Path=/api/admin';

const kodlayici = new TextEncoder();

function hexe(arabellek) {
  return Array.from(new Uint8Array(arabellek), (bayt) => bayt.toString(16).padStart(2, '0')).join('');
}

async function hmacImzasi(mesaj, anahtar) {
  const anahtarNesnesi = await crypto.subtle.importKey(
    'raw',
    kodlayici.encode(anahtar),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hexe(await crypto.subtle.sign('HMAC', anahtarNesnesi, kodlayici.encode(mesaj)));
}

async function sha256(metin) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', kodlayici.encode(metin)));
}

// Sabit zamanlı karşılaştırma: ilk farklı baytta erken çıkılmaz.
export function sabitZamanliEsit(a, b) {
  if (a.length !== b.length) return false;
  let fark = 0;
  for (let i = 0; i < a.length; i++) fark |= a[i] ^ b[i];
  return fark === 0;
}

export function adminSifresi(env) {
  return typeof env.ADMIN_PASSWORD === 'string' && env.ADMIN_PASSWORD.length > 0 ? env.ADMIN_PASSWORD : null;
}

// Şifreler önce SHA-256 ile özetlenir; böylece uzunluk farkı da zamanlamaya yansımaz.
export async function sifreDogruMu(girilen, gercek) {
  return sabitZamanliEsit(await sha256(girilen), await sha256(gercek));
}

export async function oturumCereziOlustur(sifre) {
  const bitis = Math.floor(Date.now() / 1000) + OTURUM_SURESI_SN;
  const deger = `${bitis}.${await hmacImzasi(String(bitis), sifre)}`;
  return `${OTURUM_CEREZI}=${deger}; ${CEREZ_OZELLIKLERI}; Max-Age=${OTURUM_SURESI_SN}`;
}

export function oturumSilmeCerezi() {
  return `${OTURUM_CEREZI}=; ${CEREZ_OZELLIKLERI}; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT`;
}

function cerezDegeri(request, ad) {
  const baslik = request.headers.get('Cookie') ?? '';
  for (const parca of baslik.split(';')) {
    const esittir = parca.indexOf('=');
    if (esittir === -1) continue;
    if (parca.slice(0, esittir).trim() === ad) return parca.slice(esittir + 1).trim();
  }
  return null;
}

export async function oturumGecerliMi(request, env) {
  const sifre = adminSifresi(env);
  if (!sifre) return false;
  const deger = cerezDegeri(request, OTURUM_CEREZI);
  const eslesme = deger ? /^(\d{1,12})\.([0-9a-f]{64})$/.exec(deger) : null;
  if (!eslesme) return false;

  const bitis = Number(eslesme[1]);
  const simdi = Math.floor(Date.now() / 1000);
  if (bitis <= simdi || bitis > simdi + OTURUM_SURESI_SN + 60) return false;

  const beklenen = await hmacImzasi(eslesme[1], sifre);
  return sabitZamanliEsit(kodlayici.encode(eslesme[2]), kodlayici.encode(beklenen));
}
