import { hataYaniti } from '../_lib/yanit.js';

// Tanımsız /api/* yolları statik siteye düşmesin, JSON 404 dönsün.
export function onRequest() {
  return hataYaniti(404, 'Böyle bir API ucu yok.');
}
