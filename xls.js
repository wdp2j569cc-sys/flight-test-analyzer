// @ts-check
'use strict';
/* ---------- Excel 읽기 (외부 라이브러리 없이) ----------
 *  .xlsx · .xlsm : ZIP 안의 XML (브라우저 내장 DecompressionStream 으로 풂)
 *  .xls          : 복합 문서(OLE2) 안의 BIFF8(Excel 97–2003) · BIFF5/7(Excel 5–95) 레코드
 *  이름만 .xls   : 내용이 HTML 표이거나 CSV/TSV 글인 파일(사내 시스템이 흔히 이렇게 내보냄)도 알아봄
 * 시트마다 CSV 글(UTF-8)로 바꿔 기존 CSV 경로(열 지정·시간 맞춤·이어 붙이기)로 읽는다.
 * 날짜·시각 서식 칸은 'YYYY-MM-DD HH:MM:SS.ssss' 또는 'HH:MM:SS.ssss', [h]:mm 같은 경과 서식은 초(숫자)로 쓴다. */

const XL = {};
XL.isExcelName = n => /\.(xlsx|xlsm|xls)$/i.test(n);

/* ---------- 날짜·시각 서식 ---------- */
const XL_BUILTIN = { 14: 'm/d/yy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'm/d/yy h:mm',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0' };
for (const i of [27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58]) XL_BUILTIN[i] = 'yyyy-mm-dd';       // 한국어·일본어 Excel 기본 날짜 서식 번호
for (const i of [32, 33, 55, 56]) XL_BUILTIN[i] = 'h:mm:ss';
/* 서식 글 → null(숫자) | 'date' | 'time' | 'datetime' | 'elapsed' */
function xlFmtKind(code) {
  if (code === undefined || code === null) return null;
  const c = String(code).split(';')[0].replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[(?!h\]|hh\]|m\]|mm\]|s\]|ss\])[^\]]*\]/gi, '').replace(/_./g, '').replace(/\*./g, '');
  if (/\[(h|hh|m|mm|s|ss)\]/i.test(c)) return 'elapsed';
  if (!/[dmyhs]/i.test(c) || /^general$/i.test(c.trim())) return null;
  if (/[eE][+-]/.test(c) && !/[dyhs]/i.test(c)) return null;
  const hasDate = /[dy]/i.test(c) || /\bm{3,}/i.test(c) || (/m/i.test(c) && !/[hs]/i.test(c));
  const hasTime = /[hs]/i.test(c);
  return hasDate && hasTime ? 'datetime' : hasDate ? 'date' : 'time';
}
const pad = (n, w = 2) => String(n).padStart(w, '0');
/* Excel 날짜 수(1900 체계, 1904 체계) → 글 */
function xlDateText(v, kind, d1904) {
  if (!isFinite(v)) return '';
  if (kind === 'elapsed') return String(+(v * 86400).toFixed(4));
  const ser = v + (d1904 ? 1462 : 0);
  const totalMs = Math.round(ser * 86400 * 1e4) / 10;                 // 0.1 ms 까지
  let day = Math.floor(totalMs / 86400000), ms = totalMs - day * 86400000;
  if (ms >= 86400000 - 0.05) { day++; ms = 0; }
  const hh = Math.floor(ms / 3600000), mm = Math.floor(ms % 3600000 / 60000), ss = (ms % 60000) / 1000;
  const sTxt = ss.toFixed(4).replace(/\.?0+$/, '');
  const time = `${pad(hh)}:${pad(mm)}:${sTxt.indexOf('.') < 0 ? pad(sTxt) : (ss < 10 ? '0' : '') + sTxt}`;
  if (kind === 'time' || day === 0) return time;
  const dt = new Date(Date.UTC(1899, 11, 30) + day * 86400000);           // 1900 체계 기준점(1900-02-29 오류 포함)
  const date = `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
  return kind === 'date' ? date : `${date} ${time}`;
}

/* ---------- 공통: 시트 → CSV 글 ---------- */
function xlCsvCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? '1' : '0';
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function xlSheetToCsv(rows) {
  let last = rows.length - 1; while (last >= 0 && !(rows[last] && rows[last].some(x => x !== null && x !== undefined && x !== ''))) last--;
  const out = new Array(last + 1);
  for (let r = 0; r <= last; r++) { const row = rows[r] || []; let e = row.length - 1; while (e >= 0 && (row[e] === null || row[e] === undefined || row[e] === '')) e--; let s = ''; for (let c = 0; c <= e; c++) s += (c ? ',' : '') + xlCsvCell(row[c]); out[r] = s; }
  return out.join('\n') + '\n';
}
const xlColIdx = ref => { let n = 0; for (const ch of ref) { const c = ch.charCodeAt(0); if (c < 65 || c > 90) break; n = n * 26 + (c - 64); } return n - 1; };
const XML_ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const xmlText = s => s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : XML_ENT[e.toLowerCase()])
  .replace(/_x([0-9A-Fa-f]{4})_/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
const XML_RE = {};
const xmlAttr = (attrs, name) => { const m = attrs.match(XML_RE[name] || (XML_RE[name] = new RegExp('(?:^|\\s)' + name + '="([^"]*)"'))); return m ? (m[1].indexOf('&') < 0 && m[1].indexOf('_x') < 0 ? m[1] : xmlText(m[1])) : undefined; };

/* ---------- .xlsx ---------- */
async function xlUnzip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  let eocd = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('ZIP 끝 정보가 없습니다(파일이 잘렸거나 xlsx 가 아님)');
  const n = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const files = {}, dec = new TextDecoder('utf-8');
  for (let k = 0; k < n; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('ZIP 목록이 망가졌습니다');
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lho = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    files[name.replace(/^\//, '')] = { method, csize, lho };
    p += 46 + nl + el + cl;
  }
  return {
    has: name => !!files[name],
    names: () => Object.keys(files),
    async text(name) {
      const f = files[name]; if (!f) return null;
      if (dv.getUint32(f.lho, true) !== 0x04034b50) throw new Error('ZIP 항목이 망가졌습니다: ' + name);
      const off = f.lho + 30 + dv.getUint16(f.lho + 26, true) + dv.getUint16(f.lho + 28, true), raw = u8.subarray(off, off + f.csize);
      if (f.method === 0) return dec.decode(raw);
      if (f.method !== 8) throw new Error('지원하지 않는 압축 방식: ' + name);
      const out = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return dec.decode(out);
    },
  };
}
async function xlsxSheets(buf) {
  const z = await xlUnzip(buf);
  const wb = await z.text('xl/workbook.xml'); if (!wb) throw new Error('Excel 통합 문서(xl/workbook.xml)가 없습니다');
  if (/<fileVersion[^>]*appName="(?!xl)/.test(wb) && /\.xlsb/i.test(wb)) throw new Error('바이너리 통합 문서(.xlsb)는 지원하지 않습니다');
  const d1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(wb);
  const relsX = (await z.text('xl/_rels/workbook.xml.rels')) || '', rels = {};
  for (const m of relsX.matchAll(/<Relationship\b([^>]*)\/?>/g)) { const id = xmlAttr(m[1], 'Id'), t = xmlAttr(m[1], 'Target'); if (id && t) rels[id] = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, ''); }
  const sst = [];
  const ssX = await z.text('xl/sharedStrings.xml');
  if (ssX) for (const m of ssX.matchAll(/<si>([\s\S]*?)<\/si>/g)) { const body = m[1].replace(/<rPh\b[\s\S]*?<\/rPh>/g, ''); let s = ''; for (const t of body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) s += t[1]; sst.push(xmlText(s)); }
  const fmts = Object.assign({}, XL_BUILTIN), xfKind = [];
  const stX = await z.text('xl/styles.xml');
  if (stX) {
    for (const m of stX.matchAll(/<numFmt\b([^>]*)\/?>/g)) fmts[+xmlAttr(m[1], 'numFmtId')] = xmlAttr(m[1], 'formatCode');
    const cx = (stX.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/) || [''])[0];
    for (const m of cx.matchAll(/<xf\b([^>]*)\/?>/g)) xfKind.push(xlFmtKind(fmts[+(xmlAttr(m[1], 'numFmtId') || 0)]));
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = xmlAttr(m[1], 'name') || `Sheet${sheets.length + 1}`, rid = xmlAttr(m[1], 'r:id'), path = rels[rid];
    if (!path || !z.has(path) || /chartsheet/i.test(path)) continue;
    const x = await z.text(path), rows = [];
    let rAuto = 0;
    for (const rm of x.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rAttr = xmlAttr(rm[1], 'r'), ri = rAttr ? +rAttr - 1 : rAuto; rAuto = ri + 1;
      if (!rm[2]) continue;
      const row = rows[ri] = []; let cAuto = 0;
      for (const cm of rm[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const a = cm[1], ref = xmlAttr(a, 'r'), ci = ref ? xlColIdx(ref) : cAuto; cAuto = ci + 1;
        const t = xmlAttr(a, 't') || 'n', body = cm[2] || '';
        const vm = body.match(/<v>([\s\S]*?)<\/v>/), v = vm ? xmlText(vm[1]) : undefined;
        let val = null;
        if (t === 's') val = v === undefined ? null : sst[+v] ?? '';
        else if (t === 'inlineStr') { let s = ''; for (const tm of body.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) s += tm[1]; val = xmlText(s); }
        else if (t === 'str' || t === 'd') val = v ?? '';
        else if (t === 'b') val = v === '1';
        else if (t === 'e') val = null;
        else if (v !== undefined && v !== '') { const num = +v; const k = xfKind[+(xmlAttr(a, 's') || 0)]; val = k ? xlDateText(num, k, d1904) : num; }
        row[ci] = val;
      }
    }
    sheets.push({ name, rows });
  }
  return sheets;
}

/* ---------- .xls (OLE2 복합 문서 + BIFF) ---------- */
function cfbStream(buf, names) {
  const u8 = new Uint8Array(buf), dv = new DataView(buf);
  const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true);
  if (ss !== 512 && ss !== 4096) throw new Error('복합 문서 머리가 망가졌습니다');
  const nSec = Math.floor((u8.length - ss) / ss);
  const secOff = n => (n + 1) * ss;
  const fatSecs = [];
  for (let i = 0; i < 109; i++) { const s = dv.getUint32(76 + i * 4, true); if (s < 0xFFFFFFFA) fatSecs.push(s); }
  let dif = dv.getUint32(68, true), guard = 0;
  while (dif < 0xFFFFFFFA && guard++ < 100000) { const o = secOff(dif); for (let i = 0; i < ss / 4 - 1; i++) { const s = dv.getUint32(o + i * 4, true); if (s < 0xFFFFFFFA) fatSecs.push(s); } dif = dv.getUint32(o + ss - 4, true); }
  const fat = new Uint32Array(fatSecs.length * ss / 4);
  fatSecs.forEach((s, k) => { if (s >= nSec) return; const o = secOff(s); for (let i = 0; i < ss / 4; i++) fat[k * ss / 4 + i] = dv.getUint32(o + i * 4, true); });
  const chain = (start, tbl) => { const out = []; let s = start, g = 0; while (s < 0xFFFFFFFA && s < tbl.length && g++ < tbl.length + 1) { out.push(s); s = tbl[s]; } return out; };
  const readChain = (start, size) => { const secs = chain(start, fat), out = new Uint8Array(secs.length * ss); secs.forEach((s, k) => { if (s < nSec) out.set(u8.subarray(secOff(s), secOff(s) + ss), k * ss); }); return size === undefined ? out : out.subarray(0, size); };
  const dir = readChain(dv.getUint32(48, true)), ddv = new DataView(dir.buffer, dir.byteOffset, dir.byteLength), ents = [];
  for (let o = 0; o + 128 <= dir.length; o += 128) {
    const nl = ddv.getUint16(o + 64, true); if (!nl) { ents.push(null); continue; }
    let name = ''; for (let i = 0; i < nl / 2 - 1; i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
    ents.push({ name, type: dir[o + 66], start: ddv.getUint32(o + 116, true), size: ddv.getUint32(o + 120, true) });
  }
  const root = ents.find(e => e && e.type === 5); if (!root) throw new Error('복합 문서 목록이 망가졌습니다');
  const ent = ents.find(e => e && e.type === 2 && names.includes(e.name));
  if (!ent) return null;
  if (ent.size >= dv.getUint32(56, true)) return readChain(ent.start, ent.size);
  // 작은 스트림: 미니 FAT
  const ministream = readChain(root.start, root.size), mfRaw = readChain(dv.getUint32(60, true)), mdv = new DataView(mfRaw.buffer, mfRaw.byteOffset, mfRaw.byteLength);
  const mfat = new Uint32Array(mfRaw.length / 4); for (let i = 0; i < mfat.length; i++) mfat[i] = mdv.getUint32(i * 4, true);
  const secs = chain(ent.start, mfat), out = new Uint8Array(secs.length * mss);
  secs.forEach((s, k) => out.set(ministream.subarray(s * mss, s * mss + mss), k * mss));
  return out.subarray(0, ent.size);
}
const CP = { 949: 'euc-kr', 1361: 'euc-kr', 932: 'shift_jis', 936: 'gbk', 950: 'big5', 1250: 'windows-1250', 1251: 'windows-1251', 1252: 'windows-1252', 10000: 'macintosh', 65001: 'utf-8' };
function xlsSheets(buf) {
  const wbS = cfbStream(buf, ['Workbook', 'Book', 'WORKBOOK', 'BOOK']);
  if (!wbS) {
    const enc = cfbStream(buf, ['EncryptedPackage']); if (enc) throw new Error('암호가 걸린 Excel 파일입니다. Excel 에서 암호를 풀고 저장한 뒤 여세요.');
    throw new Error('Excel 통합 문서 스트림이 없습니다(Word 등 다른 복합 문서?)');
  }
  const dv = new DataView(wbS.buffer, wbS.byteOffset, wbS.byteLength), N = wbS.length;
  let biff = 8, d1904 = false, cp = 'windows-1252';
  const fmts = Object.assign({}, XL_BUILTIN), xfKind = [], bound = [], sst = [];
  const dec8 = (o, n) => new TextDecoder(cp).decode(wbS.subarray(o, o + n));
  const u16s = (o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(dv.getUint16(o + i * 2, true)); return s; };
  const latin1 = (o, n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(wbS[o + i]); return s; };
  // BIFF8 XLUnicodeString (cch 크기 cchBytes) → [글, 끝 위치]
  const ustr = (o, cchBytes) => { const cch = cchBytes === 1 ? wbS[o] : dv.getUint16(o, true); o += cchBytes;
    if (biff < 8) return [dec8(o, cch), o + cch];
    const fl = wbS[o++]; let rich = 0, ext = 0; if (fl & 8) { rich = dv.getUint16(o, true); o += 2; } if (fl & 4) { ext = dv.getUint32(o, true); o += 4; }
    const s = fl & 1 ? u16s(o, cch) : latin1(o, cch); o += cch * (fl & 1 ? 2 : 1); return [s, o + rich * 4 + ext]; };
  // 레코드 목록
  const recs = []; for (let p = 0; p + 4 <= N;) { const t = dv.getUint16(p, true), l = dv.getUint16(p + 2, true); recs.push([t, p + 4, l]); p += 4 + l; if (t === 0 && l === 0 && p > 8) break; }
  // 통합 문서 전체 정보 (첫 EOF 까지)
  let i = 0;
  for (; i < recs.length; i++) {
    const [t, o, l] = recs[i];
    if (t === 0x0809 || t === 0x0209 || t === 0x0409) { if (i === 0) biff = dv.getUint16(o, true) >= 0x0600 ? 8 : 5; continue; }
    if (t === 0x002F) throw new Error('암호가 걸린 Excel 파일입니다. Excel 에서 암호를 풀고 저장한 뒤 여세요.');
    if (t === 0x0042) { const c = dv.getUint16(o, true); cp = c === 1200 ? 'utf-16le' : CP[c] || cp; }
    else if (t === 0x0022) d1904 = dv.getUint16(o, true) === 1;
    else if (t === 0x041E) { const id = dv.getUint16(o, true); fmts[id] = biff >= 8 ? ustr(o + 2, 2)[0] : dec8(o + 3, wbS[o + 2]); }
    else if (t === 0x00E0) xfKind.push(dv.getUint16(o + 2, true));
    else if (t === 0x0085) { const pos = dv.getUint32(o, true), type = wbS[o + 5]; const nm = biff >= 8 ? ustr(o + 6, 1)[0] : dec8(o + 7, wbS[o + 6]); if (type === 0) bound.push({ pos, name: nm }); }
    else if (t === 0x00FC) {                     // SST + CONTINUE: 글자가 레코드 경계에서 나뉘면 새 레코드 첫 바이트가 압축 여부
      const segs = [[o, l]]; let j = i + 1; while (j < recs.length && recs[j][0] === 0x003C) { segs.push([recs[j][1], recs[j][2]]); j++; }
      let sg = 0, p = o + 8, end = o + l; const total = dv.getUint32(o + 4, true);
      const need = () => { if (p >= end && sg + 1 < segs.length) { sg++; p = segs[sg][0]; end = p + segs[sg][1]; } };
      const rd8 = () => { need(); return wbS[p++]; }, rd16 = () => { const a = rd8(); return a | (rd8() << 8); }, rd32 = () => (rd16() | (rd16() << 16)) >>> 0;
      const skip = n => { while (n > 0) { need(); const k = Math.min(n, end - p); if (k <= 0) break; p += k; n -= k; } };
      const rdStr = (cch, fl) => {      // 글자 cch 개 (CONTINUE 경계에서 1바이트 · 2바이트 꼴이 바뀔 수 있음) — 0.90.9 에서 떼어 냄 (깊이)
        let s = '', left = cch;
        while (left > 0) {
          if (p >= end) { if (sg + 1 >= segs.length) break; sg++; p = segs[sg][0]; end = p + segs[sg][1]; fl = (fl & ~1) | (wbS[p++] & 1); }
          const wide = fl & 1, can = Math.min(left, Math.floor((end - p) / (wide ? 2 : 1)));
          s += wide ? u16s(p, can) : latin1(p, can); p += can * (wide ? 2 : 1); left -= can;
          if (can === 0 && p < end) break;
        }
        return s;
      };
      const more = () => p < end || sg + 1 < segs.length;      // p · end · sg 는 rd · skip · rdStr 가 옮김
      for (let k = 0; k < total && more(); k++) {
        const cch = rd16(), fl = rd8(); let rich = 0, ext = 0; if (fl & 8) rich = rd16(); if (fl & 4) ext = rd32();
        const s = rdStr(cch, fl);
        skip(rich * 4 + ext); sst.push(s);
      }
      i = j - 1;
    } else if (t === 0x000A) break;
  }
  const kindOf = ix => { const f = xfKind[ix]; return f === undefined ? null : xlFmtKind(fmts[f]); };
  const rk = v => { let x; if (v & 2) x = v >> 2; else { const b = new DataView(new ArrayBuffer(8)); b.setUint32(4, v & 0xFFFFFFFC, true); x = b.getFloat64(0, true); } return v & 1 ? x / 100 : x; };
  const numVal = (x, ix) => { const k = kindOf(ix); return k ? xlDateText(x, k, d1904) : x; };
  const byPos = new Map(recs.map((r, k) => [r[1] - 4, k]));
  const sheets = [];
  for (const b of bound) {
    let k = byPos.get(b.pos); if (k === undefined) continue;
    const rows = []; const put = (r, c, v) => { (rows[r] || (rows[r] = []))[c] = v; };
    let pend = null;
    for (k = k + 1; k < recs.length; k++) {
      const [t, o, l] = recs[k];
      if (t === 0x000A) break;
      if (l < 6 && t !== 0x0207) continue;
      const r = dv.getUint16(o, true), c = dv.getUint16(o + 2, true), ix = dv.getUint16(o + 4, true);
      if (t === 0x0203) put(r, c, numVal(dv.getFloat64(o + 6, true), ix));
      else if (t === 0x027E || t === 0x007E) put(r, c, numVal(rk(dv.getUint32(o + 6, true)), ix));
      else if (t === 0x00BD) { const n = (l - 6) / 6; for (let q = 0; q < n; q++) put(r, c + q, numVal(rk(dv.getUint32(o + 6 + q * 6, true)), dv.getUint16(o + 4 + q * 6, true))); }
      else if (t === 0x00FD) put(r, c, sst[dv.getUint32(o + 6, true)] ?? '');
      else if (t === 0x0204 || t === 0x00D6) put(r, c, biff >= 8 ? ustr(o + 6, 2)[0] : dec8(o + 8, dv.getUint16(o + 6, true)));
      else if (t === 0x0205) { if (!wbS[o + 7]) put(r, c, !!wbS[o + 6]); }
      else if (t === 0x0006 || t === 0x0406 || t === 0x0206) {
        if (dv.getUint16(o + 12, true) === 0xFFFF) { const ty = wbS[o + 6]; if (ty === 0) pend = [r, c]; else if (ty === 1) put(r, c, !!wbS[o + 8]); else if (ty === 3) put(r, c, ''); }
        else put(r, c, numVal(dv.getFloat64(o + 6, true), ix));
      } else if (t === 0x0207 && pend) { put(pend[0], pend[1], biff >= 8 ? ustr(o, 2)[0] : dec8(o + 2, dv.getUint16(o, true))); pend = null; }
    }
    sheets.push({ name: b.name, rows });
  }
  return sheets;
}

/* ---------- 이름만 .xls 인 HTML 표 ---------- */
function htmlSheets(text) {
  const doc = new DOMParser().parseFromString(text, 'text/html');
  return [...doc.querySelectorAll('table')].map((tb, k) => ({ name: `표${k + 1}`, rows: [...tb.rows].map(tr => [...tr.cells].map(td => { const s = td.textContent.replace(/\s+/g, ' ').trim(); return s; })) }));
}
function decodeText(u8) {
  let t = new TextDecoder('utf-8').decode(u8);
  if (t.includes('�')) { const m = t.slice(0, 2048).match(/charset=["']?([\w-]+)/i); try { t = new TextDecoder(m ? m[1] : 'euc-kr').decode(u8); } catch (e) { t = new TextDecoder('euc-kr').decode(u8); } }
  return t.replace(/^\uFEFF/, '');
}

/* ---------- 입구 ---------- */
/* 파일 → { sheets: [{name, rows}], kind } 또는 { text: true } (그냥 CSV/TSV 글) */
async function xlRead(file) {
  const buf = await file.arrayBuffer(), u8 = new Uint8Array(buf);
  if (u8.length >= 8 && u8[0] === 0xD0 && u8[1] === 0xCF && u8[2] === 0x11 && u8[3] === 0xE0) return { kind: 'xls', sheets: xlsSheets(buf) };
  if (u8.length >= 4 && u8[0] === 0x50 && u8[1] === 0x4B) return { kind: 'xlsx', sheets: await xlsxSheets(buf) };
  if (u8.length >= 8 && u8[0] === 0x09 && u8[1] === 0x08) throw new Error('아주 오래된 Excel(2.x~4.x) 형식입니다. Excel 에서 다시 저장하세요.');
  const head = decodeText(u8.subarray(0, Math.min(u8.length, 4096))).trimStart().toLowerCase();
  if (head.startsWith('<') && /<table/i.test(decodeText(u8))) return { kind: 'html', sheets: htmlSheets(decodeText(u8)) };
  if (head.startsWith('<?xml') && /urn:schemas-microsoft-com:office:spreadsheet/.test(head)) throw new Error('Excel 2003 XML 형식은 지원하지 않습니다. xlsx 로 저장하세요.');
  return { kind: 'text', text: true };
}
/* 자료 파일: 시트마다 CSV Blob */
async function excelToFiles(file) {
  const r = await xlRead(file);
  if (r.text) return [{ name: file.name, blob: file, text: true }];
  const out = [];
  for (const sh of r.sheets) {
    const csv = xlSheetToCsv(sh.rows);
    if (!csv.trim()) continue;
    out.push({ name: r.sheets.length > 1 || r.kind === 'html' ? `${file.name} [${sh.name}]` : file.name, blob: new Blob([csv], { type: 'text/csv' }), sheet: sh.name, kind: r.kind });
  }
  if (!out.length) throw new Error(`${file.name}: 자료가 있는 시트가 없습니다`);
  return out;
}
/* ICD: 시트마다 표 {name, cols, rows(객체)} — 첫 번째 빈칸 아닌 줄이 열 이름 */
async function excelTables(file) {
  const r = await xlRead(file);
  if (r.text) return null;
  const out = [];
  for (const sh of r.sheets) {
    const rows = sh.rows.filter(x => x && x.some(v => v !== null && v !== undefined && v !== ''));
    if (rows.length < 1) continue;
    const head = rows[0].map((h, i) => (h === null || h === undefined || h === '' ? `col${i + 1}` : String(h).trim()));
    const data = rows.slice(1).map(x => Object.fromEntries(head.map((h, i) => [h, x[i] === undefined || x[i] === null ? '' : x[i]])));
    out.push({ name: sh.name, file: file.name, cols: head, rows: data.length, get: () => data, sample: data.slice(0, 20), raw: rows });
  }
  return out;
}
