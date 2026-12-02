import { siparisGirdisiniDogrula } from '../../_lib/dogrulama.js';
import { hesapKimligiUret, siparisKimligiUret } from '../../_lib/kimlik.js';
import { gunOku, gunYaz } from '../../_lib/kv.js';
import { hesapToplaminiGuncelle, musteriGorunumu } from '../../_lib/siparis.js';
import { desteklenmeyenMetot, jsonGovdeOku, jsonYanit } from '../../_lib/yanit.js';
import { bugununTarihi, simdiISO } from '../../_lib/zaman.js';

function benzersizKimlik(uret, mevcutlar) {
  let kimlik;
  do kimlik = uret();
  while (mevcutlar.some((kayit) => kayit.id === kimlik));
  return kimlik;
}

export async function onRequestPost({ request, env }) {
  const girdi = siparisGirdisiniDogrula(await jsonGovdeOku(request));
  const tarih = bugununTarihi();
  const simdi = simdiISO();

  // Oku → değiştir → yaz (KV eşzamanlılık sınırlaması için bkz. _lib/kv.js).
  const gun = await gunOku(env, tarih);

  // Masa siparişi o masanın bugünkü açık hesabına eklenir; gel-al her zaman yeni hesap açar.
  let hesap =
    girdi.tur === 'masa'
      ? gun.hesaplar.find((h) => h.tur === 'masa' && h.masa === girdi.masa && h.durum === 'acik')
      : undefined;
  if (!hesap) {
    hesap = {
      id: benzersizKimlik(() => hesapKimligiUret(tarih), gun.hesaplar),
      tur: girdi.tur,
      masa: girdi.masa,
      siparisIdleri: [],
      toplam: 0,
      durum: 'acik',
      odeme: null,
      olusturma: simdi,
    };
    gun.hesaplar.push(hesap);
  }

  const siparis = {
    id: benzersizKimlik(() => siparisKimligiUret(tarih), gun.siparisler),
    hesapId: hesap.id,
    tur: girdi.tur,
    masa: girdi.masa,
    musteri: girdi.musteri,
    teslimSaati: girdi.teslimSaati,
    kalemler: girdi.kalemler,
    not: girdi.not,
    toplam: girdi.toplam,
    durum: 'alindi',
    olusturma: simdi,
    guncelleme: simdi,
  };
  gun.siparisler.push(siparis);
  hesap.siparisIdleri.push(siparis.id);
  hesapToplaminiGuncelle(gun, hesap);

  await gunYaz(env, tarih, gun);
  return jsonYanit({ siparis: musteriGorunumu(siparis), hesap }, 201);
}

export const onRequest = desteklenmeyenMetot('POST');
