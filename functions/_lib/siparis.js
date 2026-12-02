// Müşteriye açık uçlarda kullanılan görünüm: müşteri telefonu asla dönmez.
export function musteriGorunumu(siparis) {
  return { ...siparis, musteri: siparis.musteri ? { ad: siparis.musteri.ad } : null };
}

export function hesabinSiparisleri(gun, hesap) {
  const siparisHaritasi = new Map(gun.siparisler.map((siparis) => [siparis.id, siparis]));
  return hesap.siparisIdleri.map((id) => siparisHaritasi.get(id)).filter(Boolean);
}

// Hesap toplamı her seferinde iptal edilmemiş siparişlerden yeniden hesaplanır.
export function hesapToplaminiGuncelle(gun, hesap) {
  hesap.toplam = hesabinSiparisleri(gun, hesap)
    .filter((siparis) => siparis.durum !== 'iptal')
    .reduce((toplam, siparis) => toplam + siparis.toplam, 0);
  return hesap;
}

export function enYeniOnce(a, b) {
  return b.olusturma.localeCompare(a.olusturma);
}
