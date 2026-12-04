/* LetYourPrinterSing — arayüz. Her şey tarayıcıda çalışır; dosyalar hiçbir yere yüklenmez. */
(() => {
'use strict';

const E = window.Engine;
const $ = (id) => document.getElementById(id);
const SITE = 'https://feridun35.github.io/LetYourPrinterSing/';
const MAX_AUDIO_SEC = 120;
const RATE = 44100;
const ARAMA_SURE = 10000;     // BitMidi bu kadar ms içinde cevap vermezse vazgeç
const darEkran = () => window.matchMedia('(max-width: 820px)').matches;

/* ------------------------------------------------------------------ dil */
let dil = localStorage.getItem('dil') || ((navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en');
const t = (k, ...a) => { const v = (METIN[dil] && METIN[dil][k]) ?? METIN.en[k] ?? k; return typeof v === 'function' ? v(...a) : v; };
const sayi = (x, ondalik) => Number(x).toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US', { minimumFractionDigits: ondalik || 0, maximumFractionDigits: ondalik || 0 });
function diliUygula() {
  document.documentElement.lang = dil;
  document.querySelectorAll('[data-i18n]').forEach(e => { e.textContent = t(e.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(e => { e.innerHTML = t(e.dataset.i18nHtml); });
  document.querySelectorAll('[data-i18n-title]').forEach(e => { e.title = t(e.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-ph]').forEach(e => { e.placeholder = t(e.dataset.i18nPh); });
  document.querySelectorAll('[data-i18n-aria]').forEach(e => { e.setAttribute('aria-label', t(e.dataset.i18nAria)); });
  document.querySelectorAll('.dil-btn').forEach(b => { const a = b.dataset.dil === dil; b.classList.toggle('aktif', a); b.setAttribute('aria-pressed', a); });
  if (durum.mp3 && durum.song) { durum.song.tracks[0].name = t('melody'); durum.song.tracks[1].name = t('bass'); }
  hazirListeCiz(); aileNotu(); modNotu(); parcalariCiz(); yenile();
}
document.querySelectorAll('.dil-btn').forEach(b => b.onclick = () => { dil = b.dataset.dil; localStorage.setItem('dil', dil); diliUygula(); });

/* ------------------------------------------------------------------ tema / panel */
function temaUygula(tm) {
  document.documentElement.dataset.theme = tm;
  $('tema').setAttribute('aria-pressed', tm === 'dark');
  ruloHazirla(); ruloCiz();          // rulo, tema renkleriyle önceden çizilir: yeniden çiz
}
$('tema').onclick = () => { const tm = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'; localStorage.setItem('tema', tm); temaUygula(tm); };
$('panel-ac').onclick = () => {
  const kapali = document.body.classList.toggle('panel-kapali');
  $('panel-ac').setAttribute('aria-expanded', !kapali);
  setTimeout(() => { ruloHazirla(); ruloCiz(); }, 330);
};

/* ------------------------------------------------------------------ pencereler (diyalog) */
let acan = null;
const odaklanabilir = (kap) => [...kap.querySelectorAll('button, a[href], input, select, [tabindex]:not([tabindex="-1"])')].filter(e => !e.disabled && e.offsetParent !== null);
function pencereAc(id) {
  acan = document.activeElement;
  $(id).hidden = false;
  const kart = $(id).querySelector('.modal-kart'); if (kart) kart.scrollTop = 0;
  const ilk = darEkran() ? $(id).querySelector('.modal-x') : ($(id).querySelector('.mavi-btn') || odaklanabilir($(id))[0]);
  if (ilk) ilk.focus({ preventScroll: true });
}
function pencereKapat(id) {
  if ($(id).hidden) return;
  $(id).hidden = true;
  if (id === 'rehber') localStorage.setItem('rehber-goruldu', '1');
  const hedef = acan && document.contains(acan) && acan !== document.body ? acan : document.querySelector('#kaynak-sekme button[tabindex="0"]');
  if (hedef) hedef.focus();
  acan = null;
}
document.querySelectorAll('[data-kapat]').forEach(b => b.addEventListener('click', () => pencereKapat(b.dataset.kapat)));
['rehber', 'gonder'].forEach(id => $(id).addEventListener('click', e => { if (e.target.id === id) pencereKapat(id); }));
$('yardim-ac').onclick = () => pencereAc('rehber');
document.addEventListener('keydown', e => {
  const acik = ['rehber', 'gonder'].find(id => !$(id).hidden);
  if (acik) {
    if (e.key === 'Escape') { e.preventDefault(); pencereKapat(acik); return; }
    if (e.key === 'Tab') {    // odak pencerenin içinde kalsın
      const el = odaklanabilir($(acik)); if (!el.length) return;
      const ilk = el[0], son = el[el.length - 1];
      if (e.shiftKey && document.activeElement === ilk) { e.preventDefault(); son.focus(); }
      else if (!e.shiftKey && document.activeElement === son) { e.preventDefault(); ilk.focus(); }
      else if (!$(acik).contains(document.activeElement)) { e.preventDefault(); ilk.focus(); }
    }
    return;
  }
  if (e.defaultPrevented) return;
  if (e.key === ' ' && durum.arr && !/^(INPUT|SELECT|TEXTAREA|BUTTON|A|SUMMARY|LI)$/.test(document.activeElement.tagName)) { e.preventDefault(); calDurdur(); }
});

let toastZ;
function bildir(m, bilgi) { const e = $('toast'); e.textContent = m; e.className = 'toast' + (bilgi ? ' bilgi' : ''); e.hidden = false; clearTimeout(toastZ); toastZ = setTimeout(() => e.hidden = true, 4800); }
function sahneDurum(yazi) { $('sahne-durum').hidden = !yazi; $('sahne-durum-yazi').textContent = yazi || ''; $('karsilama').hidden = !!yazi || !!durum.song; }

/* ------------------------------------------------------------------ durum */
const durum = {
  song: null, kaynak: null,          // kaynak: 'midi' | 'mp3' | 'search' | 'library'
  mp3: null,                         // { frames, onsets, audio, trimmed }
  secili: new Set(),
  arr: null, gcode: '', hareket: 0,
  mod: localStorage.getItem('lyps-mod') || 'concert',
  yazici: localStorage.getItem('lyps-yazici') || 'p1s',
  la: +(localStorage.getItem('lyps-la2') || E.LA_BEKLENEN),   // perde testinin ilk uzun notasında ölçülen (Hz); yazıcıda 220 beklenir
  sesSayisi: Math.min(2, Math.max(1, +(localStorage.getItem('lyps-ses-sayisi') || 2))),
  yontem: localStorage.getItem('lyps-yontem') === 'kayma' ? 'kayma' : 'gur',   // gur: titreşim + kayma (varsayılan)
  dinle: 'printer',
  otoTon: 0,                         // son otomatik ton kaydırması (uyarıda gösterilir)
};
const LA_MIN = E.LA_BEKLENEN / 4, LA_MAX = E.LA_BEKLENEN * 4;   // 55–880 Hz: oran 0,25–4
if (!(durum.la >= LA_MIN && durum.la <= LA_MAX)) durum.la = E.LA_BEKLENEN;
let yukNo = 0, mesgul = false;       // yükleme sırası: geç biten eski iş yeni şarkıyı ezmesin
/* Yeni bir şarkı seçilince süren ses çevirisi bırakılır: sonucu atılır, arayüz hemen serbest kalır. */
function yeniYukleme() { const no = ++yukNo; if (mesgul) { mesgul = false; ilerlemeYaz(null); $('dosya-yukle').disabled = false; } return no; }

const YAZICILAR = E.PRINTERS;
const yazici = () => YAZICILAR.find(p => p.id === durum.yazici) || YAZICILAR[0];
const aile = () => 'm';
const oran = () => E.LA_BEKLENEN / durum.la;
const hzYaz = (v) => Number(v).toLocaleString(dil === 'tr' ? 'tr-TR' : 'en-US', { maximumFractionDigits: 1 });
const fmt = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };
const slug = (s) => (s || 'song').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/\.(mid|midi|mp3|wav|ogg|m4a|flac)$/i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').slice(0, 48) || 'song';
const parcaAdi = (tr, i) => tr.key ? t(tr.key) : (tr.name || t('trackN', i + 1));

/* ------------------------------------------------------------------ sekmeler ve seçiciler */
/* Ok tuşlarıyla gezinme (WAI-ARIA tab / radio deseni): seçili düğme sekme sırasında, ötekiler değil. */
function okTuslari(kap, sec) {
  kap.addEventListener('keydown', e => {
    const btns = [...kap.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement); if (i < 0) return;
    let j = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % btns.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') j = (i - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') j = 0; else if (e.key === 'End') j = btns.length - 1;
    if (j === null) return;
    e.preventDefault(); btns[j].focus(); sec(btns[j]);
  });
}
function sekme(kap, k) {
  const btns = [...kap.querySelectorAll('button')];
  const i = Math.max(0, btns.findIndex(b => b.dataset.k === k));
  kap.style.setProperty('--i', i);
  const radyo = kap.getAttribute('role') === 'radiogroup';
  btns.forEach((b, j) => { b.classList.toggle('aktif', j === i); b.setAttribute(radyo ? 'aria-checked' : 'aria-selected', j === i); b.tabIndex = j === i ? 0 : -1; });
}
function kaynakSec(k) {
  sekme($('kaynak-sekme'), k);
  document.querySelectorAll('.kaynak').forEach(d => { d.hidden = d.dataset.k !== k; });
}
$('kaynak-sekme').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  kaynakSec(b.dataset.k);
  if (b.dataset.k === 'ara') setTimeout(() => $('ara-girdi').focus(), 50);
});
okTuslari($('kaynak-sekme'), b => kaynakSec(b.dataset.k));
$('mod-sekme').addEventListener('click', e => { const b = e.target.closest('button'); if (b) modSec(b.dataset.k, true); });
okTuslari($('mod-sekme'), b => modSec(b.dataset.k, true));
function modSec(m, kullanici) {
  durum.mod = m; localStorage.setItem('lyps-mod', m);
  sekme($('mod-sekme'), m); modNotu();
  if (kullanici && durum.song) {
    const hedef = m === 'start' ? 10 : m === 'end' ? 15 : 300;
    $('uzun').value = Math.min(hedef, +$('uzun').max);
    ciktiYaz();
  }
  yenile();
}
/* Şarkı dosyasında ana düğme İndir; profil bloklarında Kopyala (talimat da "Kopyala'ya bas" der). */
function modNotu() {
  const konser = durum.mod === 'concert';
  $('mod-not').textContent = t({ concert: 'modeNoteConcert', start: 'modeNoteStart', end: 'modeNoteEnd' }[durum.mod]);
  $('indir').textContent = t(konser ? 'btnDownloadPrint' : 'btnDownload');
  $('indir').className = (konser ? 'mavi-btn' : 'hap-btn') + ' tam';
  $('kopyala').className = (konser ? 'hap-btn' : 'mavi-btn') + ' tam';
  const kap = $('cikti-dugmeler');
  if (konser) kap.prepend($('indir')); else kap.prepend($('kopyala'));
  $('nasil').textContent = t(konser ? 'btnHow' : 'btnHowProfile');
}

function segSec(kap, v) {
  kap.querySelectorAll('button').forEach(b => { const a = b.dataset.v == v; b.classList.toggle('aktif', a); b.setAttribute('aria-checked', a); b.tabIndex = a ? 0 : -1; });
}
function sesSayisiSec(v) { durum.sesSayisi = +v; localStorage.setItem('lyps-ses-sayisi', durum.sesSayisi); segSec($('ses-sayisi'), durum.sesSayisi); yenileBuzlu(); }
$('ses-sayisi').addEventListener('click', e => { const b = e.target.closest('button'); if (b) sesSayisiSec(b.dataset.v); });
okTuslari($('ses-sayisi'), b => sesSayisiSec(b.dataset.v));
function yontemSec(v) { durum.yontem = v === 'kayma' ? 'kayma' : 'gur'; localStorage.setItem('lyps-yontem', durum.yontem); segSec($('yontem'), durum.yontem); yenileBuzlu(); }
$('yontem').addEventListener('click', e => { const b = e.target.closest('button'); if (b) yontemSec(b.dataset.v); });
okTuslari($('yontem'), b => yontemSec(b.dataset.v));
function dinleSec(v) {
  const caliyor = !!oynat.kaynak, pos = konum();
  durum.dinle = v; segSec($('dinle-mod'), durum.dinle);
  if (caliyor) { durdur(); baslat(pos); }
}
$('dinle-mod').addEventListener('click', e => { const b = e.target.closest('button'); if (b) dinleSec(b.dataset.v); });
okTuslari($('dinle-mod'), b => dinleSec(b.dataset.v));

/* ------------------------------------------------------------------ yazıcı ve perde */
(() => {
  const s = $('yazici');
  YAZICILAR.forEach(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = 'Bambu Lab ' + p.name; s.appendChild(o); });
  s.value = yazici().id; $('aile').value = String(durum.la);
})();
$('yazici').addEventListener('change', e => { durum.yazici = e.target.value; localStorage.setItem('lyps-yazici', durum.yazici); yenileBuzlu(); });
$('aile').addEventListener('change', e => {
  const v = parseFloat(String(e.target.value).replace(',', '.'));
  if (!(v >= LA_MIN && v <= LA_MAX)) {
    e.target.setAttribute('aria-invalid', 'true');
    $('perde-durum').hidden = false; $('perde-durum').textContent = t('pitchKept', hzYaz(durum.la));
    return;                        // yalnız alanın altındaki not: aynı hata iki kez okunmasın
  }
  e.target.removeAttribute('aria-invalid'); $('toast').hidden = true;
  durum.la = Math.round(v * 10) / 10; e.target.value = String(durum.la);
  localStorage.setItem('lyps-la2', durum.la); aileNotu(); yenile();
});
function aileNotu() {
  $('aile-not').textContent = t('pitchNote', E.ADIM_MM);
  const d = durum.la !== E.LA_BEKLENEN;
  $('perde-durum').hidden = !d;
  if (d) { const r = oran(), ok = Math.log2(r); $('perde-durum').textContent = Number.isInteger(ok) ? t('pitchOct', ok) : t('pitchActive', sayi(r, 2)); }
}
$('ton-testi').onclick = async () => {
  const y = yazici();
  try { indir(await paket(E.tuningTest(y, SITE, 1), y, 'Pitch test', E.TUNING_SEC + 20), `Pitch-test-${y.id}-LYPS.gcode.3mf`); }
  catch (e) { console.error(e); bildir(t('ePack')); }
};

/* ------------------------------------------------------------------ düzen ayarları */
function secenek() {
  const hiz = +$('hiz').value / 100;
  return { tracks: durum.secili, transpose: +$('ton').value, tempo: hiz, start: +$('bas').value, length: +$('uzun').value, voices: durum.sesSayisi };
}
function ciktiYaz() {
  const v = +$('ton').value;
  $('o-ton').textContent = (v > 0 ? '+' : '') + v;
  $('ton').setAttribute('aria-valuetext', t('semis', v));
  $('o-hiz').textContent = $('hiz').value + '%';
  $('o-bas').textContent = fmt(+$('bas').value); $('bas').setAttribute('aria-valuetext', fmt(+$('bas').value));
  $('o-uzun').textContent = fmt(+$('uzun').value); $('uzun').setAttribute('aria-valuetext', fmt(+$('uzun').value));
  $('o-hassas').textContent = $('hassas').value;
}
function araliklar() {
  if (!durum.song) return;
  const toplam = durum.song.duration / (+$('hiz').value / 100);
  $('bas').max = Math.max(0, Math.floor(toplam * 2) / 2 - 1);
  $('uzun').max = Math.max(2, Math.min(300, Math.ceil(toplam * 2) / 2));
  if (+$('bas').value > +$('bas').max) $('bas').value = $('bas').max;
}
['ton', 'hiz', 'bas', 'uzun'].forEach(id => $(id).addEventListener('input', () => { if (id === 'hiz') araliklar(); ciktiYaz(); yenileGecikmeli(); }));
$('hassas').addEventListener('input', () => { ciktiYaz(); clearTimeout(hassasZ); hassasZ = setTimeout(() => buzlu(() => { mp3Notalari(); yenile(); }), 220); });
let hassasZ;
$('oto-ton').onclick = () => { if (!durum.song) return; durum.otoTon = E.autoTranspose(durum.song, secenek(), E.FAMILIES[aile()]); $('ton').value = durum.otoTon; ciktiYaz(); yenileBuzlu(); };
function denetimler(acik) {
  ['ton', 'hiz', 'bas', 'uzun', 'oto-ton'].forEach(id => { $(id).disabled = !acik; });
  for (const id of ['ses-sayisi', 'yontem']) $(id).querySelectorAll('button').forEach(b => { b.disabled = !acik; });
}

/* ------------------------------------------------------------------ şarkı yükleme */
function sarkiAyarla(song, kaynak, bilgi) {
  durdur(); onbellek.clear();
  durum.song = song; durum.kaynak = kaynak;
  if (kaynak !== 'mp3') durum.mp3 = null;
  durum.secili = kaynak === 'library' ? new Set(song.tracks.map((_, i) => i)) : otoParcalar(song);
  oynat.ofset = 0;
  $('hiz').value = 100; $('bas').value = 0;
  araliklar();
  const hedef = durum.mod === 'start' ? 10 : durum.mod === 'end' ? 15 : 300;
  $('uzun').value = Math.min(hedef, +$('uzun').max);
  durum.otoTon = E.autoTranspose(song, secenek(), E.FAMILIES[aile()]);
  $('ton').value = durum.otoTon;
  $('sarki-ad').textContent = song.title;
  $('sarki-bilgi').textContent = bilgi || '';
  $('sarki-kart').hidden = false;
  document.querySelector('.sadece-mp3').hidden = kaynak !== 'mp3';
  ciktiYaz(); parcalariCiz(); yenileBuzlu();
  $('rulo-kap').scrollLeft = 0;
  if (darEkran()) $('sahne').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* Melodi (ortalaması en tiz) ve bas (en pes) parçasını seç; davulu atla. */
function otoParcalar(song) {
  const c = song.tracks.map((tr, i) => ({ i, n: tr.notes.length, drum: tr.drum, ort: tr.notes.reduce((s, n) => s + n.midi, 0) / (tr.notes.length || 1) })).filter(x => !x.drum && x.n);
  if (c.length <= 2) return new Set(c.map(x => x.i));
  const enCok = Math.max(...c.map(x => x.n));
  const anlamli = c.filter(x => x.n >= enCok * 0.15);
  const mel = anlamli.reduce((a, b) => b.ort > a.ort ? b : a);
  const bas = anlamli.reduce((a, b) => b.ort < a.ort ? b : a);
  const s = new Set([mel.i]);
  if (bas.i !== mel.i && bas.ort < 57) s.add(bas.i);
  return s;
}

function parcalariCiz() {
  const ul = $('parcalar'); ul.textContent = '';
  const song = durum.song;
  $('parca-panel').hidden = !song;
  if (!song) return;
  song.tracks.forEach((tr, i) => {
    const li = document.createElement('li');
    const ad = parcaAdi(tr, i);
    li.innerHTML = '<label class="switch"><input type="checkbox"><span class="slider"></span></label><span class="ad"><span class="adi"></span><small></small></span><span class="ek"></span>';
    const cb = li.querySelector('input');
    cb.checked = durum.secili.has(i);
    cb.setAttribute('aria-label', t('trackPlay', ad));
    li.classList.toggle('kapali', !cb.checked);
    li.querySelector('.adi').textContent = ad;
    if (tr.drum) { const e = document.createElement('span'); e.className = 'etiket'; e.textContent = t('drum'); li.querySelector('.adi').appendChild(e); }
    li.querySelector('small').textContent = tr.instrument && tr.instrument !== tr.name ? tr.instrument : '';
    if (tr.notes.length) {
      let lo = Infinity, hi = -Infinity;
      for (const n of tr.notes) { if (n.midi < lo) lo = n.midi; if (n.midi > hi) hi = n.midi; }
      li.querySelector('.ek').textContent = `${t('notesN', tr.notes.length)} · ${E.noteName(lo)}–${E.noteName(hi)}`;
    }
    cb.addEventListener('change', () => {
      if (cb.checked) durum.secili.add(i); else durum.secili.delete(i);
      li.classList.toggle('kapali', !cb.checked); yenileBuzlu();
    });
    ul.appendChild(li);
  });
}

/* --- dosya --- */
$('dosya-yukle').onclick = () => $('dosya-sec').click();
$('dosya-sec').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) dosyaYukle(f); });
const midiMi = (f) => /\.(mid|midi|kar)$/i.test(f.name) || /midi/i.test(f.type);
const sesMi = (f) => /\.(mp3|wav|ogg|oga|m4a|aac|flac|webm|opus)$/i.test(f.name) || /^audio\//.test(f.type) && !midiMi(f);

async function dosyaYukle(f) {
  if (mesgul) return bildir(t('eBusy'));
  if (midiMi(f)) {
    const no = yeniYukleme();
    try { const ab = await f.arrayBuffer(); if (no === yukNo) midiYukle(ab, f.name.replace(/\.(mid|midi|kar)$/i, ''), 'midi', f.name); }
    catch (e) { console.error(e); bildir(t(e.message === 'empty' ? 'eNoNotes' : 'eMidi')); }
  } else if (sesMi(f)) await sesYukle(f);
  else bildir(t('eFile'));
}

function midiYukle(ab, ad, kaynak, bilgi) {
  const midi = new ToneMidi.Midi(ab);
  const tracks = midi.tracks.filter(tr => tr.notes.length).map(tr => ({
    name: (tr.name || '').trim() || (tr.instrument && tr.instrument.name) || '',
    instrument: tr.instrument ? tr.instrument.name : '',
    drum: !!(tr.instrument && tr.instrument.percussion) || tr.channel === 9,
    notes: tr.notes.map(n => ({ midi: n.midi, time: n.time, duration: n.duration, velocity: n.velocity })),
  }));
  if (!tracks.length) throw new Error('empty');
  const duration = tracks.reduce((m, tr) => Math.max(m, tr.notes.reduce((x, n) => Math.max(x, n.time + n.duration), 0)), 0);
  sarkiAyarla({ title: ad || 'MIDI', tracks, duration }, kaynak, bilgi);
}

/* --- ses (MP3 → nota) --- */
let actx = null;
const sesBaglami = () => (actx = actx || new (window.AudioContext || window.webkitAudioContext)());
let bpYuklendi = null, bpModel = null;
const betikYukle = (src) => new Promise((ok, hata) => {
  const s = document.createElement('script'); s.src = src;
  s.onload = () => ok(); s.onerror = () => hata(new Error(src));
  document.head.appendChild(s);
});
/* Site dosyadan (file://) açılınca tarayıcı modelin fetch'ine izin vermiyor. Model
 * vendor/basic-pitch-model/model-ek.js betiğine gömülü (node _kur/model-ek.js üretir); bu durumda
 * modelin iki dosyasının isteği bellekten cevaplanır, diğer istekler olduğu gibi geçer. */
function modeliBellektenVer() {
  const ek = window.BP_MODEL_EK, asil = window.fetch.bind(window);
  const bin = Uint8Array.from(atob(ek.bin), c => c.charCodeAt(0));
  window.fetch = (girdi, ayar) => {
    const url = String(girdi && girdi.url || girdi);
    if (/basic-pitch-model\/model\.json$/.test(url)) return Promise.resolve(new Response(ek.json, { headers: { 'Content-Type': 'application/json' } }));
    if (/basic-pitch-model\/group1-shard1of1\.bin$/.test(url)) return Promise.resolve(new Response(bin.slice(0), { headers: { 'Content-Type': 'application/octet-stream' } }));
    return asil(girdi, ayar);
  };
}
function bpYukle() {
  if (bpYuklendi) return bpYuklendi;
  bpYuklendi = (async () => {
    await betikYukle('vendor/basic-pitch.min.js');
    if (location.protocol === 'file:') { await betikYukle('vendor/basic-pitch-model/model-ek.js'); modeliBellektenVer(); }
  })().catch(e => { bpYuklendi = null; throw e; });
  return bpYuklendi;
}
function ilerlemeYaz(oran, yazi) {
  $('ilerleme').hidden = oran == null;
  sahneDurum(oran == null ? '' : yazi);
  if (oran == null) return;
  const p = Math.round(oran * 100);
  $('ilerleme-dolu').style.width = p + '%';
  $('ilerleme-cubuk').setAttribute('aria-valuenow', p);
  $('ilerleme-yazi').textContent = yazi;
}
const bekle = () => new Promise(r => setTimeout(r, 30));   // arayüz bir kare çizebilsin
/* Buz örtüsü (Feridun: "bir şey değişince ekran buzlaşsın ki kullanıcı kafayı yemesin"): ağır iş öncesi
 * açılır, bir kare çizildikten sonra iş başlar; örtü GPU'da belirdiği için iş sürerken de görünür. */
let buzSay = 0;
function buzla(yazi, hemen) { buzSay++; const b = $('buz'); $('buz-yazi').textContent = yazi || t('busyWork'); b.classList.toggle('hemen', !!hemen); b.classList.add('acik'); b.setAttribute('aria-hidden', 'false'); }
function cozul() { buzSay = Math.max(0, buzSay - 1); if (!buzSay) { const b = $('buz'); b.classList.remove('acik', 'hemen'); b.setAttribute('aria-hidden', 'true'); } }
const kareBekle = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
async function buzlu(fn) { buzla(); await kareBekle(); try { fn(); } finally { cozul(); } }
const yenileBuzlu = () => buzlu(yenile);
async function sesYukle(f) {
  const no = yeniYukleme();
  mesgul = true; $('dosya-yukle').disabled = true;
  const ilerleme = (o, y) => { if (no === yukNo) { ilerlemeYaz(o, y); $('buz-yazi').textContent = y; } };
  buzla(t('sDecoding'), true);
  try {
    ilerleme(0.02, t('sDecoding')); await kareBekle();
    let buf;
    try { buf = await sesBaglami().decodeAudioData((await f.arrayBuffer()).slice(0)); }
    catch (e) { throw new Error(t('eAudio')); }
    const sure = Math.min(buf.duration, MAX_AUDIO_SEC);
    const off = new OfflineAudioContext(1, Math.ceil(sure * 22050), 22050);
    const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start(0, 0, sure);
    const mono = await off.startRendering();
    ilerleme(0.05, t('sModel')); await bekle();
    try { await bpYukle(); } catch (e) { throw new Error(t('eModel')); }
    ilerleme(0.08, t('sTranscribe', 0)); await bekle();
    bpModel = bpModel || new BasicPitchLib.BasicPitch('vendor/basic-pitch-model/model.json');   // model bir kez indirilir
    const bp = bpModel;
    const frames = [], onsets = [];
    // başka bir şarkı seçildiyse Basic Pitch bir sonraki parçada durur (boşa CPU harcamasın)
    await bp.evaluateModel(mono, (fr, on) => { if (no !== yukNo) throw new Error('iptal'); frames.push(...fr); onsets.push(...on); }, p => { if (no !== yukNo) throw new Error('iptal'); ilerleme(0.08 + p * 0.9, t('sTranscribe', Math.round(p * 100))); });
    if (no !== yukNo) return;          // bu arada başka bir şarkı seçildi: sonucu at (arayüz zaten serbest)
    durum.mp3 = { frames, onsets, audio: buf, trimmed: buf.duration > MAX_AUDIO_SEC };
    const song = { title: f.name.replace(/\.[^.]+$/, ''), tracks: [{ name: t('melody'), instrument: '', drum: false, notes: [] }, { name: t('bass'), instrument: '', drum: false, notes: [] }], duration: sure };
    durum.song = song;
    mp3Notalari();
    sarkiAyarla(song, 'mp3', `${f.name} · ${fmt(buf.duration)}`);
    if (durum.mp3.trimmed) bildir(t('sTrimmed', MAX_AUDIO_SEC), true);
  } catch (e) { if (e && e.message === 'iptal') return; console.error(e); if (no === yukNo) bildir(e.message || t('eAudio')); }
  finally { cozul(); if (no === yukNo) { ilerlemeYaz(null); mesgul = false; $('dosya-yukle').disabled = false; } }
}
/* Ses çevirisinin kırıntılarını temizler. Hassasiyet yükselince Basic Pitch zayıf, kısa notalar da
 * buluyor; melodi her an en tiz notayı aldığı için bunlar uzun notaları bölüyordu (Feridun,
 * 2026-11-10: "nota algılamayı artırınca kesintiler çoğalıyor"; piyano kaydında 10'da 77 kırıntı).
 * 1) aynı perdenin bitişik (≤30 ms) ikinci parçası, vuruşu zayıfsa (onset < VURUS) birleşir: düşük
 * eşikte uzun nota sahte vuruşlarla bölünüyordu; gerçek tekrar (Ode'deki Mi Mi) güçlü vuruşla başlar
 * ve ayrı kalır. Eşik hassasiyetten bağımsız. 2) 90 ms'den kısa nota atılır, 3) daha uzun ve en az
 * onun kadar güçlü bir notanın ortasına giren 200 ms'den kısa nota atılır.
 * vurus(n): n'nin başladığı yerde Basic Pitch'in o perde için vuruş olasılığı (0–1). */
function notaTemizle(liste, vurus) {
  const BITISIK = 0.03, VURUS = 0.5, EN_KISA = 0.09, ARA_NOTA = 0.2;
  const sirali = [...liste].sort((a, b) => a.time - b.time), son = new Map(), birlesik = [];
  for (const n of sirali) {
    const o = son.get(n.midi);
    if (o && n.time - (o.time + o.duration) <= BITISIK && vurus(n) < VURUS) {
      o.duration = Math.max(o.duration, n.time + n.duration - o.time); o.velocity = Math.max(o.velocity, n.velocity);
    } else { const k = Object.assign({}, n); son.set(n.midi, k); birlesik.push(k); }
  }
  let out = birlesik.filter(n => n.duration >= EN_KISA);
  out = out.filter(n => n.duration >= ARA_NOTA || !out.some(m => m !== n && m.duration > n.duration && m.velocity >= n.velocity
    && m.time < n.time - 0.03 && m.time + m.duration > n.time + n.duration + 0.03));
  return out.sort((a, b) => a.time - b.time);
}
/* Hassasiyet 1..10: yüksek değer daha çok (ve daha zayıf) nota bulur. */
function mp3Notalari() {
  if (!durum.mp3 || !durum.song) return;
  const s = +$('hassas').value;
  const onT = 0.75 - s * 0.05, frT = 0.45 - s * 0.025;
  const { outputToNotesPoly, noteFramesToTime } = BasicPitchLib;
  const ham = outputToNotesPoly(durum.mp3.frames.map(r => r.slice()), durum.mp3.onsets.map(r => r.slice()), onT, frT, 11, true, null, null, true);
  // kare: Basic Pitch'in kendi kare numarası (saniyeden geri hesap pencere birleşmelerinde kayıyor)
  const notalar = noteFramesToTime(ham).map((n, i) => ({ midi: n.pitchMidi, time: n.startTimeSeconds, duration: n.durationSeconds, velocity: n.amplitude, kare: ham[i].startFrame }));
  const on = durum.mp3.onsets;   // perde sütunu = MIDI − 21
  const vurus = (n) => {
    const p = n.midi - 21; let m = 0;
    for (let i = Math.max(0, n.kare - 2); i <= Math.min(on.length - 1, n.kare + 2); i++) m = Math.max(m, on[i][p] || 0);
    return m;
  };
  // Melodi: en tiz nota değil, izlenen çizgi (yoğun karışımda gitar/zil üst seslerine kaymasın, engine.js
  // melodiIzle). Bas: melodiye girmeyen pes notalardan aynı yöntemle; melodinin üstüne çıkan bas atılır.
  const temiz = notaTemizle(notalar, vurus);
  const mel = E.melodiIzle(temiz, { lo: 48, hi: 84 });
  const ust = (n) => mel.some(m => m.time < n.time + n.duration && n.time < m.time + m.duration && m.midi <= n.midi);
  const bas = E.melodiIzle(temiz.filter(n => n.midi <= 55 && !ust(n)), { lo: 28, hi: 55 }).filter(n => !ust(n));
  durum.song.tracks[0].notes = mel;
  durum.song.tracks[1].notes = bas;
  onbellek.clear();
  parcalariCiz();
}

/* --- arama (BitMidi) --- */
/* Her aramaya bir numara: geç gelen eski cevap yeni listeyi ezmez. Zaman aşımı 10 sn. */
let aramaNo = 0, aramaIptal = null;
function zamanliFetch(url, ms) {
  const ac = new AbortController();
  const z = setTimeout(() => ac.abort('timeout'), ms);
  return { ac, p: fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ac.signal }).finally(() => clearTimeout(z)) };
}
function bilgiSatiri(ul, yazi) { ul.textContent = ''; const li = document.createElement('li'); li.className = 'bilgi'; li.textContent = yazi; ul.appendChild(li); }
/* Liste satırı: fareyle ve klavyeyle (Enter / Space) seçilir. */
function satirYap(li, sec) {
  li.tabIndex = 0; li.setAttribute('role', 'button');
  li.addEventListener('click', sec);
  li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sec(); } });
}
async function ara() {
  const q = $('ara-girdi').value.trim();
  if (!q) return;
  const no = ++aramaNo;
  if (aramaIptal) aramaIptal.abort();
  const ul = $('ara-sonuc'); bilgiSatiri(ul, t('sSearching'));
  try {
    const { ac, p } = zamanliFetch(`https://bitmidi.com/api/midi/search?q=${encodeURIComponent(q)}&page=0`, ARAMA_SURE);
    aramaIptal = ac;
    const r = await p;
    if (!r.ok) throw new Error(r.status);
    const j = await r.json();
    if (no !== aramaNo) return;
    const sonuc = ((j && j.result && j.result.results) || []).filter(s => s && typeof s.name === 'string' && /^\/uploads\/\d+\.midi?$/i.test(s.downloadUrl || ''));
    ul.textContent = '';
    if (!sonuc.length) return bilgiSatiri(ul, t('sNoResults'));
    for (const s of sonuc) {
      const li = document.createElement('li');
      li.innerHTML = '<span class="ad"></span><span class="ek"></span>';
      li.querySelector('.ad').textContent = s.name.replace(/\.midi?$/i, '').replace(/\s+/g, ' ').trim();
      li.querySelector('.ek').textContent = s.plays ? t('plays', Intl.NumberFormat(dil, { notation: 'compact', compactDisplay: 'long' }).format(s.plays)) : '';
      li.title = s.name;
      satirYap(li, () => aramaSec(s, li));
      ul.appendChild(li);
    }
  } catch (e) {
    if (no !== aramaNo) return;
    console.error(e);
    bilgiSatiri(ul, t(e && (e.name === 'AbortError' || e === 'timeout') ? 'eTimeout' : 'eSearch'));
  }
}
async function aramaSec(s, li) {
  if (mesgul) return bildir(t('eBusy'));
  const no = yeniYukleme();
  document.querySelectorAll('#ara-sonuc li').forEach(x => x.classList.toggle('secili', x === li));
  $('durum').textContent = t('sFetching'); sahneDurum(t('sFetching'));
  try {
    const { p } = zamanliFetch('https://bitmidi.com' + s.downloadUrl, ARAMA_SURE);
    const r = await p;
    if (!r.ok) throw new Error(r.status);
    const ab = await r.arrayBuffer();
    if (no !== yukNo) return;
    midiYukle(ab, s.name.replace(/\.midi?$/i, ''), 'search', 'BitMidi · bitmidi.com' + (s.url || ''));
  } catch (e) { console.error(e); if (no === yukNo) { bildir(t(e && e.message === 'empty' ? 'eNoNotes' : e && e.name === 'AbortError' ? 'eTimeout' : 'eMidi')); $('durum').textContent = ''; } }
  finally { if (no === yukNo) sahneDurum(''); }
}
$('ara-btn').onclick = ara;
$('ara-girdi').addEventListener('keydown', e => { if (e.key === 'Enter') ara(); });

/* --- hazır şarkılar --- */
function hazirListeCiz() {
  const ul = $('hazir-liste'); ul.textContent = '';
  for (const sc of window.SONGS) {
    const li = document.createElement('li');
    const by = Array.isArray(sc.by) ? sc.by[dil === 'tr' ? 1 : 0] : sc.by;
    li.innerHTML = '<span class="ad"><span></span><small></small></span><span class="ek"></span>';
    li.querySelector('.ad span').textContent = sc.title;
    li.querySelector('small').textContent = by;
    li.classList.toggle('secili', durum.kaynak === 'library' && durum.song && durum.song.id === sc.id);
    satirYap(li, () => {
      yeniYukleme();                   // süren bir ses çevirisinin sonucu artık bu seçimi ezmez
      const song = E.songFromScore(sc); song.id = sc.id;
      sarkiAyarla(song, 'library', by);
      document.querySelectorAll('#hazir-liste li').forEach(x => x.classList.toggle('secili', x === li));
    });
    ul.appendChild(li);
  }
}

/* --- sürükle-bırak (tüm pencere, MeshTexture gibi) --- */
(() => {
  const perde = $('birak-perde'); let sayac = 0;
  const dosyaMi = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  const kapat = () => { sayac = 0; perde.hidden = true; document.querySelectorAll('.birak-hedef.uzerinde').forEach(b => b.classList.remove('uzerinde')); };
  window.addEventListener('dragenter', e => { if (!dosyaMi(e)) return; e.preventDefault(); sayac++; perde.hidden = false; });
  window.addEventListener('dragleave', e => { if (!dosyaMi(e)) return; if (--sayac <= 0) kapat(); });
  window.addEventListener('dragover', e => {
    if (!dosyaMi(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = mesgul ? 'none' : 'copy';
    const h = e.target.closest && e.target.closest('.birak-hedef');
    document.querySelectorAll('.birak-hedef').forEach(b => b.classList.toggle('uzerinde', b === h));
  });
  window.addEventListener('drop', e => {
    if (!dosyaMi(e)) return;
    e.preventDefault(); kapat();
    if (mesgul) return bildir(t('eBusy'));
    const f = [...e.dataTransfer.files].find(x => midiMi(x) || sesMi(x));
    if (f) { kaynakSec('dosya'); dosyaYukle(f); }
    else bildir(t('eFile'));
  });
})();

/* ------------------------------------------------------------------ düzenle + G-code */
let yenileZ;
function yenileGecikmeli() { clearTimeout(yenileZ); yenileZ = setTimeout(yenileBuzlu, 120); }
function yenile() {
  const song = durum.song;
  $('karsilama').hidden = !!song || !$('sahne-durum').hidden;
  document.body.classList.toggle('bos', !song);
  $('rulo-kap').hidden = $('lejant').hidden = $('tasima').hidden = !song;
  $('lejant-bas').hidden = durum.sesSayisi < 2;
  denetimler(!!song);
  if (!song) { $('indir').disabled = $('kopyala').disabled = true; return; }
  const caliyor = !!oynat.kaynak, pos = caliyor ? konum() : oynat.ofset;
  if (caliyor) durdur();
  const arr = E.arrange(song, secenek(), aile());
  durum.tavan = durum.yontem === 'gur' ? 0 : E.hizTavani(arr, yazici(), oran());   // önizleme ve rulo da oktav inen notayı göstersin
  durum.arr = arr;
  durum.gcode = arr.slices.length ? E.gcode(arr, { mode: durum.mod, title: song.title, printer: yazici(), tune: oran(), url: SITE, yontem: durum.yontem }) : '';
  durum.hareket = (durum.gcode.match(/^(G1 [XY]-?[\d.]+(?: Y-?[\d.]+)? F[\d.]+|M400 P\d+)$/gm) || []).length;
  $('indir').disabled = $('kopyala').disabled = !arr.slices.length;
  $('durum').textContent = arr.slices.length ? t('sSummary', sayi(arr.durCs / 100, 1), sayi(durum.hareket), arr.stats.voices) : '';
  uyarilar(arr);
  oynat.ofset = Math.min(pos, arr.durCs / 100);
  ruloHazirla(); ruloCiz();
  $('rulo-kap').setAttribute('aria-label', t('rollLabel', fmt(arr.durCs / 100), arr.slices.filter(s => s.n.Y || s.n.Z).length));
  $('ozet').textContent = ozet(arr);
  if (caliyor && arr.slices.length) baslat(oynat.ofset);
  else zamanYaz();
}
/* Ekran okuyucu için rulonun metin özeti: melodi ve bas aralığı, süre. */
function ozet(arr) {
  const ara = (v) => { let lo = Infinity, hi = -Infinity; for (const s of arr.slices) { const m = s.n[v]; if (m) { if (m < lo) lo = m; if (m > hi) hi = m; } } return lo === Infinity ? '' : `${E.noteName(lo)}–${E.noteName(hi)}`; };
  return t('summary', ara('Y'), ara('Z'));
}
function uyarilar(arr) {
  const ul = $('uyarilar'); ul.textContent = '';
  const ekle = (m, iyi) => { const li = document.createElement('li'); li.textContent = m; if (iyi) li.className = 'iyi'; ul.appendChild(li); };
  const s = arr.stats;
  if (!arr.slices.length) {
    const song = durum.song;
    const davul = song && !durum.secili.size && song.tracks.length && song.tracks.every(tr => tr.drum);
    return ekle(t(davul ? 'wDrumsOnly' : 'wEmpty'));
  }
  if (s.folded) ekle(t('wFolded', s.folded));
  if (s.crowded > 3) ekle(t('wCrowded', s.crowded, s.voices));
  if (durum.tavan) ekle(t('wCapped', durum.tavan));
  if (durum.mod === 'start' && arr.durCs > 1500) ekle(t('wLongStart'));
  const ton = +$('ton').value, kaydi = ton && ton === durum.otoTon;
  if (!ul.children.length) ekle(kaydi ? t('wGoodShift', ton) : t('wGood'), true);
  else if (kaydi) ekle(t('wShift', ton), true);
}

/* --- çıktı --- */
function indir(blob, ad) { const u = URL.createObjectURL(blob), el = document.createElement('a'); el.href = u; el.download = ad; document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); }
/* Şarkı dosyası Bambu'nun dilimlenmiş plaka paketi (.gcode.3mf) olarak iner. */
function dosyaAdi() { return `${slug(durum.song.title)}-${durum.yazici}${durum.mod === 'concert' ? '-LYPS.gcode.3mf' : '-' + durum.mod + '-sound-LYPS.gcode'}`; }
/* Paketin küçük resmi, Bambu proje ayarları ve ayar bloğu (gerçek bir P1S dışa aktarımından,
 * kişisel alanlar temizlenmiş) data/paket-ek.js betiğiyle gelir: site dosyadan açılınca da çalışır. */
let paketEk = null;
async function paket(gcode, y, baslik, sn) {
  if (!paketEk) {
    const k = window.PAKET_EK;
    if (!k) throw new Error('paket-ek.js');
    paketEk = Promise.resolve([Uint8Array.from(atob(k.png), c => c.charCodeAt(0)).buffer, k.settings, k.config]);
  }
  const [png, ayar, cfg] = await paketEk;
  const zip = await Pack.gcode3mf(gcode, { printer: y, title: baslik, seconds: sn, thumb: new Uint8Array(png), settings: ayar, config: cfg });
  return new Blob([zip], { type: 'application/octet-stream' });
}
$('indir').onclick = async () => {
  if (!durum.gcode) return;
  const ad = dosyaAdi();
  try {
    const veri = durum.mod === 'concert'
      ? await paket(durum.gcode, yazici(), durum.song.title, durum.arr.durCs / 100 + 20)
      : new Blob([durum.gcode], { type: 'text/plain' });
    indir(veri, ad); $('durum').textContent = t('sSaved', ad);
  } catch (e) { console.error(e); bildir(t('ePack')); }
};
$('kopyala').onclick = async () => {
  if (!durum.gcode) return;
  try { await navigator.clipboard.writeText(durum.gcode); bildir(t('sCopied'), true); }
  catch (e) { bildir(t('eCopy')); }
};
$('nasil').onclick = () => {
  const konser = durum.mod === 'concert', bas = durum.mod === 'start';
  $('gonder-baslik').textContent = t(konser ? 'sendH' : 'profileH');
  $('gonder-icerik').innerHTML = konser ? t('sendConcert')
    : t('sendProfile', t(bas ? 'whereStart' : 'whereEnd'), t(bas ? 'posStart' : 'posEnd'), t(bas ? 'warnStart' : 'warnEnd'));
  pencereAc('gonder');
};

/* ------------------------------------------------------------------ piyano rulosu */
const OLUK = 46, UST = 24, PAD = 16;
const rulo = { cizim: null, w: 0, h: 0, pps: 40, lo: 48, hi: 84, satir: 10 };
function stil(ad) { return getComputedStyle(document.documentElement).getPropertyValue(ad).trim(); }
function ruloHazirla() {
  const arr = durum.arr; if (!arr) return;
  const kap = $('rulo-kap');
  const W = kap.clientWidth, H = kap.clientHeight;
  if (!W || !H) return;
  const sure = Math.max(1, arr.durCs / 100);
  let lo = Infinity, hi = -Infinity;
  for (const n of arr.source) { if (n.midi < lo) lo = n.midi; if (n.midi > hi) hi = n.midi; }
  for (const s of arr.slices) for (const m of [s.n.Y, s.n.Z]) if (m) { if (m < lo) lo = m; if (m > hi) hi = m; }
  if (lo === Infinity) { lo = 48; hi = 84; } else { lo -= 2; hi += 2; }
  if (hi - lo < 24) { const m = (hi + lo) / 2; lo = Math.round(m - 12); hi = Math.round(m + 12); }
  Object.assign(rulo, { lo, hi, h: H, pps: Math.max((W - OLUK - PAD) / sure, 36) });
  rulo.w = Math.ceil(OLUK + sure * rulo.pps + PAD);
  rulo.satir = (H - UST - 6) / (hi - lo + 1);

  const dpr = window.devicePixelRatio || 1;
  const c = document.createElement('canvas'); c.width = rulo.w * dpr; c.height = H * dpr;
  const x = c.getContext('2d'); x.scale(dpr, dpr);
  const y = (m) => UST + (hi - m) * rulo.satir;
  const fam = E.FAMILIES[arr.fam];
  x.fillStyle = stil('--rulo-zemin'); x.fillRect(0, 0, rulo.w, H);
  for (let m = lo; m <= hi; m++) {
    if ([1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12)) { x.fillStyle = stil('--rulo-cizgi'); x.fillRect(0, y(m), rulo.w, rulo.satir); }
    if (m % 12 === 0) { x.fillStyle = stil('--rulo-c'); x.fillRect(0, y(m) + rulo.satir - 1, rulo.w, 1); }
  }
  // yazıcının aralığı dışı
  x.fillStyle = 'rgba(128,128,128,.13)';
  for (let m = lo; m <= hi; m++) if (m < fam.min || m > fam.max) x.fillRect(0, y(m), rulo.w, rulo.satir);
  // zaman ekseni (son etiket kesilmesin)
  const adim = rulo.pps > 70 ? 1 : rulo.pps > 30 ? 2 : 5;
  x.font = '11px Inter, "Segoe UI", sans-serif'; x.textBaseline = 'middle';
  for (let s = 0; s <= sure + 0.01; s += adim) {
    const px = OLUK + s * rulo.pps;
    x.fillStyle = stil('--rulo-c'); x.fillRect(px, UST - 4, 1, H);
    if (px + 30 <= rulo.w) { x.fillStyle = stil('--rulo-yazi'); x.fillText(fmt(s), px + 4, UST / 2); }
  }
  // orijinal notalar
  x.strokeStyle = stil('--kaynak'); x.lineWidth = 1;
  for (const n of arr.source) {
    if (n.e <= 0) continue;
    const px = OLUK + Math.max(0, n.s) / 100 * rulo.pps, pw = Math.max(2, (n.e - Math.max(0, n.s)) / 100 * rulo.pps);
    x.strokeRect(px + 0.5, y(n.midi) + 1.5, pw - 1, Math.max(2, rulo.satir - 3));
  }
  // motorlara giden notalar
  const renk = { Y: stil('--v-y'), Z: stil('--v-z') };
  for (const v of ['Z', 'Y']) {
    x.fillStyle = renk[v];
    let bas = null, nota = 0, son = 0;
    const bitir = () => { if (nota) yuvarlak(x, OLUK + bas / 100 * rulo.pps, y(nota) + 1, Math.max(2, (son - bas) / 100 * rulo.pps - 1), Math.max(3, rulo.satir - 2), Math.min(3, rulo.satir / 3)); };
    for (const s of arr.slices) {
      if (s.n[v] === nota && s.a === son) { son = s.b; continue; }
      bitir(); bas = s.a; son = s.b; nota = s.n[v];
    }
    bitir();
  }
  rulo.cizim = c;
  const can = $('rulo');
  can.width = rulo.w * dpr; can.height = H * dpr; can.style.width = rulo.w + 'px'; can.style.height = H + 'px';
}
function yuvarlak(x, a, b, w, h, r) { x.beginPath(); x.roundRect ? x.roundRect(a, b, w, h, r) : x.rect(a, b, w, h); x.fill(); }
function ruloCiz() {
  if (!rulo.cizim || !durum.arr) return;
  const can = $('rulo'), kap = $('rulo-kap');
  const dpr = window.devicePixelRatio || 1;
  const x = can.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.drawImage(rulo.cizim, 0, 0); x.scale(dpr, dpr);
  const sl = kap.scrollLeft;
  x.fillStyle = stil('--rulo-zemin'); x.globalAlpha = 0.94; x.fillRect(sl, 0, OLUK - 4, rulo.h); x.globalAlpha = 1;
  x.font = '10px Inter, "Segoe UI", sans-serif'; x.textBaseline = 'middle'; x.fillStyle = stil('--rulo-yazi');
  for (let m = rulo.lo; m <= rulo.hi; m++) if (m % 12 === 0 || (rulo.satir >= 11 && m % 12 === 7)) x.fillText(E.noteName(m), sl + 6, UST + (rulo.hi - m + 0.5) * rulo.satir);
  const px = OLUK + konum() * rulo.pps;
  x.fillStyle = '#f44336'; x.fillRect(px - 1, UST - 6, 2, rulo.h - UST + 6);
  x.beginPath(); x.moveTo(px - 5, UST - 10); x.lineTo(px + 5, UST - 10); x.lineTo(px, UST - 3); x.fill();
}
function git(s) {
  if (!durum.arr) return;
  s = Math.min(durum.arr.durCs / 100, Math.max(0, s));
  const caliyor = !!oynat.kaynak;
  durdur(); oynat.ofset = s;
  if (caliyor) baslat(s); else { ruloCiz(); zamanYaz(); }
}
$('rulo-kap').addEventListener('scroll', ruloCiz, { passive: true });
$('rulo').addEventListener('click', e => { const r = $('rulo').getBoundingClientRect(); git((e.clientX - r.left - OLUK) / rulo.pps); });
$('rulo-kap').addEventListener('keydown', e => {
  if (!durum.arr) return;
  const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key];
  if (d) { e.preventDefault(); git(konum() + d); }
  else if (e.key === 'Home') { e.preventDefault(); git(0); }
  else if (e.key === 'End') { e.preventDefault(); git(durum.arr.durCs / 100); }
  else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); calDurdur(); }
});
new ResizeObserver(() => { if (durum.arr) { ruloHazirla(); ruloCiz(); } }).observe($('rulo-kap'));

/* ------------------------------------------------------------------ önizleme sesi */
const onbellek = new Map();
const oynat = { kaynak: null, basla: 0, ofset: 0, kare: 0 };
function konum() { return oynat.kaynak ? oynat.ofset + (sesBaglami().currentTime - oynat.basla) : oynat.ofset; }
function tampon() {
  const arr = durum.arr;
  const anahtar = [durum.dinle, durum.kaynak === 'mp3' && durum.dinle === 'source' ? 'audio' : '', arr.durCs, arr.slices.length, +$('ton').value, +$('hiz').value, +$('bas').value, +$('uzun').value, durum.sesSayisi, durum.yontem, [...durum.secili].join(','), $('hassas').value, durum.la, durum.yazici].join('|');
  if (onbellek.has(anahtar)) return onbellek.get(anahtar);
  const ctx = sesBaglami();
  let b;
  if (durum.dinle === 'source' && durum.kaynak === 'mp3') b = durum.mp3.audio;
  else {
    const veri = durum.dinle === 'printer' ? E.renderPrinter(arr, RATE, durum.yontem === 'gur') : E.renderSource(arr, RATE);
    b = ctx.createBuffer(1, veri.length, RATE); b.copyToChannel(veri, 0);
  }
  if (onbellek.size > 6) onbellek.clear();
  onbellek.set(anahtar, b);
  return b;
}
function calDurumu(c) { $('cal').classList.toggle('caliyor', c); $('cal').setAttribute('aria-pressed', c); }
function baslat(s) {
  const arr = durum.arr; if (!arr || !arr.slices.length) return;
  const ctx = sesBaglami(); if (ctx.state === 'suspended') ctx.resume();
  const sure = arr.durCs / 100;
  if (s >= sure - 0.05) s = 0;
  const src = ctx.createBufferSource(); src.buffer = tampon();
  const kazanc = ctx.createGain(); kazanc.gain.value = 0.9;
  src.connect(kazanc).connect(ctx.destination);
  if (durum.dinle === 'source' && durum.kaynak === 'mp3') {
    const hiz = +$('hiz').value / 100;
    src.playbackRate.value = hiz;
    src.start(0, (+$('bas').value + arr.t0 / 100 + s) * hiz, (sure - s) * hiz);
  } else src.start(0, s, sure - s + 0.15);
  oynat.kaynak = src; oynat.basla = ctx.currentTime; oynat.ofset = s;
  src.onended = () => { if (oynat.kaynak !== src) return; oynat.kaynak = null; oynat.ofset = 0; calDurumu(false); ruloCiz(); zamanYaz(); };
  calDurumu(true);
  cancelAnimationFrame(oynat.kare);
  const kare = () => {
    if (!oynat.kaynak) return;
    const kap = $('rulo-kap'), px = OLUK + konum() * rulo.pps;
    if (px > kap.scrollLeft + kap.clientWidth * 0.85 || px < kap.scrollLeft + OLUK) kap.scrollLeft = px - kap.clientWidth * 0.25;
    ruloCiz(); zamanYaz();
    oynat.kare = requestAnimationFrame(kare);
  };
  kare();
}
function durdur() {
  if (oynat.kaynak) { const s = oynat.kaynak; oynat.ofset = konum(); oynat.kaynak = null; try { s.stop(); } catch (e) {} }
  cancelAnimationFrame(oynat.kare);
  calDurumu(false);
}
function calDurdur() { if (oynat.kaynak) { durdur(); ruloCiz(); zamanYaz(); } else baslat(oynat.ofset); }
function zamanYaz() { $('zaman').textContent = `${fmt(konum())} / ${fmt(durum.arr ? durum.arr.durCs / 100 : 0)}`; }
$('cal').onclick = calDurdur;
$('dur').onclick = () => { durdur(); oynat.ofset = 0; $('rulo-kap').scrollLeft = 0; ruloCiz(); zamanYaz(); };

/* ------------------------------------------------------------------ başlangıç */
const kayitliTema = localStorage.getItem('tema');
temaUygula(kayitliTema || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
kaynakSec('dosya');
sekme($('mod-sekme'), durum.mod);
segSec($('ses-sayisi'), durum.sesSayisi);
segSec($('yontem'), durum.yontem);
segSec($('dinle-mod'), durum.dinle);
ciktiYaz(); diliUygula();
if (!localStorage.getItem('rehber-goruldu')) pencereAc('rehber');
window.__lyps = { durum, E, yenile, midiYukle, dosyaYukle, ara };
})();
