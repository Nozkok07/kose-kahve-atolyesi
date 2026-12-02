import { KATEGORILER, MASA_SAYISI, URUNLER } from '../_lib/menu.js';
import { desteklenmeyenMetot, jsonYanit } from '../_lib/yanit.js';

export function onRequestGet() {
  return jsonYanit(
    { kategoriler: KATEGORILER, urunler: URUNLER, masaSayisi: MASA_SAYISI },
    200,
    { 'Cache-Control': 'public, max-age=60' },
  );
}

export const onRequest = desteklenmeyenMetot('GET');
