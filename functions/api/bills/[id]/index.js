import { hesabiGetir } from '../../../_lib/kv.js';
import { hesabinSiparisleri, musteriGorunumu } from '../../../_lib/siparis.js';
import { desteklenmeyenMetot, jsonYanit } from '../../../_lib/yanit.js';

export async function onRequestGet({ env, params }) {
  const { gun, hesap } = await hesabiGetir(env, params.id);
  const siparisler = hesabinSiparisleri(gun, hesap).map(musteriGorunumu);
  return jsonYanit({ hesap, siparisler });
}

export const onRequest = desteklenmeyenMetot('GET');
