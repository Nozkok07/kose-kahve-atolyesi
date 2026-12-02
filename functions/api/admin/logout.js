import { oturumSilmeCerezi } from '../../_lib/oturum.js';
import { desteklenmeyenMetot, jsonYanit } from '../../_lib/yanit.js';

export function onRequestPost() {
  return jsonYanit({ ok: true }, 200, { 'Set-Cookie': oturumSilmeCerezi() });
}

export const onRequest = desteklenmeyenMetot('POST');
