import { adminSifresi, oturumCereziOlustur, sifreDogruMu } from '../../_lib/oturum.js';
import { desteklenmeyenMetot, HttpHatasi, jsonGovdeOku, jsonYanit } from '../../_lib/yanit.js';

// Yanlış şifrede yanıt geciktirilir: kaba kuvvet denemelerini yavaşlatan, KV yazmayan ucuz önlem.
const HATALI_GIRIS_GECIKMESI_MS = 1000;
const bekle = (ms) => new Promise((coz) => setTimeout(coz, ms));

export async function onRequestPost({ request, env }) {
  const gercekSifre = adminSifresi(env);
  if (!gercekSifre) throw new HttpHatasi(500, 'Sunucu yapılandırma hatası: ADMIN_PASSWORD tanımlı değil.');

  const { sifre } = await jsonGovdeOku(request);
  if (typeof sifre !== 'string' || sifre.length === 0) throw new HttpHatasi(400, 'Şifre gerekli.');
  if (!(await sifreDogruMu(sifre, gercekSifre))) {
    await bekle(HATALI_GIRIS_GECIKMESI_MS);
    throw new HttpHatasi(401, 'Şifre hatalı.');
  }

  return jsonYanit({ ok: true }, 200, { 'Set-Cookie': await oturumCereziOlustur(gercekSifre) });
}

export const onRequest = desteklenmeyenMetot('POST');
