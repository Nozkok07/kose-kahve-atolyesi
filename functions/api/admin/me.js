import { desteklenmeyenMetot, jsonYanit } from '../../_lib/yanit.js';

// Oturum kontrolü _middleware.js'te yapılır; buraya ulaşıldıysa oturum geçerlidir.
export function onRequestGet() {
  return jsonYanit({ ok: true });
}

export const onRequest = desteklenmeyenMetot('GET');
