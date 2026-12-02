import { gunOku } from '../../_lib/kv.js';
import { desteklenmeyenMetot, jsonYanit } from '../../_lib/yanit.js';
import { sorgudakiTarih } from '../../_lib/zaman.js';

const EN_COK_SATAN_SAYISI = 5;

export async function onRequestGet({ request, env }) {
  const { siparisler, hesaplar } = await gunOku(env, sorgudakiTarih(request));

  const gecerliSiparisler = siparisler.filter((siparis) => siparis.durum !== 'iptal');
  const odenmisHesaplar = hesaplar.filter((hesap) => hesap.durum === 'odendi');
  const acikHesaplar = hesaplar.filter((hesap) => hesap.durum === 'acik' && hesap.toplam > 0);

  const satislar = new Map();
  for (const siparis of gecerliSiparisler) {
    for (const kalem of siparis.kalemler) {
      const kayit = satislar.get(kalem.id) ?? { id: kalem.id, ad: kalem.ad, adet: 0 };
      kayit.adet += kalem.adet;
      satislar.set(kalem.id, kayit);
    }
  }
  const enCokSatanlar = [...satislar.values()]
    .sort((a, b) => b.adet - a.adet || a.ad.localeCompare(b.ad, 'tr'))
    .slice(0, EN_COK_SATAN_SAYISI);

  return jsonYanit({
    siparisSayisi: gecerliSiparisler.length,
    ciro: odenmisHesaplar.reduce((toplam, hesap) => toplam + hesap.toplam, 0),
    acikHesapSayisi: acikHesaplar.length,
    acikHesapToplami: acikHesaplar.reduce((toplam, hesap) => toplam + hesap.toplam, 0),
    enCokSatanlar,
  });
}

export const onRequest = desteklenmeyenMetot('GET');
