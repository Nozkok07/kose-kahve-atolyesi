import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
// Kullanım: node uret.mjs [kullaniciAdi]   (varsayılan: kosekahveatolyesi)
const KULLANICI_ADI = (process.argv[2] || 'kosekahveatolyesi').replace(/^@/, '');
const kok = path.dirname(fileURLToPath(import.meta.url));
const dir = path.join(kok, 'kaynak') + path.sep;
const mark = `<svg viewBox="0 0 40 40" aria-hidden="true"><rect x="1" y="1" width="38" height="38" rx="11" fill="#2b1d14"/><path d="M8.5 20V12.5a4 4 0 0 1 4-4H20" fill="none" stroke="#e0a477" stroke-width="2.6" stroke-linecap="round"/><g transform="rotate(-32 24 24)"><ellipse cx="24" cy="24" rx="7.6" ry="10.2" fill="#b5652b"/><path d="M24 14.2c-3.2 3.4-3.2 6.4 0 9.8s3.2 6.4 0 9.8" fill="none" stroke="#2b1d14" stroke-width="2.1" stroke-linecap="round"/></g></svg>`;
const markKoyu = mark.replace('rx="11" fill="#2b1d14"/>', 'rx="11" fill="#2b1d14" stroke="#e0a477" stroke-width="1.6"/>');
const { urunBul } = await import(pathToFileURL(path.join(kok, '..', 'functions', '_lib', 'menu.js')).href);
const tl = (id) => { const u = urunBul(id); if (!u) throw new Error(id); return (u.fiyat / 100).toLocaleString('tr-TR') + ' ₺'; };
globalThis.tl = tl;
const img = '../../public/img/';
const alt = (k) => `<div class="alt"><div class="marka">${k ? markKoyu : mark}<span>@${KULLANICI_ADI}</span></div><div class="not">Öğrenci projesi<br>kurgusal kafe</div></div>`;
const ust = (e, n) => `<div class="ust"><span class="eyebrow">${e}</span><span class="no">${n}/9</span></div>`;
const page = (file, title, koyu, extraCss, body) => fs.writeFileSync(dir + file, `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><title>${title}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght,WONK@0,9..144,400..700,0;1,9..144,400..600,0&family=Inter:wght@400..700&display=swap">
<link rel="stylesheet" href="ortak.css"><style>${extraCss}</style></head>
<body><main class="post${koyu ? ' koyu' : ''}">
${body}
${alt(koyu)}
</main></body></html>
`);

// 01
page('01-merhaba.html', 'Merhaba', false, `
.hero{margin:36px auto 0;width:100%;height:560px;border-radius:300px 300px 48px 48px;background:var(--kum);border:4px solid var(--espresso);overflow:hidden;display:flex;align-items:flex-end;justify-content:center;box-shadow:12px 12px 0 var(--bakir)}
.hero img{height:520px}
.lead{margin-top:44px;font-size:34px}`,
`${ust('Atölye açıldı', '1')}
<h1>Merhaba, <em>Köşe Kahve</em> Atölyesi!</h1>
<div class="hero"><img src="${img}hero.svg" alt=""></div>
<p class="lead">Moda'da haftalık kavrulan çekirdekler, el yapımı tatlılar ve sıcak bir köşe.</p>`);

// 02
page('02-kakuleli-bal-latte.html', 'Kakuleli Bal Latte', true, `
.daire{width:540px;height:540px;border-radius:50%;margin:0 auto;background:var(--yuzey);border:4px solid var(--bakir-acik);display:flex;align-items:center;justify-content:center;box-shadow:12px 12px 0 var(--bakir)}
.daire img{width:380px}
h1{font-size:88px;margin-top:48px;text-align:center}
.lead{text-align:center;margin-top:20px;font-size:33px}
.satir{display:flex;justify-content:center;align-items:center;gap:28px;margin-top:30px}
.satir .k{font-size:27px;font-weight:600;color:var(--bakir-acik);line-height:1.3}
.fiyat{font-size:60px}`,
`${ust('İmza lezzet', '2')}
<div class="daire"><img src="${img}kategori/sicak-kahve.svg" alt=""></div>
<h1>Kakuleli <em>Bal</em> Latte</h1>
<p class="lead">Çiçek balı ve taze dövülmüş kakuleyle tatlandırılmış, içinizi ısıtan imza latte.</p>
<div class="satir"><span class="fiyat">${tl('kakuleli-bal-latte')}</span><span class="k">Erdem'in fikri,<br>atölyenin favorisi</span></div>`);

// 03
const yeni = [['soguk-kahve', 'Nitro Cold Brew', 'Azotla kremamsı köpüğe kavuşan soğuk demleme', tl('nitro-cold-brew')], ['demleme', 'Sifon Kahve', 'Buhar basıncıyla süzülen, ipeksi gövdeli', tl('sifon-kahve')], ['sicak-kahve', 'Ristretto', 'Kısa, yoğun, şekerimsi bir shot', tl('ristretto')]];
page('03-yeni-gelenler.html', 'Menüye yeni gelenler', false, `
h1{font-size:88px}
.liste{margin-top:56px;display:flex;flex-direction:column;gap:44px}
.kart{display:flex;align-items:center;gap:28px;background:var(--yuzey);border:4px solid var(--espresso);border-radius:36px;padding:32px 34px 32px 32px;box-shadow:8px 8px 0 var(--bakir)}
.kart .ik{flex:none;width:150px;height:150px;border-radius:28px;background:var(--kum);display:flex;align-items:center;justify-content:center}
.kart .ik img{width:116px}
.kart .m{flex:1}
.kart h3{font-size:42px;line-height:1.1}
.kart p{font-size:26px;line-height:1.3;color:var(--ikincil);margin-top:8px}
.kart .f{font-family:'Fraunces',serif;font-size:48px;font-weight:600;color:var(--bakir);white-space:nowrap}`,
`${ust('Yeni', '3')}
<h1>Menüye <em>yeni</em> gelenler</h1>
<div class="liste">${yeni.map(y => `<div class="kart"><div class="ik"><img src="${img}kategori/${y[0]}.svg" alt=""></div><div class="m"><h3>${y[1]}</h3><p>${y[2]}</p></div><div class="f">${y[3]}</div></div>`).join('')}</div>`);

// 04
const adim = [["Masa numaranı seç", "Sitemizde “Masadan Sipariş”e gir ve masa numaranı seç."], ["Sipariş ver", "Menüden seç; istediğin kadar sipariş aynı hesaba eklenir."], ["Telefondan öde", "Kalkarken hesabı telefonundan öde."]];
page('04-masadan-siparis.html', 'Masadan sipariş', true, `
h1{font-size:84px}
.adimlar{margin-top:52px;display:flex;flex-direction:column;gap:34px}
.adim{display:flex;gap:34px;align-items:center;background:rgba(255,250,242,.07);border:3px solid rgba(224,164,119,.55);border-radius:36px;padding:34px 36px}
.adim .n{flex:none;width:100px;height:100px;border-radius:50%;background:var(--bakir);color:#fffaf2;font-family:'Fraunces',serif;font-weight:600;font-size:56px;display:flex;align-items:center;justify-content:center}
.adim h3{font-size:46px}
.adim p{font-size:29px;line-height:1.35;color:#e6d5bb;margin-top:8px}
.dip{margin-top:34px;font-size:26px;color:#d9c3a5}`,
`${ust('Masadan sipariş', '4')}
<h1>Masadan sipariş <em>nasıl</em> çalışır?</h1>
<div class="adimlar">${adim.map((a, i) => `<div class="adim"><div class="n">${i + 1}</div><div><h3>${a[0]}</h3><p>${a[1]}</p></div></div>`).join('')}</div>
<p class="dip">Sitedeki ödeme bir simülasyondur; gerçek para çekilmez.</p>`);

// 05
page('05-kavurma-atolyesi.html', 'Kavurma atölyesi', false, `
.panel{height:560px;margin-top:6px}
.panel img{height:460px}
h1{font-size:80px;margin-top:64px}
blockquote{margin-top:44px;font-family:'Fraunces',serif;font-style:normal;font-weight:500;font-size:42px;line-height:1.3;color:var(--espresso);border-left:8px solid var(--bakir);padding-left:34px}
.kim{margin-top:22px;font-size:27px;font-weight:600;color:var(--ikincil);padding-left:42px}`,
`${ust('Kavurma atölyesi', '5')}
<div class="panel"><img src="${img}kavurucu.svg" alt=""></div>
<h1>Her parti, <em>elle</em> yazılır</h1>
<blockquote>“İyi kahve için büyük makinelere değil, dikkatli ellere ve biraz sabra ihtiyaç var.”</blockquote>
<p class="kim">Nebi Özkök, kurucu ortak ve kavurmacı</p>`);

// 06
const ekip = [['NÖ', 'Nebi Özkök', 'Kurucu · Kavurmacı', '#b5652b', '#fffaf2'], ['EK', 'Erdem Köse', 'Kurucu · Baş barista', '#6b5444', '#fffaf2'], ['AT', 'Arif Turkut', 'Baş paspasçı', '#e6d5bb', '#2b1d14'], ['OA', 'Onur Akkoç', 'Falcı', '#4f6b4a', '#fffaf2'], ['SA', 'Server Alp', 'Paspasçı', '#e0a477', '#2b1d14']];
page('06-ekip.html', 'Ekiple tanışın', true, `
h1{font-size:88px}
.liste{margin-top:40px;display:flex;flex-direction:column;gap:20px}
.k{display:flex;align-items:center;gap:30px;background:var(--yuzey);color:var(--espresso);border-radius:32px;padding:16px 34px 16px 16px}
.av{flex:none;width:110px;height:110px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:'Fraunces',serif;font-weight:600;font-size:46px;border:3px solid var(--espresso)}
.k h3{font-size:44px;line-height:1.1}
.k p{font-size:29px;font-weight:600;color:var(--bakir);margin-top:4px}`,
`${ust('Ekip', '6')}
<h1>Ekiple <em>tanışın</em></h1>
<div class="liste">${ekip.map(e => `<div class="k"><div class="av" style="background:${e[3]};color:${e[4]}">${e[0]}</div><div><h3>${e[1]}</h3><p>${e[2]}</p></div></div>`).join('')}</div>`);

// 07
page('07-san-sebastian.html', 'San Sebastian', false, `
.panel{height:560px;margin-top:6px}
.panel img{height:420px}
h1{font-size:84px;margin-top:56px}
.lead{margin-top:24px}
.satir{margin-top:34px;display:flex;align-items:center;gap:28px}
.satir .k{font-size:27px;font-weight:600;color:var(--ikincil)}`,
`${ust('İmza tatlı', '7')}
<div class="panel"><img src="${img}kategori/tatli.svg" alt=""></div>
<h1>San Sebastian <em>Cheesecake</em></h1>
<p class="lead">Üstü karamelize, içi akışkan; günlük pişen imza cheesecake'imiz.</p>
<div class="satir"><span class="fiyat">${tl('san-sebastian')}</span><span class="k">Her gün taze pişer</span></div>`);

// 08
const dem = [['V60', 'Elle demlenen, berrak ve çiçeksi bir fincan.', tl('v60-etiyopya')], ['Chemex', 'Paylaşmalık; temiz gövdeli, aromatik. <span style="white-space:nowrap">(2 kişilik)</span>', tl('chemex-iki-kisilik')], ['French Press', 'Yağlı ve zengin gövdeli; yavaş demlenir.', tl('french-press')], ['Sifon', 'Buhar basıncıyla süzülen; ipeksi, parlak aromalı.', tl('sifon-kahve')]];
page('08-demleme-rehberi.html', 'Demleme rehberi', true, `
h1{font-size:88px}
.izgara{margin-top:44px;display:grid;grid-template-columns:1fr 1fr;gap:30px}
.d{background:var(--yuzey);color:var(--espresso);border-radius:40px;padding:36px 34px 34px;min-height:370px;display:flex;flex-direction:column;border:4px solid var(--bakir-acik);box-shadow:8px 8px 0 var(--bakir)}
.d h3{font-size:56px}
.d p{font-size:29px;line-height:1.35;color:var(--ikincil);margin-top:14px}
.d .f{margin-top:auto;font-family:'Fraunces',serif;font-size:50px;font-weight:600;color:var(--bakir)}`,
`${ust('Demleme rehberi', '8')}
<h1>Hangi <em>demleme</em> sana göre?</h1>
<div class="izgara">${dem.map(d => `<div class="d"><h3>${d[0]}</h3><p>${d[1]}</p><div class="f">${d[2]}</div></div>`).join('')}</div>`);

// 09
page('09-bizi-ziyaret-edin.html', 'Bizi ziyaret edin', false, `
h1{font-size:96px}
.blok{margin-top:60px;display:flex;flex-direction:column;gap:44px}
.b{background:var(--yuzey);border:4px solid var(--espresso);border-radius:36px;padding:42px 44px;box-shadow:8px 8px 0 var(--bakir)}
.b small{display:block;font-size:24px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:var(--bakir);margin-bottom:12px}
.b p{font-size:42px;line-height:1.3;font-weight:500}
.b .s{display:flex;justify-content:space-between;font-size:40px}
.b .s+.s{margin-top:8px}
.b .nt{margin-top:14px;font-size:25px;color:var(--ikincil)}
.cta{background:var(--espresso);color:var(--yuzey);border-radius:999px;text-align:center;font-size:42px;font-weight:700;padding:38px 20px}
.cta span{color:var(--bakir-acik)}
.uyari{margin-top:44px;font-size:26px;line-height:1.4;color:var(--ikincil)}`,
`${ust('Ziyaret', '9')}
<h1>Bizi <em>ziyaret</em> edin</h1>
<div class="blok">
<div class="b"><small>Adres</small><p>Caferağa Mah. Köşe Sokak No: 7<br>Moda, Kadıköy / İstanbul</p></div>
<div class="b"><small>Çalışma saatleri</small><div class="s"><span>Hafta içi</span><b>08:00 – 01:00</b></div><div class="s"><span>Hafta sonu</span><b>09:00 – 01:00</b></div><div class="nt">Kapanış ertesi gün saat 01:00</div></div>
<div class="cta">Online sipariş: <span>sitemizden</span></div>
</div>
<p class="uyari">Bu bir ödev projesidir; Köşe Kahve Atölyesi kurgusal bir işletmedir.</p>`);

// profil
fs.writeFileSync(dir + 'profil.html', `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Profil</title><style>html,body{margin:0;width:1080px;height:1080px;background:#f6f0e6;overflow:hidden}svg{position:absolute;left:260px;top:260px;width:560px;height:560px}</style></head><body>${mark}</body></html>`);
