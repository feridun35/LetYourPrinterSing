/* LetYourPrinterSing — motor: düzenleme, hareketle müzik G-code'u, önizleme sesi. DOM kullanmaz.
 *
 * Yöntem: step motor saniyede f adım atınca f Hz'lik ses çıkarır. Kayış hızı v = f / adım_mm.
 * P1/X1 ailesi CoreXY: A motoru x+y, B motoru x−y yönünde kayışı çeker. Tek bir G1'de iki motorun
 * hızı ayrı ayarlanır: A = melodi, B = bas. Kafa tabla merkezinin en fazla KUTU (100) mm uzağında kalır.
 * ADIM_MM: nota frekansı = motor hızı × ADIM_MM. İlk varsayım 80'di (1/16 mikroadım); o hızlarda
 * (3–7 mm/s) P1S'te ses çok kısıktı. Feridun'un denemesinde 4 kat hızlı (2 oktav tiz) sürüm daha iyi
 * çıktı (2026-11-10, "7b de iyidi"); varsayılan 20. Duyulan gerçek perde ölçülmedi; sitede ölçülen
 * La frekansıyla düzeltilir.
 *
 * Dilimlerde n = { X, Y, Z }: Y = melodi (A motoru), Z = bas (B motoru), X kullanılmaz (her zaman 0).
 */
(function (root) {
'use strict';

const ADIM_MM = 20;
// Motor koordinatlarında (A = x+y, B = x−y) ±KUTU: kafa |x|+|y| ≤ KUTU içinde, yani tabla merkezinin
// (128,128) en fazla 100 mm uzağında, her eksende 28–228 mm arasında kalır (tabla 256 mm).
// 25 mm'ydi; kafa sık sık kenara çarpıp dönüyor, uzun notalar bölünüyordu (2026-11-10).
const KUTU = 100;
// Yazıcının gerçekte duyulan perdesi / yazılan nota: Feridun'un kaydında (2026-11-10, ADIM_MM 20)
// melodi yazılanın tam bir oktav altında, çoğu nota ±10 sent içinde çaldı. Önizleme buna göre çalar.
const DUYULAN = 0.5;
const LA_BEKLENEN = 440 * DUYULAN;   // perde testinin ilk uzun notası (yazılı La4) yazıcıda böyle duyulur: 220 Hz
const HIZ_TAVAN = 60;            // mm/s: müzik hiçbir zaman bundan hızlı çalmaz (yazıcının sınırı 500)
const ORAN_MIN = 0.25, ORAN_MAX = 4;   // perde düzeltmesi: ölçülen La4 110–1760 Hz
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/* Nota aralığı: G2..G6. Altı kesik kesik tıklar, üstü kafayı gereksiz hızlandırır. */
const FAMILIES = { m: { id: 'm', min: 43, max: 91, sweet: [55, 84], motion: true } };
const VOICES = ['Y', 'Z'];

/* Bambu'nun kendi başlangıç kodundaki sıra: tablayı indir, X/Y'yi sıfırla (Bambu Studio
 * profilleri, machine_start_gcode, 2026-11). M290 yalnız P1S ve X1C şablonunda var. */
function onHazirlik(m290) {
  return [
    'G90',
    'M220 S100 ; feedrate 100%: the printer speed mode would change the pitch',
    'M204 S10000',
    // Yazıcı iş başında fanları kendisi açıyor; Bambu'nun bitiş kodundaki gibi kapat (sesi bastırmasın).
    // Kart ve nozül soğutucu fanını yazıcı yönetir, onlara dokunulmaz.
    'M106 S0 ; part cooling fan off', 'M106 P2 S0 ; aux fan off', 'M106 P3 S0 ; chamber fan off',
    ...(m290 ? ['M290 X40 Y40 Z2.6666666 ; as in Bambu\'s start G-code'] : []),
    'G91',
    'M17 Z0.4 ; lower the z-motor current (Bambu start G-code)',
    'G380 S2 Z30 F300 ; lower the bed so the nozzle is clear',
    'G380 S2 Z-25 F300',
    'G1 Z5 F300',
    'G90',
    'M17 X1.2 Y1.2 Z0.75 ; default motor current',
    'G91',
    'G0 Z10 F1200',
    'G90',
    'G28 X ; home X and Y',
  ];
}

/* CoreXY, 256 mm tabla, en fazla 500 mm/s (Bambu profilleri). endCurrent: Bambu'nun bitiş
 * kodunun bıraktığı motor akımı (dördünün de bitiş şablonu "M17 X0.8 Y0.8 Z0.5" ile biter).
 * nozzle: profildeki nozul türü. */
const BITIS_AKIMI = 'M17 X0.8 Y0.8 Z0.5';
const PRINTERS = [
  { id: 'p1s', name: 'P1S', modelId: 'C12', model: 'Bambu Lab P1S', nozzle: 'stainless_steel', motion: { center: [128, 128], vmax: 500, pre: onHazirlik(true), endCurrent: BITIS_AKIMI } },
  { id: 'p1p', name: 'P1P', modelId: 'C11', model: 'Bambu Lab P1P', nozzle: 'stainless_steel', motion: { center: [128, 128], vmax: 500, pre: onHazirlik(false), endCurrent: BITIS_AKIMI } },
  { id: 'x1c', name: 'X1 Carbon', modelId: 'BL-P001', model: 'Bambu Lab X1 Carbon', nozzle: 'hardened_steel', motion: { center: [128, 128], vmax: 500, pre: onHazirlik(true), endCurrent: BITIS_AKIMI } },
  { id: 'x1e', name: 'X1E', modelId: 'C13', model: 'Bambu Lab X1E', nozzle: 'hardened_steel', motion: { center: [128, 128], vmax: 500, pre: onHazirlik(false), endCurrent: BITIS_AKIMI } },
];

const MAX_LINE_CS = 200;   // ardışık aynı dilimler en fazla 2 sn birleşir
const MIN_CS = 3;          // 30 ms'den kısa parça motorda bulanıklaşır
const SNAP_CS = 3;         // birbirine 30 ms'den yakın sınırlar tek sınıra çekilir
const GEC_CS = 6;          // yarıda kalmış bir nota 60 ms'den kısa bir dilimde sonradan başlatılmaz

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const noteName = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

function fold(m, fam) {
  while (m < fam.min) m += 12;
  while (m > fam.max) m -= 12;
  return m;
}

/* Seçili parçaların notaları, hız ve bölüm uygulanmış, saniye cinsinden. */
function collect(song, opt) {
  const out = [];
  const tempo = opt.tempo || 1, st = opt.start || 0, len = opt.length || Infinity;
  song.tracks.forEach((tr, ti) => {
    if (!opt.tracks.has(ti)) return;
    for (const n of tr.notes) {
      let s = n.time / tempo - st, e = (n.time + n.duration) / tempo - st;
      if (e <= 0 || s >= len) continue;
      s = Math.max(0, s); e = Math.min(e, len);
      out.push({ s, e, midi: n.midi + (opt.transpose || 0), orj: n.midi, track: ti });
    }
  });
  return out.sort((a, b) => a.s - b.s || b.midi - a.midi);
}

/* Bir parçayı bütün olarak oktav oktav kaydırır: notalar tek tek katlanınca melodinin şekli bozulur.
 * En çok notayı aralığa sokan kaydırma seçilir; eşitlikte en küçük kaydırma. Kullanıcının ton
 * kaydırmasından ÖNCEKİ notalara bakılır: yoksa oktavlık kaydırma geri alınırdı. */
function parcaOktavi(notes, fam) {
  let best = 0, bestIn = -1;
  for (const k of [0, 12, -12, 24, -24, 36, -36, 48, -48]) {
    const icinde = notes.reduce((c, n) => c + (n.orj + k >= fam.min && n.orj + k <= fam.max ? 1 : 0), 0);
    if (icinde > bestIn) { bestIn = icinde; best = k; }
  }
  return best;
}

/* Fit to printer: bütün şarkıyı oktavla kaydırır. Puan yalnız MELODİ parçasından gelir (seçili
 * parçalardan ortalaması en tiz olan): notalarının tatlı aralıktaki oranı, eksi katlanan nota oranı.
 * Bas, melodi susarken A motorunda çalsa da puana girmez (tek ses modunda basın iki oktav
 * yükselmesini önler). Küçük farkta (0,05) kaydırma yapılmaz. */
function autoTranspose(song, opt, fam) {
  const raw = collect(song, Object.assign({}, opt, { transpose: 0 }));
  if (!raw.length) return 0;
  const parcalar = new Map();
  for (const n of raw) { if (!parcalar.has(n.track)) parcalar.set(n.track, []); parcalar.get(n.track).push(n); }
  let mel = null, ort = -Infinity;
  for (const [ti, list] of parcalar) { const o = list.reduce((x, n) => x + n.orj, 0) / list.length; if (o > ort) { ort = o; mel = ti; } }
  const kaydir = new Map([...parcalar].map(([ti, list]) => [ti, parcaOktavi(list, fam)]));
  const puan = (sh) => {
    let tatli = 0, top = 0, katlanan = 0, melKat = 0;
    for (const n of raw) {
      const p = n.orj + kaydir.get(n.track) + sh;
      const disari = p < fam.min || p > fam.max;
      if (disari) katlanan++;
      if (n.track !== mel) continue;
      if (disari) melKat++;
      const m = fold(p, fam), d = n.e - n.s;
      top += d; if (m >= fam.sweet[0] && m <= fam.sweet[1]) tatli += d;
    }
    return { p: (top ? tatli / top : 0) - 2 * katlanan / raw.length, melKat };
  };
  const sifir = puan(0);
  let best = 0, bestScore = sifir.p;
  for (const k of [1, -1, 2, -2]) {
    const r = puan(k * 12);
    // melodiden sıfırdakinden fazla nota katlatan kaydırma hiç seçilmez: tek parçalı piyano
    // MIDI'lerinde basın tatlı aralığa girmesi uğruna melodinin tepesi katlanmasın
    if (r.melKat > sifir.melKat) continue;
    if (r.p > bestScore + 0.05) { bestScore = r.p; best = k * 12; }
  }
  return best;
}

/* Şarkıyı iki motora dağıtır: her zaman diliminde en tiz nota A'ya (melodi), en pes nota B'ye (bas).
 * Çalan nota kendi motorunda kalır; bir motor susunca öbürüne devredilmez. */
function arrange(song, opt, famId) {
  const fam = FAMILIES[famId] || FAMILIES.m;
  const voices = Math.max(1, Math.min(2, opt.voices || 2));
  const raw = collect(song, opt);

  // parça parça oktav: önce bütün parçayı kaydır, kalan tekil notaları katla
  const kaydir = new Map();
  for (const ti of new Set(raw.map(n => n.track))) kaydir.set(ti, parcaOktavi(raw.filter(n => n.track === ti), fam));
  let folded = 0;
  let notes = raw.map(n => {
    const p = n.midi + kaydir.get(n.track), m = fold(p, fam);   // n.midi = orj + kullanıcı kaydırması
    if (m !== p) folded++;
    return { s: Math.round(n.s * 100), e: Math.round(n.e * 100), midi: m, track: n.track };
  });

  // legato düzeltmesi: aynı parçada yeni nota başlarken önceki nota az sonra bitecekse onu kes
  const byTrack = new Map();
  for (const n of notes) { if (!byTrack.has(n.track)) byTrack.set(n.track, []); byTrack.get(n.track).push(n); }
  for (const list of byTrack.values()) {
    list.sort((a, b) => a.s - b.s);
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      for (let j = i + 1; j < list.length && list[j].s < n.e; j++) {
        if (list[j].s > n.s && n.e - list[j].s <= 15) { n.e = list[j].s; break; }
      }
    }
  }

  // yakın sınırları birleştir, sonra yalnız aynı perde hemen yeniden başlıyorsa nota sonuna küçük
  // boşluk: tekrar tek uzun notaya dönmesin (hızlı tempoda da en az 10 ms). Farklı notalar arası
  // boşluksuz bağlanır; her boşlukta motor durup kalkıyordu (2026-11-10, "notalar parça parça").
  const marks0 = [...new Set(notes.flatMap(n => [n.s, n.e]))].sort((a, b) => a - b);
  const snap = new Map(); let rep = null;
  for (const m of marks0) { if (rep === null || m - rep > SNAP_CS) rep = m; snap.set(m, rep); }
  for (const n of notes) { n.s = snap.get(n.s); n.e = snap.get(n.e); }
  const baslar = new Set(notes.map(n => `${n.midi}@${n.s}`));
  notes = notes.map(n => {
    let e = n.e; const d = e - n.s;
    if (baslar.has(`${n.midi}@${e}`)) { if (d >= 8) e -= 2; else if (d >= 4) e -= 1; }
    return Object.assign(n, { e });
  }).filter(n => n.e - n.s >= MIN_CS);

  const marks = [...new Set(notes.flatMap(n => [n.s, n.e]))].sort((a, b) => a - b);
  const slices = [];
  const allowed = voices === 1 ? ['Y'] : ['Y', 'Z'];
  let crowded = 0, active = [], ni = 0, prev = new Map();   // prev: nota → motor
  const sorted = notes.slice().sort((a, b) => a.s - b.s);
  for (let i = 0; i + 1 < marks.length; i++) {
    const a = marks[i], b = marks[i + 1];
    while (ni < sorted.length && sorted[ni].s <= a) active.push(sorted[ni++]);
    active = active.filter(n => n.e > a);
    const byPitch = new Map();
    for (const n of active) { const o = byPitch.get(n.midi); if (!o || (prev.has(n) && !prev.has(o))) byPitch.set(n.midi, n); }
    // yarıda kalmış bir notayı kısa bir boşlukta sonradan başlatma: 20 ms'lik "cik" sesi yapar
    const cand = [...byPitch.values()].filter(n => prev.has(n) || n.s === a || (n.e - a >= 12 && b - a >= GEC_CS)).sort((x, y) => y.midi - x.midi);
    if (cand.length > voices) crowded++;
    const order = cand.length ? [cand[0], cand[cand.length - 1], ...cand.slice(1, -1)].filter((n, k, arr) => arr.indexOf(n) === k) : [];
    const chosen = order.slice(0, voices);
    const pick = { X: 0, Y: 0, Z: 0 }, next = new Map(), free = new Set(allowed);
    for (const n of chosen) { const v = prev.get(n); if (v && free.has(v)) { pick[v] = n.midi; next.set(n, v); free.delete(v); } }
    const top = chosen.length ? Math.max(...chosen.map(n => n.midi)) : 0;
    for (const n of chosen) {
      if (next.has(n)) continue;
      // tek başına kalan pes nota (melodi susarken bas) B'de kalsın
      const pref = chosen.length === 1 && n.midi < 55 ? ['Z', 'Y'] : n.midi === top ? ['Y', 'Z'] : ['Z', 'Y'];
      const v = pref.find(p => free.has(p));
      if (v) { pick[v] = n.midi; next.set(n, v); free.delete(v); }
    }
    prev = next;
    slices.push({ a, b, n: pick });
  }

  // aynı içerikli ardışık dilimleri birleştir (en fazla 2 sn)
  const merged = [];
  for (const sl of slices) {
    const p = merged[merged.length - 1];
    if (p && p.b === sl.a && p.n.Y === sl.n.Y && p.n.Z === sl.n.Z && sl.b - p.a <= MAX_LINE_CS) p.b = sl.b;
    else merged.push({ a: sl.a, b: sl.b, n: Object.assign({}, sl.n) });
  }
  const sessiz = (s) => !s.n.Y && !s.n.Z;
  while (merged.length && sessiz(merged[0])) merged.shift();
  while (merged.length && sessiz(merged[merged.length - 1])) merged.pop();
  const t0 = merged.length ? merged[0].a : 0;
  merged.forEach(s => { s.a -= t0; s.b -= t0; });

  return {
    fam: fam.id, slices: merged, durCs: merged.length ? merged[merged.length - 1].b : 0, t0,
    source: raw.map(n => ({ s: n.s * 100 - t0, e: n.e * 100 - t0, midi: n.midi, track: n.track })),
    stats: { notes: raw.length, folded, crowded, voices },
  };
}

/* G-code yalnız ASCII taşır: Bambu'nun kendi dosyalarında başka karakter yok. "Şarkı" → "Sarki". */
/* Köşeli ve süslü parantez Bambu Studio'nun profil makrosu sayılır (yorumda bile): ( ) yap. */
function ascii(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[\[{]/g, '(').replace(/[\]}]/g, ')').replace(/[^\x20-\x7e]/g, '?').slice(0, 120); }

/* Dilimleri göreli G1 hareketlerine çevirir. A (melodi) ve B (bas) kayış konumu kutuda tutulur:
 * kenara gelen motor yön değiştirir. ratio: perde düzeltmesi (440 / ölçülen La4). Sessizlik
 * Bambu'nun kullandığı M400 P<ms> beklemesiyle yazılır (stok profillerde G4 hiç yok). */
/* Tabla (Z) sesi denendi ve çıkarıldı (2026-11-10): kayıtta tabla ve bas duyulmadı. */
function motionMoves(arr, mo, ratio) {
  const k = Math.min(ORAN_MAX, Math.max(ORAN_MIN, ratio > 0 ? ratio : 1));
  const lines = [];
  let a = 0, b = 0, sA = 1, sB = 1, sec = 0, capped = 0;
  const f4 = (x) => (Math.abs(x) < 5e-6 ? 0 : x).toFixed(5).replace(/\.?0+$/, '') || '0';
  // her dilimden başlayıp aynı notanın kesintisiz sürdüğü toplam süre (sn): motor yönünü nota
  // başında seçmek için (nota ortasında kenara çarpıp dönmesin)
  const S = arr.slices, kalanY = new Array(S.length).fill(0), kalanZ = new Array(S.length).fill(0);
  for (let i = S.length - 1; i >= 0; i--) {
    const d = (S[i].b - S[i].a) / 100, ard = S[i + 1] && S[i + 1].a === S[i].b;
    kalanY[i] = S[i].n.Y ? d + (ard && S[i + 1].n.Y === S[i].n.Y ? kalanY[i + 1] : 0) : 0;
    kalanZ[i] = S[i].n.Z ? d + (ard && S[i + 1].n.Z === S[i].n.Z ? kalanZ[i + 1] : 0) : 0;
  }
  S.forEach((sl, i) => {
    let t = (sl.b - sl.a) / 100;
    sec += t;
    let va = sl.n.Y ? hz(sl.n.Y) / ADIM_MM * k : 0, vb = sl.n.Z ? hz(sl.n.Z) / ADIM_MM * k : 0;
    if (!va && !vb) { lines.push(`M400 P${Math.round(t * 1000)}`); return; }
    // güvenlik: kafa hızı müzik tavanını (60 mm/s; yazıcının sınırı 500) geçerse o an bir oktav aşağı
    let dus = false;
    while (Math.hypot((va + vb) / 2, (va - vb) / 2) > Math.min(HIZ_TAVAN, mo.vmax * 0.8)) { va /= 2; vb /= 2; dus = true; }
    if (dus) capped++;
    const odaA = (s) => (s > 0 ? KUTU - a : a + KUTU), odaB = (s) => (s > 0 ? KUTU - b : b + KUTU);
    // yeni nota başlıyorsa ve bu yönde yol yetmiyorsa yönü şimdi çevir (dönüş notalar arasına düşer)
    const onceki = S[i - 1], bitisik = onceki && onceki.b === sl.a;
    if (va && !(bitisik && onceki.n.Y === sl.n.Y) && odaA(sA) < va * kalanY[i] && odaA(-sA) > odaA(sA)) sA = -sA;
    if (vb && !(bitisik && onceki.n.Z === sl.n.Z) && odaB(sB) < vb * kalanZ[i] && odaB(-sB) > odaB(sB)) sB = -sB;
    while (t > 1e-4) {
      if (va && odaA(sA) / va < 0.02) sA = -sA;
      if (vb && odaB(sB) / vb < 0.02) sB = -sB;
      let dt = Math.min(t, va ? odaA(sA) / va : Infinity, vb ? odaB(sB) / vb : Infinity);
      // çok kısa bir artık ayrı (bir adımdan bile kısa) harekete düşmesin: kenarı en fazla 0,4 mm
      // aşarak notayı tek parça bitir (sınır süreyle değil mesafeyle)
      if (t > dt && (t - dt) * Math.max(va, vb) <= 0.4 && t - dt < 0.012) dt = t;
      const da = sA * va * dt, db = sB * vb * dt;
      const dx = +f4((da + db) / 2), dy = +f4((da - db) / 2);
      a += dx + dy; b += dx - dy;
      const F = Math.hypot(dx, dy) / dt * 60;
      if (F > 0) lines.push(`G1 X${f4(dx)} Y${f4(dy)} F${F.toFixed(1)}`);
      else lines.push(`M400 P${Math.round(dt * 1000)}`);
      t -= dt;
    }
  });
  return { lines, sec, capped };
}

/* ---------------------------------------------------------------- Gür mod: titreşim + kayma
 * Melodi: kafa X'te nota frekansında gidip gelir (her yarım periyot ayrı G1, durarak başlar ve biter,
 * yol L = a/(16f²), tepe hız a/(8f)). P1S'te kaymadan 16–21 dB gür (2026-11-30, 16 ve 17 kayıtları;
 * fikir: otherpuppy7-beep/Bambu_music, kod alınmadı). Bas: aynı G1'lere Y'de kayma payı eklenir
 * (dy = v·T/2, yol L korunur), perdesi kaymadaki gibi hızdan gelir; bas yoksa melodinin bir oktav
 * pesini kayar, kafa yine yürür (Feridun: "sadece titreşimle çalınca izlemesi keyifli olmuyor").
 * Titreşim 165–311 Hz'de çalar: 350 Hz bir mikroadımın altında kaldı, çalmadı (17 kaydı); 110–156 Hz'de motor
 * cızırdıyor (16–20 kayıtları, 1,4–6 kHz +10–15 dB, ivmeyi düşürmek geçirmedi), o yüzden alt sınır Mi3. */
const TITRESIM_A = 20000;              // mm/s², P1S profilindeki machine_max_acceleration_x
const TITRESIM_ALT = 52, TITRESIM_UST = 63;   // Mi3 165 Hz – Re#4 311 Hz: tam bir oktav, her nota tek yere düşer
const TITRESIM_Y = 40;                 // mm: Y kayması merkezden en fazla bu kadar gider
// yazılan titreşim frekansı → duyulan / yazılan (16 ve 17 kayıtları, telefon)
const TITRESIM_OLCUM = [[55, 0.869], [82, 0.893], [110, 0.905], [165, 0.945], [220, 0.985], [250, 1.0], [280, 1.025], [316, 1.019]];
function titresimOran(f) {
  const T = TITRESIM_OLCUM;
  if (f <= T[0][0]) return T[0][1];
  for (let i = 1; i < T.length; i++) if (f <= T[i][0]) { const [f0, r0] = T[i - 1], [f1, r1] = T[i], u = Math.log(f / f0) / Math.log(f1 / f0); return r0 + (r1 - r0) * u; }
  return T[T.length - 1][1];
}
// Kayma eklenince (18 ve 19 kayıtları) titreşim ortalama +23/+30 sent tiz çıktı: hedef 25 sent pes yazılır.
const TITRESIM_KAYMA_DUZELT = Math.pow(2, -25 / 1200);
function titresimYazilan(h) { const g = h * TITRESIM_KAYMA_DUZELT; let f = g; for (let i = 0; i < 20; i++) f = g / titresimOran(f); return f; }
/* Melodiyi titreşim aralığına yarım seslerle kaydırır: oktav katlamadan aralığa en uzun süre düşen; eşitlikte
 * Mi3'te (165 Hz, hafif cızırtı: +3 dB) az kalan, o da eşitse en pesi (yol uzun, ses gür; 300 Hz üstü kısık). Bas aynı tonda kalır (basTon). */
const basTon = (kay) => ((kay + 5) % 12 + 12) % 12 - 5;   // kaydırmanın oktavsız kısmı: −5..+6
function titresimKaydir(arr) {
  let best = 0, bestPuan = [-1];
  for (let k = -48; k <= 24; k++) {
    let sure = 0, mi3 = 0;
    for (const sl of arr.slices) {
      const p = sl.n.Y && sl.n.Y + k;
      if (p && p >= TITRESIM_ALT && p <= TITRESIM_UST) { sure += sl.b - sl.a; if (p === TITRESIM_ALT) mi3 += sl.b - sl.a; }
    }
    const puan = [sure, -mi3], i = puan.findIndex((v, j) => v !== bestPuan[j]);
    if (i >= 0 && puan[i] > bestPuan[i]) { best = k; bestPuan = puan; }
  }
  return best;
}
function titresimNota(m, kay) {
  let p = m + kay;
  while (p < TITRESIM_ALT) p += 12;
  while (p > TITRESIM_UST) p -= 12;
  return p;
}
function titresimMoves(arr, mo, ratio) {
  const k = Math.min(ORAN_MAX, Math.max(ORAN_MIN, ratio > 0 ? ratio : 1));
  const kay = titresimKaydir(arr), A = TITRESIM_A;
  const lines = [`M204 S${A} ; vibration needs the full acceleration (Bambu P1S profile maximum)`];
  let y = 0, yon = 1, sec = 0, sonra = 0;   // kafa Y'de kenardan kenara yürür, yalnız ±TITRESIM_Y'de döner
  const r4 = (x) => +x.toFixed(4), s4 = (x) => (x === 0 ? '0' : String(x));
  arr.slices.forEach((sl, i) => {
    const t = (sl.b - sl.a) / 100; sec += t;
    const mel = sl.n.Y ? titresimNota(sl.n.Y, kay) : 0, bas = sl.n.Z && sl.n.Z + basTon(kay);
    if (!mel && !bas) { lines.push(`M400 P${Math.round(t * 1000)}`); sonra = 0; return; }
    // kayma hızı: bas notası (kayma yöntemindeki perde) ya da yoksa melodinin bir oktav pesi
    let v = (bas ? hz(bas) : hz(mel)) / ADIM_MM * k;
    if (!mel) {   // yalnız bas: düz kayma, kutuda kalarak
      let kalan = t;
      while (kalan > 1e-4) {
        const oda = TITRESIM_Y - yon * y, dt = Math.min(kalan, Math.max(0.01, oda / v));
        const dy = r4(yon * v * dt); lines.push(`G1 Y${s4(dy)} F${(v * 60).toFixed(1)}`); y += dy; kalan -= dt;
        if (TITRESIM_Y - yon * y < 0.05) yon = -yon;
      }
      return;
    }
    const h = hz(mel), f = titresimYazilan(h), L = A / (16 * f * f), F = ((A / (8 * f)) * 60 * 1.05).toFixed(1), T2 = 1 / (2 * h);
    while (v * T2 > 0.8 * L && v > 0.5) v /= 2;   // kayma payı titreşim yolunu yemesin: bir oktav aşağı
    const n = Math.max(1, Math.round(t * h + sonra)); sonra = t * h + sonra - n;   // periyot artığı sonraki notaya
    for (let c = 0; c < n; c++) {
      if (Math.abs(y) > TITRESIM_Y) yon = y > 0 ? -1 : 1;
      const dy = v * T2 > 0.002 ? r4(yon * v * T2) : 0, dx = r4(Math.sqrt(L * L - dy * dy));
      const yy = dy ? ` Y${s4(dy)}` : '';
      lines.push(`G1 X${s4(dx)}${yy} F${F}`, `G1 X${s4(-dx)}${yy} F${F}`);
      y += 2 * dy;
    }
  });
  lines.push('M204 S10000 ; back to the default acceleration');
  return { lines, sec, capped: 0 };
}

/* ---------------------------------------------------------------- ses kaydında melodi izleme
 * Ses kaydından çıkan notalarda "her an en tiz nota" yoğun karışımda gitar/zil üst seslerini seçiyor
 * (2026-11-30, canlı rock kaydı: melodinin %44'ü <120 ms kırıntı, %27'si >7 yarım ses atlama).
 * Dinamik programlama: 20 ms karelerde her perde için "çalıyor" ve "sustu (son perde buydu)" durumları.
 * Puan = notanın gücü; perde değişimi 1 + 5·|Δ|/12 cezalı; sessizliğe giriş ve çıkış 0,4 cezalı, sessizlik
 * son perdeyi unutturmaz. Aynı perdede yeni nota başlarsa (tekrar) parça bölünür. notalar: {time,
 * duration, midi, velocity}; o: {lo, hi} MIDI aralığı. Dans Et'te kırıntı %44 → %0, atlama %27 → %8. */
function melodiIzle(notalar, o) {
  const KARE = 0.02, SABIT = 1, ATLAMA = 5, GIRIS = 0.4, CIKIS = 0.4, SESSIZ = 0.02, EN_KISA = 0.1;
  const sec = notalar.filter(n => n.midi >= o.lo && n.midi <= o.hi);
  if (!sec.length) return [];
  const lo = o.lo, S = o.hi - o.lo + 1, N = 2 * S;   // 0..S-1 çalıyor, S..N-1 sustu
  const T = Math.ceil(Math.max(...sec.map(n => n.time + n.duration)) / KARE) + 1;
  const guc = new Float32Array(T * S), kim = new Int32Array(T * S).fill(-1);
  sec.forEach((n, ni) => {
    const q = n.midi - lo, v = n.velocity || 0.5;
    for (let k = Math.max(0, Math.floor(n.time / KARE)); k < Math.min(T, Math.ceil((n.time + n.duration) / KARE)); k++) {
      if (v > guc[k * S + q]) { guc[k * S + q] = v; kim[k * S + q] = ni; }
    }
  });
  const atla = (a, b) => (a === b ? 0 : SABIT + ATLAMA * Math.abs(a - b) / 12);
  let p = new Float64Array(N).fill(-1e12); for (let j = S; j < N; j++) p[j] = 0;
  const geri = new Int16Array(T * N);
  for (let k = 0; k < T; k++) {
    const y = new Float64Array(N).fill(-1e12);
    for (let q = 0; q < S; q++) {
      // sustu q: ya zaten susuyordu ya da q'yu çalarken sustu
      const a = p[S + q], b = p[q] - CIKIS;
      y[S + q] = Math.max(a, b) + SESSIZ; geri[k * N + S + q] = a >= b ? S + q : q;
      if (!(guc[k * S + q] > 0)) continue;
      let best = -1e12, bi = 0;
      for (let i = 0; i < N; i++) {
        if (p[i] < -1e11) continue;
        const r = i % S, c = p[i] - (i < S ? atla(r, q) : GIRIS + atla(r, q));
        if (c > best) { best = c; bi = i; }
      }
      y[q] = best + guc[k * S + q]; geri[k * N + q] = bi;
    }
    p = y;
  }
  let j = 0; for (let i = 1; i < N; i++) if (p[i] > p[j]) j = i;
  const yol = new Int16Array(T);
  for (let k = T - 1; k >= 0; k--) { yol[k] = j; j = geri[k * N + j]; }
  const out = [];
  for (let k = 0; k < T;) {
    const q = yol[k], id = q < S ? kim[k * S + q] : -1;
    let e = k + 1, v = q < S ? guc[k * S + q] : 0;
    while (e < T && yol[e] === q && (q >= S || kim[e * S + q] === id)) { if (q < S) v = Math.max(v, guc[e * S + q]); e++; }
    if (q < S && (e - k) * KARE >= EN_KISA) out.push({ time: +(k * KARE).toFixed(3), duration: +((e - k) * KARE).toFixed(3), midi: lo + q, velocity: +v.toFixed(3) });
    k = e;
  }
  return out;
}

/* Filament işareti: Bambu Studio paketi yeniden kurarken slice_info'ya filamenti yalnız G-code
 * ekstrüzyon yapıyorsa yazar. Filamentsiz iş P1S'te sessizce atlanıyordu (2026-11-10: Studio'nun
 * yazıcıya gönderdiği dosyada filament listesi boştu). 2 mikron geri + 2 mikron ileri: net sıfır,
 * soğuk nozülde bile dışarı bir şey çıkmaz. */
function isaret(mo) {
  const [x, y] = mo.center;
  return [
    // Bu biçim P1S'te çaldı (2026-11-10, 5 numaralı dosya). Studio 2.5 ekstrüzyonlu dosyayı açarken
    // ara sıra çöküyor (her biçimde); yeniden açınca açılıyor.
    '; CHANGE_LAYER', '; Z_HEIGHT: 0.2', '; LAYER_HEIGHT: 0.2', '; FEATURE: Outer wall', '; LINE_WIDTH: 0.42',
    'M83 ; relative extrusion',
    'G1 E-0.002 F300 ; filament marker: Bambu Studio lists a filament only if the file extrudes',
    `G1 X${x + 0.05} Y${y} E0.002 F600 ; ...and the printer skips a job without one. Net 0 mm`,
    `G1 X${x} Y${y} F600`,
  ];
}

/* mode: 'concert' (yalnız şarkı çalan dosya) | 'start' | 'end' (profile yapıştırılacak blok)
 * o: { printer, mode, title, url, tune (oran; 1 = düzeltme yok), yontem ('gur': titreşim + kayma,
 *      yoksa kayma) } */
function gcode(arr, o) {
  const pr = o.printer, mo = pr.motion, gur = o.yontem === 'gur';
  const { lines, sec } = (gur ? titresimMoves : motionMoves)(arr, mo, o.tune);
  const title = ascii(o.title), s = sec.toFixed(1);
  const merkez = `G1 X${mo.center[0]} Y${mo.center[1]} F12000 ; bed centre`;
  const calis = ['M400', 'G91 ; relative moves: the song', ...lines, 'G90', 'M400'];
  if (o.mode === 'concert') return [
    `; LetYourPrinterSing: ${title}`,
    `; printer: Bambu Lab ${pr.name} | ${gur ? 'vibration + glide' : 'motion'} music | ${s} s | ${lines.length} moves`,
    `; ${o.url}`,
    `; Plays the song by moving the toolhead over the bed, at most ${KUTU} mm from the centre (X and Y ${128 - KUTU}-${128 + KUTU} mm).`,
    '; No heating. The bed is lowered and X/Y are homed first, the same way Bambu\'s own start G-code does it.',
    '; The only extruder move is 0.002 mm back and 0.002 mm forward, so nothing leaves the nozzle.',
    `M73 P0 R${Math.max(1, Math.ceil(sec / 60))}`,
    ...mo.pre, merkez, ...isaret(mo), ...calis,
    ...(mo.endCurrent ? [mo.endCurrent + ' ; lower motor current, as Bambu does after a print'] : []),
    'M73 P100 R0', '',
  ].join('\n');
  if (o.mode === 'start') return [
    `;===== LetYourPrinterSing start sound: ${title} (${s} s) =====`,
    ...mo.pre, merkez, ...calis,
    ';===== LetYourPrinterSing start sound end =====', '',
  ].join('\n');
  /* Bitiş: Bambu'nun bitiş kodu tablayı baskının ~98 mm altına indirir ama Z248'de durur. Uzun
   * baskılarda kafa parçanın üstünden geçmesin diye blok 200 mm'den uzun baskıda kendini atlar
   * (Bambu Studio profil koşulu). Sonunda kafa, Bambu'nun park yerine (oluk üstü) döner. */
  return [
    `;===== LetYourPrinterSing end sound: ${title} (${s} s) =====`,
    '{if max_layer_z < 200}',
    'M400', 'M17 X1.2 Y1.2 Z0.75 ; default motor current for the song', 'M220 S100', 'G90',
    merkez, ...calis,
    'G1 X65 Y245 F12000 ; back to Bambu\'s park position',
    'G1 Y265 F3000',
    'M400',
    ...(mo.endCurrent ? [mo.endCurrent + ' ; back to Bambu\'s end-of-print motor current'] : []),
    '{endif}',
    ';===== LetYourPrinterSing end sound end =====', '',
  ].join('\n');
}

/* Perde testi: do majör gamı, sonra 2'şer sn La4 (440 Hz) ve La5 (880 Hz). Telefonda bir akort
 * uygulamasıyla dinlenir; ölçülen La4 sitede girilir. */
function tuningArr() {
  const slices = []; let t = 0;
  const sus = (d) => { slices.push({ a: t, b: t + d, n: { X: 0, Y: 0, Z: 0 } }); t += d; };
  for (const m of [60, 62, 64, 65, 67, 69, 71, 72]) { slices.push({ a: t, b: t + 30, n: { X: 0, Y: m, Z: 0 } }); t += 30; sus(5); }
  sus(45);
  for (const m of [69, 81]) { slices.push({ a: t, b: t + 200, n: { X: 0, Y: m, Z: 0 } }); t += 200; sus(50); }
  t -= 50; slices.pop();
  return { fam: 'm', slices, durCs: t };
}
function tuningTest(pr, url, tune, mode) {
  return gcode(tuningArr(), { printer: pr, mode: mode || 'concert', title: 'Pitch test: C major scale, then A4 and A5 (a P1S sounds them at about 220 and 440 Hz)', url, tune });
}
const TUNING_SEC = tuningArr().durCs / 100;

/* ---------------------------------------------------------------- önizleme sesi */
/* Step motor vızıltısı: kare dalga + oktav, yumuşak alçak geçiren, kısa atak. Tını tahmindir;
 * nota ve ritim G-code ile birebir aynıdır (A = melodi, B = bas). */
/* gur: Gür mod. Melodi titreşimin perdesinde (Y'ye +12: aşağıdaki DUYULAN 0,5 yarıya indirir), kayan ses
 * kayıttaki gibi çok daha kısık (16: ~17 dB); bas yoksa melodinin bir oktav pesi kayar. */
function renderPrinter(arr, rate, gur) {
  const n = Math.ceil(arr.durCs / 100 * rate) + Math.round(rate * 0.2);
  const out = new Float32Array(n);
  const ses = { Y: 1, Z: gur ? 0.3 : 1 };
  if (gur) {
    const kay = titresimKaydir(arr);
    arr = Object.assign({}, arr, { slices: arr.slices.map(sl => { const m = sl.n.Y ? titresimNota(sl.n.Y, kay) : 0; return Object.assign({}, sl, { n: { X: 0, Y: m && m + 12, Z: sl.n.Z ? sl.n.Z + basTon(kay) : m } }); }) });
  }
  for (const v of VOICES) {
    let phase = 0, lp = 0, prev = 0, env = 0;
    for (const sl of arr.slices) {
      const i0 = Math.round(sl.a / 100 * rate), i1 = Math.min(n, Math.round(sl.b / 100 * rate));
      const m = sl.n[v];
      if (m !== prev) env = m && prev ? env : 0;
      const f = m ? hz(m) * DUYULAN : 0;      // yazıcıda duyulduğu gibi (bir oktav pes)
      const amp = m ? 0.26 * ses[v] : 0;
      const atk = 1 / (0.004 * rate), rel = 1 / (0.010 * rate);
      const k = Math.min(1, f * 6 / rate);
      for (let i = i0; i < i1; i++) {
        let x = 0;
        if (m) {
          phase += f / rate; if (phase >= 1) phase -= 1;
          const p2 = (phase * 2) % 1;
          x = (phase < 0.5 ? 1 : -1) * 0.75 + (p2 < 0.5 ? 1 : -1) * 0.25;
          env = Math.min(1, env + atk);
          if (i1 - i < 0.01 * rate) env = Math.max(0, env - rel * 1.5);
        } else env = Math.max(0, env - rel);
        lp += (x - lp) * (k || 0.5);
        out[i] += lp * amp * env;
      }
      prev = m;
    }
  }
  normalize(out, 0.8);
  return out;
}

/* Kaynak notalar (katlamasız, akorların tamamı): karşılaştırma için yumuşak üçgen dalga. */
function renderSource(arr, rate) {
  const n = Math.ceil(arr.durCs / 100 * rate) + Math.round(rate * 0.3);
  const out = new Float32Array(n);
  for (const nt of arr.source) {
    if (nt.e <= 0) continue;
    const i0 = Math.max(0, Math.round(nt.s / 100 * rate)), i1 = Math.min(n, Math.round(nt.e / 100 * rate) + Math.round(0.05 * rate));
    const f = hz(nt.midi);
    const end = Math.round(nt.e / 100 * rate);
    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / rate, ph = (f * t) % 1;
      const tri = 4 * Math.abs(ph - 0.5) - 1;
      const env = Math.min(1, t / 0.006) * Math.exp(-1.6 * t) * (i > end ? Math.max(0, 1 - (i - end) / (0.05 * rate)) : 1);
      out[i] += tri * 0.18 * env;
    }
  }
  normalize(out, 0.8);
  return out;
}

function normalize(buf, peak) {
  let mx = 0;
  for (let i = 0; i < buf.length; i++) { const a = Math.abs(buf[i]); if (a > mx) mx = a; }
  if (mx > 0) { const s = peak / mx; for (let i = 0; i < buf.length; i++) buf[i] *= s; }
}

/* ---------------------------------------------------------------- hazır şarkı yazımı */
/* "E5/1 r/.5 C#4/2" → notalar; vuruş = 60/tempo sn. */
function parseVoice(str, spb) {
  const notes = []; let beat = 0;
  for (const tok of str.replace(/\|/g, ' ').split(/\s+/).filter(Boolean)) {
    const [p, b] = tok.includes('/') ? tok.split('/') : [tok, '1'];
    const beats = parseFloat(b);
    if (!/^r$/i.test(p)) {
      const m = /^([A-G])([#b]?)(-?\d)$/.exec(p);
      if (!m) throw new Error('bad pitch ' + tok);
      const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
      notes.push({ midi: semi + (parseInt(m[3], 10) + 1) * 12, time: beat * spb, duration: beats * spb, velocity: 0.8 });
    }
    beat += beats;
  }
  return notes;
}

/* key: arayüzde çevrilecek parça adı (melody / bass). */
function songFromScore(sc) {
  const spb = 60 / sc.tempo;
  const tracks = [];
  for (const [key, name] of [['melody', 'Melody'], ['bass', 'Bass']]) {
    if (sc[key]) tracks.push({ name, key, instrument: '', drum: false, notes: parseVoice(sc[key], spb) });
  }
  const duration = Math.max(...tracks.map(t => t.notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0)));
  return { title: sc.title, tracks, duration };
}

/* Hız tavanını düzenlemenin kendisine uygular: 60 mm/s'yi aşacak dilimde iki ses birlikte bir oktav
 * iner. Önizleme, rulo, özet ve G-code böylece aynı notayı gösterir. Dönen sayı, oktav inen
 * nota sayısıdır (aynı notanın ardışık dilimleri bir kez sayılır). */
function hizTavani(arr, pr, ratio) {
  const k = Math.min(ORAN_MAX, Math.max(ORAN_MIN, ratio > 0 ? ratio : 1));
  const lim = Math.min(HIZ_TAVAN, pr.motion.vmax * 0.8);
  let n = 0, onceki = null;
  for (const sl of arr.slices) {
    let y = sl.n.Y, z = sl.n.Z, dus = false;
    const hiz = () => { const va = y ? hz(y) / ADIM_MM * k : 0, vb = z ? hz(z) / ADIM_MM * k : 0; return Math.hypot((va + vb) / 2, (va - vb) / 2); };
    while ((y || z) && hiz() > lim) { if (y) y -= 12; if (z) z -= 12; dus = true; }
    if (dus) { const anahtar = sl.n.Y + '/' + sl.n.Z; if (anahtar !== onceki) n++; onceki = anahtar; sl.n = { X: 0, Y: y, Z: z }; }
    else onceki = null;
  }
  return n;
}

root.Engine = { melodiIzle, titresimOran, titresimMoves, titresimNota, titresimKaydir, titresimYazilan, TITRESIM_ALT, TITRESIM_UST, TITRESIM_Y, hizTavani, FAMILIES, PRINTERS, VOICES, ADIM_MM, KUTU, DUYULAN, LA_BEKLENEN, HIZ_TAVAN, ORAN_MIN, ORAN_MAX, TUNING_SEC, hz, noteName, autoTranspose, arrange, gcode, motionMoves, tuningTest, renderPrinter, renderSource, songFromScore, parseVoice };
})(typeof window !== 'undefined' ? window : globalThis);
