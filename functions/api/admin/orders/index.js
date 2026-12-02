import { gunOku } from '../../../_lib/kv.js';
import { enYeniOnce } from '../../../_lib/siparis.js';
import { desteklenmeyenMetot, jsonYanit } from '../../../_lib/yanit.js';
import { sorgudakiTarih } from '../../../_lib/zaman.js';

export async function onRequestGet({ request, env }) {
  const gun = await gunOku(env, sorgudakiTarih(request));
  return jsonYanit({ siparisler: [...gun.siparisler].sort(enYeniOnce) });
}

export const onRequest = desteklenmeyenMetot('GET');
