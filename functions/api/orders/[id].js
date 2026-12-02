import { siparisiGetir } from '../../_lib/kv.js';
import { musteriGorunumu } from '../../_lib/siparis.js';
import { desteklenmeyenMetot, jsonYanit } from '../../_lib/yanit.js';

// Sipariş kimliğinin rastgele kısmı kısa (6 hex) olduğundan bu uç hesap kimliğini açığa çıkarmaz;
// müşteri hesapId'yi yalnızca POST /api/orders yanıtından alır.
export async function onRequestGet({ env, params }) {
  const { siparis } = await siparisiGetir(env, params.id);
  const { hesapId, ...takipGorunumu } = musteriGorunumu(siparis);
  return jsonYanit({ siparis: takipGorunumu });
}

export const onRequest = desteklenmeyenMetot('GET');
