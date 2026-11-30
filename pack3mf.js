/* LetYourPrinterSing · .gcode.3mf paketleyici (DOM yok; tarayıcıda ve Node'da çalışır).
 * Bambu Studio düz bir .gcode'u ancak içinde baskı hareketi varsa açıyor; yalnız ses çalan
 * dosyayı "geçersiz" sayıyor. Bambu'nun kendi gönderdiği biçim, dilimlenmiş plaka paketi
 * (.gcode.3mf): Bambu Studio bunu açıp yazıcıya gönderebiliyor, yazıcı da microSD'den okuyor.
 * Yapı (dosya sırası, sıkıştırma, blok işaretleri, ayar dosyası) Bambu Studio 2.2'nin dışa
 * aktardığı gerçek bir P1S paketinden alındı. */
(function (root) {
'use strict';

const STUDIO_VERSION = '02.02.02.56';

/* ---------------------------------------------------------------- MD5 (RFC 1321) */
function md5(bytes) {
  const K = new Uint32Array(64), S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
  const len = bytes.length, total = ((len + 8) >>> 6) + 1 << 6;
  const buf = new Uint8Array(total); buf.set(bytes); buf[len] = 0x80;
  const bits = len * 8, dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, bits >>> 0, true); dv.setUint32(total - 4, Math.floor(bits / 4294967296), true);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const M = new Uint32Array(16);
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g; const r = i >> 4;
      if (r === 0) { F = (B & C) | (~B & D); g = i; }
      else if (r === 1) { F = (D & B) | (~D & C); g = (5 * i + 1) & 15; }
      else if (r === 2) { F = B ^ C ^ D; g = (3 * i + 5) & 15; }
      else { F = C ^ (B | ~D); g = (7 * i) & 15; }
      const s = S[r * 4 + (i & 3)];
      const tmp = D; D = C; C = B;
      const x = (A + F + K[i] + M[g]) | 0;
      B = (B + ((x << s) | (x >>> (32 - s)))) | 0; A = tmp;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  let hex = '';
  for (const w of [a0, b0, c0, d0]) for (let i = 0; i < 4; i++) hex += ((w >>> (i * 8)) & 255).toString(16).padStart(2, '0');
  return hex;
}

/* ---------------------------------------------------------------- ZIP */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

/* Ham deflate: tarayıcıda ve Node 18+'da CompressionStream var. */
async function deflateRaw(data) {
  const cs = new CompressionStream('deflate-raw');
  const buf = await new Response(new Blob([data]).stream().pipeThrough(cs)).arrayBuffer();
  return new Uint8Array(buf);
}

/* files: [{ name, data (string | Uint8Array), store }].
 * Bambu Studio'nun yazdığı zip düzeni birebir (gerçek bir P1S dışa aktarımından bayt bayt okundu,
 * 2026-11-10). Standart zip'i P1S açmadan sessizce atladı; forumda da "aç-yeniden sıkıştır" aynı
 * sorunu çıkarıyor. Düzen:
 *  - yerel başlıkta CRC ve boyutlar 0, bayrak bit 3: gerçek değerler verinin arkasında
 *    "PK 07 08" kaydında (data descriptor);
 *  - bayrak 0x0808 (UTF-8 + descriptor); yalnız plate_N.gcode 0x0008;
 *  - saklanan PNG'lerde sürüm alanları 0, diğerlerinde 20;
 *  - .gcode ve .model girdilerinin yerel başlığında 0x9999 kimlikli 16 baytlık sıfır ek alan. */
async function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data;
    const crc = crc32(data), method = f.store ? 0 : 8;
    const body = method ? await deflateRaw(data) : data;
    const ver = f.store ? 0 : 20;
    const flag = /^Metadata\/plate_\d+\.gcode$/.test(f.name) ? 0x0008 : 0x0808;
    const extra = /\.(gcode|model)$/.test(f.name) ? new Uint8Array([0x99, 0x99, 0x10, 0x00, ...new Array(16).fill(0)]) : new Uint8Array(0);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, ver, true); lh.setUint16(6, flag, true); lh.setUint16(8, method, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, extra.length, true);   // CRC ve boyutlar 0
    const dd = new DataView(new ArrayBuffer(16));
    dd.setUint32(0, 0x08074b50, true); dd.setUint32(4, crc, true); dd.setUint32(8, body.length, true); dd.setUint32(12, data.length, true);
    parts.push(new Uint8Array(lh.buffer), name, extra, body, new Uint8Array(dd.buffer));
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, ver, true); ch.setUint16(6, ver, true); ch.setUint16(8, flag, true); ch.setUint16(10, method, true);
    ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, body.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, off, true);
    central.push(new Uint8Array(ch.buffer), name);
    off += 30 + name.length + extra.length + body.length + 16;
  }
  const cdSize = central.reduce((s, p) => s + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, off, true);
  const all = parts.concat(central, [new Uint8Array(end.buffer)]);
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}

/* ---------------------------------------------------------------- paket */
const xmlEsc = s => String(s).replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

function hms(sec) { const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = Math.round(sec % 60); return `${h}h ${m}m ${s}s`; }

/* Bambu'nun dilimleyicisinin yazdığı blok düzeni: HEADER (süre, katman, filament), CONFIG ve
 * yazıcının çalıştırdığı EXECUTABLE bölümü; gerçek bir P1S dosyasındaki sırayla aynı.
 *
 * Bambu Studio 2.2 yerel denemeleri (2026-11-10), "Failed to process the G-code file":
 *  - "; BambuStudio <sürüm>" satırı + eksik CONFIG_BLOCK        → hata (ayar listesi yetersiz)
 *  - üretici satırı yok + herhangi bir X/Y hareketi (G0/G1)      → hata
 *  - üretici satırı + gerçek dışa aktarımdan TAM CONFIG_BLOCK + G1 → temiz
 * Bu yüzden config verilirse (data/config-block.txt, Feridun'un P1S dışa aktarımından, kişisel
 * alanlar temizlenmiş) dosya gerçek bir Bambu dilimlemesi gibi yazılır. Forumda yazıcıda çalıştığı
 * bildirilen tek yol da gerçek dışa aktarımın G-code'unu yerinde değiştirmek. */
function wrapGcode(body, sec, pr, config) {
  const cfg = config
    ? config.replace(/\r\n?/g, '\n')                                  // gerçek dışa aktarım yalnız LF
        .replace(/^; printer_model = .*$/m, `; printer_model = ${pr.model}`)
        .replace(/^; printer_settings_id = .*$/m, `; printer_settings_id = ${pr.model} 0.4 nozzle`)
        .replace(/^; nozzle_type = .*$/m, `; nozzle_type = ${pr.nozzle || 'stainless_steel'}`)
        .replace(/\s+$/, '')
    : null;
  return [
    '; HEADER_BLOCK_START',
    cfg ? '; BambuStudio ' + STUDIO_VERSION : '; LetYourPrinterSing',
    `; model printing time: ${hms(sec)}; total estimated time: ${hms(sec)}`,
    '; total layer number: 1',
    '; total filament length [mm] : 0.00',
    '; total filament volume [cm^3] : 0.00',
    '; total filament weight [g] : 0.00',
    '; filament_density: 1.24',
    '; filament_diameter: 1.75',
    '; max_z_height: 0.20',
    '; filament: 1',
    '; HEADER_BLOCK_END',
    '',
    ...(cfg ? [cfg, ''] : []),
    `; generated by LetYourPrinterSing for ${pr.model}: plays music by moving the toolhead; no heating, no extrusion`,
    '; EXECUTABLE_BLOCK_START',
    body.replace(/\s+$/, ''),
    '; EXECUTABLE_BLOCK_END',
    '',
  ].join('\n');
}

/* Pakette hiç nesne yok: Bambu Studio bir .gcode.3mf'i yalnız 3D modeli boşsa "dilimlenmiş dosya" sayar,
 * G-code'u yükleyip Önizleme'yi açar ve Print plate'i etkinleştirir (Plater.cpp load_files,
 * model.objects.empty()). Nesne eklenince G-code yok sayılıp nesne yeniden dilimleniyordu (2026-11-30). */

/* o: { printer: { modelId, model }, title, seconds, thumb (PNG Uint8Array), settings (proje ayarları, nesne),
 *      config (G-code CONFIG_BLOCK metni), wrap (deneme için başka sarmalayıcı) } */
async function gcode3mf(gcodeText, o) {
  const enc = new TextEncoder();
  const pr = o.printer;
  const gc = enc.encode((o.wrap || wrapGcode)(gcodeText, o.seconds, pr, o.config));
  const today = new Date().toISOString().slice(0, 10);
  const settings = Object.assign({}, o.settings || {}, {
    version: STUDIO_VERSION, from: 'project', name: 'project_settings', inherits: '',
    printer_model: pr.model, printer_settings_id: `${pr.model} 0.4 nozzle`, printer_variant: '0.4',
    nozzle_type: [pr.nozzle || 'stainless_steel'],
  });
  const png = o.thumb;
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
 <Default Extension="png" ContentType="image/png"/>
 <Default Extension="gcode" ContentType="text/x.gcode"/>
</Types>
` },
  ];
  if (png) for (const n of ['plate_1.png', 'plate_1_small.png', 'plate_no_light_1.png', 'top_1.png', 'pick_1.png']) files.push({ name: 'Metadata/' + n, data: png, store: true });
  files.push(
    { name: 'Metadata/plate_1.json', data: JSON.stringify({ bbox_all: [0, 0, 0, 0], bbox_objects: [], bed_type: 'textured_plate', filament_colors: ['#FFFFFF'], filament_ids: [0], first_extruder: 0, is_seq_print: false, nozzle_diameter: 0.4000000059604645, version: 2 }) },
    { name: '3D/3dmodel.model', data: `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">
 <metadata name="Application">BambuStudio-${STUDIO_VERSION}</metadata>
 <metadata name="BambuStudio:3mfVersion">1</metadata>
 <metadata name="Copyright"></metadata>
 <metadata name="CreationDate">${today}</metadata>
 <metadata name="Description">Sound only. Made with LetYourPrinterSing.</metadata>
 <metadata name="Designer"></metadata>
 <metadata name="License"></metadata>
 <metadata name="ModificationDate">${today}</metadata>
 <metadata name="Origin">LetYourPrinterSing</metadata>
 <metadata name="Title">${xmlEsc(o.title)}</metadata>
 <resources>
 </resources>
 <build/>
</model>
` },
    { name: 'Metadata/project_settings.config', data: JSON.stringify(settings, null, 4) },
    { name: 'Metadata/plate_1.gcode.md5', data: md5(gc).toUpperCase() },
    { name: 'Metadata/plate_1.gcode', data: gc },
    { name: 'Metadata/_rels/model_settings.config.rels', data: `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/Metadata/plate_1.gcode" Id="rel-1" Type="http://schemas.bambulab.com/package/2021/gcode"/>
</Relationships>
` },
    { name: 'Metadata/model_settings.config', data: `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value="${xmlEsc(o.title)}"/>
    <metadata key="locked" value="false"/>
    <metadata key="filament_map_mode" value="Auto For Flush"/>
    <metadata key="filament_maps" value="1"/>
    <metadata key="gcode_file" value="Metadata/plate_1.gcode"/>
    <metadata key="thumbnail_file" value="Metadata/plate_1.png"/>
    <metadata key="thumbnail_no_light_file" value="Metadata/plate_no_light_1.png"/>
    <metadata key="top_file" value="Metadata/top_1.png"/>
    <metadata key="pick_file" value="Metadata/pick_1.png"/>
    <metadata key="pattern_bbox_file" value="Metadata/plate_1.json"/>
  </plate>
</config>
` },
    { name: 'Metadata/slice_info.config', data: `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <header>
    <header_item key="X-BBL-Client-Type" value="slicer"/>
    <header_item key="X-BBL-Client-Version" value="${STUDIO_VERSION}"/>
  </header>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="extruder_type" value="0"/>
    <metadata key="nozzle_volume_type" value="0"/>
    <metadata key="printer_model_id" value="${pr.modelId}"/>
    <metadata key="nozzle_diameters" value="0.4"/>
    <metadata key="timelapse_type" value="0"/>
    <metadata key="prediction" value="${Math.max(1, Math.round(o.seconds))}"/>
    <metadata key="weight" value="0.00"/>
    <metadata key="outside" value="false"/>
    <metadata key="support_used" value="false"/>
    <metadata key="label_object_enabled" value="false"/>
    <metadata key="filament_maps" value="1"/>
    <metadata key="limit_filament_maps" value="0"/>
    <filament id="1" tray_info_idx="GFL99" type="PLA" color="#FFFFFF" used_m="0.00" used_g="0.00" />
    <layer_filament_lists>
      <layer_filament_list filament_list="0" layer_ranges="0 0" />
    </layer_filament_lists>
  </plate>
</config>
` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>${png ? `
 <Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>
 <Relationship Target="/Metadata/plate_1.png" Id="rel-4" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-middle"/>
 <Relationship Target="/Metadata/plate_1_small.png" Id="rel-5" Type="http://schemas.bambulab.com/package/2021/cover-thumbnail-small"/>` : ''}
</Relationships>
` },
  );
  return zip(files);
}

root.Pack = { md5, crc32, zip, gcode3mf, wrapGcode };
})(typeof window !== 'undefined' ? window : globalThis);
