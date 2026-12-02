import { oturumGecerliMi } from '../../_lib/oturum.js';
import { hataYaniti } from '../../_lib/yanit.js';

// /api/admin/login dışındaki tüm yönetim uçları geçerli oturum çerezi ister.
export async function onRequest(context) {
  const yol = new URL(context.request.url).pathname.replace(/\/+$/, '');
  if (yol === '/api/admin/login') return context.next();
  if (!(await oturumGecerliMi(context.request, context.env))) {
    return hataYaniti(401, 'Bu işlem için yönetici girişi gerekli.');
  }
  return context.next();
}
