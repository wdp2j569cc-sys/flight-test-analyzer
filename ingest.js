'use strict';
/* 자료 읽기: CSV · 파일 지문 · 시간 열 · 신호 추출 · 공통 시간축 · 위치 채우기 · 조종방식 구간 · 자동 시간 열 (v0.58, app.js 에서 떼어 냄 — index.html 에서 app.js 다음, 이 순서대로 읽음) */
/* ---------- CSV ---------- */
function splitQuoted(line, d) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === d) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur); return out;
}
/* 큰 파일 대응: 열 때는 앞부분(2 MB)만 읽어 열 이름·미리보기를 만들고, 분석할 때 필요한 열만 파일 전체를 조각(16 MB)으로 읽음 */
const HEAD_BYTES = 2 << 20, CHUNK = 16 << 20;
async function parseFile(F) {
  const buf = await F.blob.slice(0, HEAD_BYTES).arrayBuffer();
  let text = new TextDecoder(F.enc).decode(buf);
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const lines = text.split(/\r?\n/);
  const whole = F.blob.size <= HEAD_BYTES;
  if (!whole) lines.pop();                                   // 잘린 마지막 줄
  const hi = Math.max(0, (S.cfg.headerRow | 0) - 1), hl = lines[hi] || '';
  const delim = [',', ';', '\t'].map(d => [d, hl.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  F.delim = delim; F.split = l => (l.indexOf('"') < 0 ? l.split(delim) : splitQuoted(l, delim));
  F.commaDec = delim !== ',' && lines.slice(hi + 1, hi + 200).some(l => /(^|[;\t])\s*-?\d+,\d+\s*($|[;\t])/.test(l));
  const seen = {};
  F.headers = F.split(hl).map((h, i) => {
    let n = h.trim() || `col${i + 1}`;
    if (seen[n]) n = `${n} #${++seen[n]}`; else seen[n] = 1;
    return n;
  });
  F.start = hi + 1 + (S.cfg.skipRows | 0);
  F.sample = [];
  let cnt = 0, chars = 0;
  for (let i = F.start; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    cnt++; chars += lines[i].length + 1;
    if (F.sample.length < 5000) F.sample.push(F.split(lines[i]));
  }
  F.rowCount = whole ? cnt : null;
  F.rowsEst = whole || !cnt ? cnt : Math.round(F.blob.size / (chars / cnt));
  F.cache = {}; F._tc = null;
}
class Grow {
  constructor(T) { this.T = T; this.a = new T(1 << 14); this.n = 0; }
  push(x) { if (this.n === this.a.length) { const b = new this.T(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = x; }
  done() { return this.a.slice(0, this.n); }
}
/* 파일을 훑어 여러 (값 열, 시간 열) 쌍의 샘플을 뽑음. 시간 열마다 자정 넘김을 이어 붙임
 * 큰 파일은 줄 경계로 나눠 여러 Web Worker 가 동시에 읽고(CPU 코어 수만큼), 파일 지문(SHA-256)도 따로 동시에 계산.
 * 나눈 조각마다 자정 넘김·글자 상태값 번호를 따로 매긴 뒤, 여기서 순서대로 이어 붙여 한 번에 읽은 것과 같게 맞춤 */
const PAR_MIN = 8 << 20;              // 이보다 작은 파일은 그냥 한 번에 (Worker 를 띄우는 시간이 더 큼)
function readRangeSrc() {             // Worker 와 화면 쪽이 같이 쓰는 읽기 함수 (문자열로 Worker 에 넘김 → 바깥 변수 쓰지 않음)
  return `const NUM_RE = ${NUM_RE};\n` + [Grow, splitQuoted, fastNum, clockSec, parseTimeU, numU, pickCols, readRange].map(fn => fn.toString()).join('\n');
}
/* 필요한 열만 잘라냄 (열이 수백 개인 파일에서 줄 전체를 나누지 않음) */
function pickCols(l, d, idx, out) {
  if (l.indexOf('"') >= 0) { const r = splitQuoted(l, d); for (let k = 0; k < idx.length; k++) out[k] = r[idx[k]]; return; }
  let col = 0, pos = 0, k = 0;
  while (k < idx.length) {
    const e = l.indexOf(d, pos);
    if (col === idx[k]) { out[k++] = e < 0 ? l.slice(pos) : l.slice(pos, e); while (k < idx.length && idx[k] === col) { out[k] = out[k - 1]; k++; } }
    if (e < 0) { while (k < idx.length) out[k++] = undefined; break; }
    pos = e + d.length; col++;
  }
}
/* blob 의 [s, e) 바이트(줄 시작 ~ 줄 시작)를 읽음. skip = 앞에서 건너뛸 줄 수(머리글) */
async function readRange(blob, s, e, o, prog) {
  const P = o.pairs, tcis = o.tcis, tk = P.map(p => tcis.indexOf(p.tci));
  const cols = [...new Set([...tcis, ...P.map(p => p.ci)])].sort((a, b) => a - b), at = c => cols.indexOf(c);
  const tPos = tcis.map(at), vPos = P.map(p => at(p.ci)), cell = new Array(cols.length);
  const tst = tcis.map(() => ({ add: 0, prev: NaN, first: NaN, firstClock: false })), tv = new Float64Array(tcis.length);
  const out = P.map(() => ({ t: new Grow(Float64Array), v: new Grow(Float64Array), missT: 0, cpos: null, lab: [], ids: {} }));
  const dec = new TextDecoder(o.enc), CH = 16 << 20;
  let rest = '', line = 0, rows = 0;
  const doLine = l => {
    if (line++ < o.skip) return;
    if (l.charCodeAt(l.length - 1) === 13) l = l.slice(0, -1);
    if (!l || !l.trim()) return;
    rows++;
    pickCols(l, o.delim, cols, cell);
    for (let k = 0; k < tcis.length; k++) {
      const rawT = cell[tPos[k]]; let v = parseTimeU(rawT, o.tUnit);
      if (!Number.isNaN(v)) {
        const st = tst[k];
        if (Number.isNaN(st.first)) { st.first = v; st.firstClock = /^\s*"?\d{1,2}:\d{2}/.test(rawT || ''); }
        else if (v + st.add < st.prev - 43200 && /^\s*"?\d{1,2}:\d{2}/.test(rawT || '')) st.add += 86400;
        v += st.add; st.prev = v;
      }
      tv[k] = v;
    }
    for (let p = 0; p < P.length; p++) {
      const raw = cell[vPos[p]]; if (raw === undefined) continue;
      const q = out[p];
      let v = P[p].tt ? parseTimeU(raw, o.tUnit) : numU(raw, o.commaDec);       // tt: 같은 행의 다른 시간 열 (시간 열 맞춤용)
      let code = null;
      if (Number.isNaN(v)) {
        if (!P[p].disc) continue;
        const sv = raw.trim().replace(/"/g, ''); if (!sv) continue;
        const u = sv.toUpperCase();
        if (/^0X[0-9A-F]+$/.test(u)) v = parseInt(u, 16);                   // 0x52 처럼 16진으로 기록된 상태값
        else if (/^(TRUE|ON|GND|GROUND|ON[ _]?GROUND|WOW|WEIGHT[ _]?ON[ _]?WHEELS?|접지|지상|T|Y|YES)$/.test(u)) v = 1; else if (/^(FALSE|OFF|AIR|AIRBORNE|IN[ _]?AIR|FLIGHT|공중|비행|F|N|NO)$/.test(u)) v = 0;
        else { if (!(sv in q.ids)) { q.ids[sv] = q.lab.length; q.lab.push(sv); } code = q.ids[sv]; v = code; }
      }
      const t = tv[tk[p]];
      if (Number.isNaN(t) || t === Infinity || t === -Infinity) { q.missT++; continue; }
      if (code !== null) (q.cpos || (q.cpos = new Grow(Uint32Array))).push(q.t.n);
      q.t.push(t); q.v.push(v);
    }
  };
  for (let pos = s; pos < e; pos += CH) {
    const last = pos + CH >= e;
    let txt = rest + dec.decode(new Uint8Array(await blob.slice(pos, Math.min(e, pos + CH)).arrayBuffer()), { stream: !last });
    if (pos === 0 && txt.charCodeAt(0) === 0xFEFF) txt = txt.slice(1);
    const ls = txt.split('\n');
    rest = last ? '' : ls.pop();
    for (let i = 0; i < ls.length; i++) doLine(ls[i]);
    if (prog) await prog(Math.min(1, (pos + CH - s) / Math.max(1, e - s)));
  }
  return { rows, tc: tst.map(x => ({ first: x.first, firstClock: x.firstClock, lastEff: x.prev })),
    pairs: out.map(q => ({ t: q.t.done(), v: q.v.done(), missT: q.missT, lab: q.lab, cpos: q.cpos ? q.cpos.done() : null })) };
}
/* 줄 경계로 나눔: 대략 같은 크기 n 조각의 시작 바이트 */
async function lineCuts(blob, n) {
  const size = blob.size, cuts = [0];
  for (let k = 1; k < n; k++) {
    let p = Math.floor(size * k / n); if (p <= cuts[cuts.length - 1]) continue;
    for (let tries = 0; tries < 64 && p < size; tries++) {
      const b = new Uint8Array(await blob.slice(p, p + 65536).arrayBuffer()), i = b.indexOf(10);
      if (i >= 0) { p += i + 1; break; } p += b.length;
    }
    if (p < size && p > cuts[cuts.length - 1]) cuts.push(p);
  }
  cuts.push(size); return cuts;
}
let WORKER_URL = null;
function workerUrl() {
  if (!WORKER_URL) WORKER_URL = URL.createObjectURL(new Blob([`'use strict';\n${readRangeSrc()}\n${Sha256.toString()}
self.onmessage = async ev => { const m = ev.data;
  try {
    if (m.hash) { const h = new Sha256(), CH = 16 << 20; for (let p = 0; p < m.blob.size; p += CH) h.update(new Uint8Array(await m.blob.slice(p, p + CH).arrayBuffer())); self.postMessage({ hash: h.hex() }); return; }
    let lastP = 0; const r = await readRange(m.blob, m.s, m.e, m.o, x => { if (x - lastP > 0.05) { lastP = x; self.postMessage({ prog: x }); } });
    const tr = []; for (const p of r.pairs) { tr.push(p.t.buffer, p.v.buffer); if (p.cpos) tr.push(p.cpos.buffer); }
    self.postMessage({ r }, tr);
  } catch (e) { self.postMessage({ err: String(e && e.message || e) }); } };`], { type: 'text/javascript' }));
  return WORKER_URL;
}
function runWorker(msgData, onProg) {
  return new Promise((res, rej) => {
    let w; try { w = new Worker(workerUrl()); } catch (e) { rej(e); return; }
    w.onmessage = ev => { const d = ev.data; if (d.prog !== undefined) { if (onProg) onProg(d.prog); return; } w.terminate(); if (d.err) rej(new Error(d.err)); else res(d); };
    w.onerror = e => { w.terminate(); rej(new Error(e.message || 'Worker 오류')); };
    w.postMessage(msgData);
  });
}
const nWorkers = () => Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
async function extractPairs(F, pairs, prog) {
  const tcis = [...new Set(pairs.map(p => p.tci))];
  const o = { pairs, tcis, enc: F.enc, delim: F.delim || ',', commaDec: !!F.commaDec, tUnit: S.cfg.tUnit, skip: F.start };
  const size = F.blob.size, par = typeof Worker === 'function' && size >= PAR_MIN && !/^utf-16/i.test(F.enc) && !S.noWorkers;
  let parts = null, hashP = null;
  if (par) {
    try {
      const cuts = await lineCuts(F.blob, Math.min(nWorkers(), Math.ceil(size / (4 << 20)))), pr = new Array(cuts.length - 1).fill(0);
      hashP = F.sha256 ? null : runWorker({ hash: 1, blob: F.blob }).then(d => d.hash, () => null);
      const tick = () => prog(pr.reduce((a, x, i) => a + x * (cuts[i + 1] - cuts[i]), 0) / size);
      parts = (await Promise.all(cuts.slice(0, -1).map((c, i) => runWorker({ blob: F.blob, s: c, e: cuts[i + 1], o: Object.assign({}, o, { skip: i ? 0 : o.skip }) }, x => { pr[i] = x; tick(); })))).map(d => d.r);
      S.readMode = `동시 읽기 ${parts.length}개`;
    } catch (e) { console.warn('Worker 로 읽기 실패 → 한 번에 읽음', e); parts = null; }
  }
  if (!parts) {
    const hash = F.sha256 ? null : new Sha256();
    const blob = hash ? { slice: (a, b) => { const sl = F.blob.slice(a, b); return { arrayBuffer: async () => { const ab = await sl.arrayBuffer(); hash.update(new Uint8Array(ab)); return ab; } }; } } : F.blob;
    parts = [await readRange(blob, 0, size, o, async x => { prog(x); await new Promise(r => { setTimeout(r, 0); }); })];
    if (hash) F.sha256 = hash.hex();
    S.readMode = '한 번에 읽기';
  }
  // 이어 붙이기: 시간 열마다 조각 사이 자정 넘김(누적 +86400), 글자 상태값 번호(처음 나온 순서대로 1000, 1001, …)
  const A = tcis.map(() => 0), prev = tcis.map(() => NaN), tk = pairs.map(p => tcis.indexOf(p.tci));
  const codes = pairs.map(() => ({ map: {}, labels: {}, next: 1 }));
  for (const r of parts) {
    const add = tcis.map((_, k) => {
      const c = r.tc[k];
      if (!Number.isNaN(c.first)) { if (!Number.isNaN(prev[k]) && c.first + A[k] < prev[k] - 43200 && c.firstClock) A[k] += 86400; prev[k] = c.lastEff + A[k]; }
      return A[k];
    });
    r.pairs.forEach((q, p) => {
      const a = add[tk[p]]; if (a) for (let i = 0; i < q.t.length; i++) q.t[i] += a;
      if (q.cpos) { const C = codes[p], g = q.lab.map(sv => { if (!(sv in C.map)) { C.map[sv] = 1000 + C.next++; C.labels[C.map[sv]] = sv; } return C.map[sv]; }); for (const i of q.cpos) q.v[i] = g[q.v[i]]; }
    });
  }
  const cat = arrs => { if (arrs.length === 1) return arrs[0]; const n = arrs.reduce((a, x) => a + x.length, 0), out = new Float64Array(n); let o2 = 0; for (const x of arrs) { out.set(x, o2); o2 += x.length; } return out; };
  pairs.forEach((p, k) => { F.cache[p.key] = { t: cat(parts.map(r => r.pairs[k].t)), v: cat(parts.map(r => r.pairs[k].v)), missT: parts.reduce((a, r) => a + r.pairs[k].missT, 0), labels: codes[k].labels }; });
  F.rowCount = parts.reduce((a, r) => a + r.rows, 0);
  if (hashP) F.sha256 = await hashP;
}
/* ---------- SHA-256 (파일 지문: 같은 파일인지 확인. 조각 단위로 계산) ---------- */
class Sha256 {
  constructor() {
    this.h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
    this.buf = new Uint8Array(64); this.bl = 0; this.len = 0; this.w = new Uint32Array(64);
  }
  static K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  block(d, o) {
    const w = this.w, K = Sha256.K, h = this.h;
    for (let i = 0; i < 16; i++) w[i] = (d[o + 4 * i] << 24) | (d[o + 4 * i + 1] << 16) | (d[o + 4 * i + 2] << 8) | d[o + 4 * i + 3];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3), s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let A = h[0], B = h[1], C = h[2], D = h[3], E = h[4], F = h[5], G = h[6], H = h[7];
    for (let i = 0; i < 64; i++) {
      const S1 = ((E >>> 6) | (E << 26)) ^ ((E >>> 11) | (E << 21)) ^ ((E >>> 25) | (E << 7)), ch = (E & F) ^ (~E & G);
      const t1 = (H + S1 + ch + K[i] + w[i]) | 0;
      const S0 = ((A >>> 2) | (A << 30)) ^ ((A >>> 13) | (A << 19)) ^ ((A >>> 22) | (A << 10)), mj = (A & B) ^ (A & C) ^ (B & C);
      const t2 = (S0 + mj) | 0;
      H = G; G = F; F = E; E = (D + t1) | 0; D = C; C = B; B = A; A = (t1 + t2) | 0;
    }
    h[0] += A; h[1] += B; h[2] += C; h[3] += D; h[4] += E; h[5] += F; h[6] += G; h[7] += H;
  }
  update(d) {
    let i = 0; this.len += d.length;
    if (this.bl) { while (this.bl < 64 && i < d.length) this.buf[this.bl++] = d[i++]; if (this.bl === 64) { this.block(this.buf, 0); this.bl = 0; } }
    for (; i + 64 <= d.length; i += 64) this.block(d, i);
    while (i < d.length) this.buf[this.bl++] = d[i++];
    return this;
  }
  hex() {
    const bits = this.len * 8, pad = new Uint8Array(((this.bl + 9 + 63) >> 6) * 64 - this.bl);
    pad[0] = 0x80;
    const dv = new DataView(pad.buffer); dv.setUint32(pad.length - 8, Math.floor(bits / 2 ** 32)); dv.setUint32(pad.length - 4, bits >>> 0);
    this.update(pad);
    return Array.from(this.h, x => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
}


/* ---------- 한 파일 안 시간 열 맞춤 ----------
 * 신호마다 다른 시간 열을 쓰면(예: GPS_TIME = GPS 주 초·ms, TIME = 시각) 기본 시간 열 기준으로 바꿈.
 * 같은 행에 둘 다 있으면: 배율(1·1000·10⁶) + 차이의 중앙값. 같은 행이 없으면: 하루 단위로만 맞춤. */
function tShift(F, tci) { return (F.tshift && F.tshift[tci]) || { k: 1, off: 0 }; }
function alignTimeCols(F, rel) {
  F.tshift = {};
  const notes = [], st = {};
  for (const [key, c] of Object.entries(F.cache)) { const [, tc, kd] = key.split('|'); if (kd !== '2' && c.t.length) st[tc] = Math.min(st[tc] ?? Infinity, c.t[0]); }
  for (const { ci, tci } of rel) {
    const c = F.cache[pairKey(ci, tci, 'tt')], n = c ? c.t.length : 0;
    let k = 1, off = NaN, how = '같은 행';
    if (n >= 2 && c.t[n - 1] - c.t[0] >= 1) {
      const s = (c.v[n - 1] - c.v[0]) / (c.t[n - 1] - c.t[0]);
      k = [1, 1e-3, 1e-6, 1e3, 1e6].find(x => Math.abs(s * x - 1) < 0.02);
      if (k) { const d = [], step = Math.max(1, Math.floor(n / 5000)); for (let i = 0; i < n; i += step) d.push(c.t[i] - k * c.v[i]); d.sort((a, b) => a - b); off = d[d.length >> 1]; }
    }
    if (!isFinite(off)) {                    // 같은 행이 없거나 관계를 모름 → 시작 시각 차이를 하루 단위로
      k = 1; how = '하루 단위'; const d = (st[tci] ?? NaN) - (st[ci] ?? NaN);
      off = isFinite(d) && Math.abs(d) >= 43200 ? Math.round(d / 86400) * 86400 : 0;
    }
    if (k === 1 && Math.abs(off) < 1e-6) continue;
    F.tshift[ci] = { k, off };
    notes.push(`${F.headers[ci]}${k !== 1 ? ` ×${k}` : ''} ${off >= 0 ? '+' : '−'}${fmtSec(Math.abs(off))} → ${F.headers[tci]} 기준(${how})`);
  }
  return notes;
}
function fmtSec(x) { return x >= 86400 ? `${Math.floor(x / 86400)}일 ${hms(x % 86400, 3)}` : x >= 60 ? hms(x, 3) : `${+x.toFixed(3)} s`; }

/* ---------- 신호 추출 ---------- */
const pairKey = (ci, tci, kind) => `${ci}|${tci}|${kind === 'disc' ? 1 : kind === 'tt' ? 2 : 0}`;
const HIGH_PREC = new Set(['lat', 'lon', 'time2']);
function buildSignal(Ms, { ci, tci, kind, label, unit, key, conv = null }) {      // 열 계획 하나(p)를 통째로 받음 (v0.82.16)
  const pk = pairKey(ci, tci, kind), labels = {};
  const parts = Ms.map(F => ({ F, c: F.cache[pk] })).filter(x => x.c);
  let tot = 0, missT = 0;
  for (const x of parts) { tot += x.c.t.length; missT += x.c.missT; Object.assign(labels, x.c.labels); }
  let t = new Float64Array(tot), v = new Float64Array(tot), o = 0;
  for (const { F, c } of parts) {           // 파일별 시각 보정 + 자정 맞춤 후 이어 붙임
    const sh = tShift(F, tci), off = sh.off + (F.toff || 0) + (F.dayShift || 0) + (F.dayBase || 0), k = sh.k;
    for (let i = 0; i < c.t.length; i++) { t[o] = c.t[i] * k + off; v[o++] = c.v[i]; }
    if (c.t.length) { let a = Infinity, b = -Infinity; for (const x of c.t) { if (x < a) a = x; if (x > b) b = x; } a = a * k + off; b = b * k + off; F.range = F.range ? [Math.min(F.range[0], a), Math.max(F.range[1], b)] : [a, b]; }
  }
  if (conv) { const [a, b] = conv.k; for (let i = 0; i < v.length; i++) v[i] = v[i] * a + b; }   // CSV 단위 → 기준 단위
  let mdt0 = NaN;
  if (S.cfg.dedupe && t.length) {
    { const d = []; const st = Math.max(1, Math.floor(t.length / 20000)); for (let i = st; i < t.length; i += st) { const x = t[i] - t[i - 1]; if (x > 0) d.push(x); } d.sort((a, b) => a - b); mdt0 = d.length ? d[d.length >> 1] : NaN; }
    const keep = [0]; for (let i = 1; i < v.length; i++) if (v[i] !== v[i - 1] || (i + 1 < v.length && v[i] !== v[i + 1]) || i === v.length - 1) keep.push(i);
    t = Float64Array.from(keep, i => t[i]); v = Float64Array.from(keep, i => v[i]);
  }
  let back = 0, dup = 0;
  for (let i = 1; i < t.length; i++) { if (t[i] < t[i - 1]) back++; else if (t[i] === t[i - 1]) dup++; }
  if (back) { const idx = Array.from(t, (_, i) => i).sort((a, b) => t[a] - t[b]); t = Float64Array.from(idx, i => t[i]); v = Float64Array.from(idx, i => v[i]); }
  // 메모리 절약: 위경도·큰 값이 아니면 4바이트로
  let mx = 0; for (let i = 0; i < v.length; i += 97) mx = Math.max(mx, Math.abs(v[i]) || 0);
  if (!HIGH_PREC.has(key) && mx < 1e5) v = Float32Array.from(v);
  const dts = [];
  let maxGap = 0;
  const st = Math.max(1, Math.floor(t.length / 20000));
  for (let i = 1; i < t.length; i++) { const d = t[i] - t[i - 1]; if (d > maxGap) maxGap = d; if (i % st === 0 && d > 0) dts.push(d); }
  dts.sort((a, b) => a - b);
  const mdt = isFinite(mdt0) ? mdt0 : dts.length ? dts[dts.length >> 1] : NaN;
  const F0 = Ms[0], off0 = F0.toff || 0;
  return { t, v, kind, label, unit, labels, n: t.length, mdt, hz: 1 / mdt, maxGap, missT, back, dup, deduped: !!S.cfg.dedupe,
    col: `${groupName(F0)}: ${F0.headers[ci]}` + (conv ? ` (${conv.from}→${unit})` : ''), tcol: F0.headers[tci] + (off0 ? ` (${off0 > 0 ? '+' : ''}${off0} s)` : ''), file: F0.name };
}
/* ---------- 공통 시간축 ---------- */
function resample(sig, G, gridDt, Type = Float64Array) {
  const out = new Type(G.length).fill(NaN);
  const T = sig.t, V = sig.v, n = T.length;
  if (!n) return out;
  const gap = S.cfg.maxGap > 0 ? S.cfg.maxGap : Math.max(5 * (sig.mdt || 0), 2 * gridDt);
  let j = 0;
  for (let i = 0; i < G.length; i++) {
    const g = G[i];
    if (g < T[0]) continue;
    while (j < n - 1 && T[j + 1] <= g) j++;
    if (sig.kind === 'disc') {           // 직전값 유지 (자료가 끊긴 긴 공백은 유지하지 않음)
      // 다음 샘플까지 60초 이하(짧은 끊김)는 끝까지 유지, 그보다 긴 공백(다른 파일·장시간 끊김)은 신호 주기의 5배까지만
      if (j < n - 1 ? (T[j + 1] - T[j] <= Math.max(gap, 60) || sig.deduped || g - T[j] <= gap) : g - T[j] <= Math.max(gap, 10)) out[i] = V[j];
      continue;
    }
    if (j === n - 1) { if (g - T[j] <= gridDt * 0.5) out[i] = V[j]; continue; }
    const t0 = T[j], t1 = T[j + 1];
    if (t1 - t0 > gap && !(sig.deduped && V[j] === V[j + 1])) continue;
    out[i] = V[j] + (V[j + 1] - V[j]) * (g - t0) / (t1 - t0);
  }
  return out;
}
const GRID_MAX = 1.5e6;   // 공통 시간축 최대 점 수 (12시간 시험이면 약 34 Hz)
function buildGrid() {
  S._cumKm = null;                  // 거리 위 축 캐시 (자료가 바뀌면 다시, cumKmOf)
  let ts = Infinity, te = -Infinity;
  for (const s of Object.values(S.sig)) if (s.n) { ts = Math.min(ts, s.t[0]); te = Math.max(te, s.t[s.n - 1]); }
  if (!isFinite(ts)) throw new Error('유효한 (시간, 값) 샘플이 없습니다. 시간 열 형식을 확인하세요.');
  const dur = Math.max(te - ts, 1);
  if (dur > 3 * 86400) {
    const by = {}; for (const s of Object.values(S.sig)) if (s.n) by[s.tcol] = Math.min(by[s.tcol] ?? Infinity, s.t[0]);
    throw new Error(`자료 길이가 ${f(dur / 3600, 0)}시간입니다. 시간 열·시각 보정이 맞는지 확인하세요. (시간 열별 첫 값: ${Object.entries(by).map(([k, v]) => `${k} ${fmtSec(Math.abs(v))}`).join(', ')}. 서로 다른 시간 기준이면 항목 표에서 시간 열을 하나로 고르세요)`);
  }
  // 0 = 자동: 가장 빠른 신호 주기(최대 50 Hz), 단 긴 시험은 점 수 제한. 이착륙 시각은 원본 WOW 샘플로 따로 다듬음
  let hz = +S.cfg.gridHz;
  if (!(hz > 0)) {
    const mx = Math.max(...Object.values(S.sig).map(s => isFinite(s.hz) ? s.hz : 0));
    hz = Math.min(50, Math.max(1, Math.round(mx)) || 10, Math.max(1, Math.floor(GRID_MAX / dur)));
  }
  if (dur * hz > 3e6) hz = 3e6 / dur;
  const N = Math.floor(dur * hz + 1e-6) + 1;           // 부동소수 오차로 마지막 샘플을 잃지 않게
  const G = new Float64Array(N);
  for (let i = 0; i < N; i++) G[i] = ts + i / hz;
  const v = {};
  for (const [k, s] of Object.entries(S.sig)) v[k] = resample(s, G, 1 / hz, HIGH_PREC.has(k) || s.v instanceof Float64Array ? Float64Array : Float32Array);
  S.grid = { t: G, dt: 1 / hz, hz: +hz.toFixed(3), v, N };
  S.t0 = ts;
  fillTrack();
}
/* ---------- 성긴 위치 채우기 (v0.36) ----------
 * 위경도가 공통 시간축보다 성기면(0.5 s 이상 간격) 두 위치 사이를 직선 대신
 *   ① 속도 적분: 북·동 속도(gs_n·gs_e) 또는 GS × 방위(hdg) 를 적분한 모양에, 다음 위치에서 생긴 차이를 시간 비례로 나눠 맞춤
 *      → 위치 점은 그대로 지나고 그 사이는 실제 움직임(선회·가감속)을 따름
 *   ② 속도가 없거나 적분이 위치와 크게 다르면: 3차 에르미트 곡선(앞뒤 위치로 기울기)
 * 원본 위치 점·공백(보간 안 하는 긴 끊김)은 바꾸지 않음. 설정 posFill = 'off' 면 예전처럼 직선 */
const POS_FILL_MIN = 0.5;
function trackVel(V, N) {          // 공통 시간축 북·동 속도 [m/s] 와 출처
  if (V.gs_n && V.gs_e) return { vn: Float64Array.from(V.gs_n, x => x / 3.6), ve: Float64Array.from(V.gs_e, x => x / 3.6), src: 'ne' };
  const H = S.sig.hdg;
  if (V.gs && H && H.n) {             // 방위는 sin·cos 를 따로 보간 (359° → 1° 를 180° 로 잇지 않게)
    const r = Math.PI / 180, rs = fn => resample(Object.assign({}, H, { v: Float64Array.from(H.v, x => fn(x * r)) }), S.grid.t, S.grid.dt);
    const cs = rs(Math.cos), sn = rs(Math.sin), vn = new Float64Array(N), ve = new Float64Array(N);
    for (let i = 0; i < N; i++) { const g = V.gs[i] / 3.6, m = Math.hypot(cs[i], sn[i]); vn[i] = g * cs[i] / m; ve[i] = g * sn[i] / m; }
    return { vn, ve, src: 'hdg' };
  }
  return null;
}
function trackCum(vel, N, dt) {     // 적분 변위 [m] 와 끊김 번호 (속도가 빠진 곳마다 번호가 바뀜)
  const Dn = new Float64Array(N), De = new Float64Array(N), run = new Int32Array(N); let r = 0;
  for (let i = 1; i < N; i++) {
    const ok = isFinite(vel.vn[i]) && isFinite(vel.ve[i]) && isFinite(vel.vn[i - 1]) && isFinite(vel.ve[i - 1]);
    if (!ok) { r++; Dn[i] = Dn[i - 1]; De[i] = De[i - 1]; run[i] = r; continue; }
    Dn[i] = Dn[i - 1] + (vel.vn[i] + vel.vn[i - 1]) / 2 * dt; De[i] = De[i - 1] + (vel.ve[i] + vel.ve[i - 1]) / 2 * dt; run[i] = r;
  }
  return { Dn, De, run };
}
function trackSegDR(c, G, dt, [T0, T1], [P0, P1]) {   // ① 속도 적분 + 끝점 맞춤. 쓸 수 없으면 null
  const N = G.length, x0 = (T0 - G[0]) / dt, x1 = (T1 - G[0]) / dt, a = Math.floor(x0), b = Math.ceil(x1);
  if (a < 0 || b >= N || c.run[a] !== c.run[b]) return null;
  const at = (A, x) => { const k = Math.min(N - 2, Math.floor(x)), u = x - k; return A[k] + (A[k + 1] - A[k]) * u; };
  const n0 = at(c.Dn, x0), e0 = at(c.De, x0), pn = at(c.Dn, x1) - n0, pe = at(c.De, x1) - e0;
  const mLat = 111194.93, mLon = mLat * Math.cos(P0[0] * Math.PI / 180);
  const an = (P1[0] - P0[0]) * mLat, ae = (P1[1] - P0[1]) * mLon, en = an - pn, ee = ae - pe;
  if (Math.hypot(en, ee) > 10 + 0.5 * Math.max(Math.hypot(an, ae), Math.hypot(pn, pe))) return null;   // 속도 단위·방위가 위치와 안 맞음
  return (g, i) => { const u = (g - T0) / (T1 - T0);
    return [P0[0] + (c.Dn[i] - n0 + en * u) / mLat, P0[1] + (c.De[i] - e0 + ee * u) / mLon]; };
}
function trackSegHermite(La, Lo, j, gap) {        // ② 3차 에르미트 (앞뒤 위치가 이어져 있으면 그 기울기)
  const T = La.t, n = La.n, P = k => [La.v[k], Lo.v[k]];
  const ok = k => k >= 0 && k < n - 1 && T[k + 1] - T[k] <= gap && isFinite(La.v[k]) && isFinite(La.v[k + 1]);   // k ~ k+1 이어짐
  const slope = k => {               // 이어진 세 점의 2차 곡선 기울기 (가운데 우선, 끝에서는 한쪽 세 점), 두 점뿐이면 직선 기울기
    const ix = ok(k - 1) && ok(k) ? [k - 1, k, k + 1] : ok(k) && ok(k + 1) ? [k, k + 1, k + 2] : ok(k - 2) && ok(k - 1) ? [k - 2, k - 1, k] : null;
    if (!ix) { const lo = ok(k - 1) ? k - 1 : k, hi = ok(k) ? k + 1 : k; return hi > lo ? [0, 1].map(q => (P(hi)[q] - P(lo)[q]) / (T[hi] - T[lo])) : [0, 0]; }
    const x = ix.map(q => T[q]), x0 = T[k];
    const L = ix.map((_, a) => { const [b, c] = [0, 1, 2].filter(q => q !== a); return ((x0 - x[b]) + (x0 - x[c])) / ((x[a] - x[b]) * (x[a] - x[c])); });
    return [0, 1].map(q => ix.reduce((sum, p, a) => sum + L[a] * P(p)[q], 0));
  };
  const T0 = T[j], T1 = T[j + 1], h = T1 - T0, P0 = P(j), P1 = P(j + 1), m0 = slope(j), m1 = slope(j + 1);
  return g => { const u = (g - T0) / h, u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    return [0, 1].map(q => h00 * P0[q] + h10 * h * m0[q] + h01 * P1[q] + h11 * h * m1[q]); };
}
function fillTrack() {
  const g = S.grid, V = g.v, La = S.sig.lat, Lo = S.sig.lon;
  S.posFill = null;
  if (S.cfg.posFill === 'off' || !La || !Lo || !V.lat || !V.lon || La.n < 2 || La.n !== Lo.n) return;
  if (!(La.mdt >= POS_FILL_MIN && La.mdt > 2 * g.dt) || La.t.some((t, k) => t !== Lo.t[k])) return;
  const vel = trackVel(V, g.N), c = vel && trackCum(vel, g.N, g.dt), G = g.t, dt = g.dt;
  const gap = S.cfg.maxGap > 0 ? S.cfg.maxGap : Math.max(5 * La.mdt, 2 * dt);
  const st = { src: vel ? vel.src : '', dr: 0, hermite: 0, grid: g };
  let i = 0;
  for (let j = 0; j < La.n - 1; j++) {
    const T0 = La.t[j], T1 = La.t[j + 1];
    while (i < g.N && G[i] <= T0) i++;
    if (T1 - T0 > gap || !(i < g.N && G[i] < T1)) continue;
    const P0 = [La.v[j], Lo.v[j]], P1 = [La.v[j + 1], Lo.v[j + 1]];
    if (![...P0, ...P1].every(isFinite)) continue;
    let fn = c && trackSegDR(c, G, dt, [T0, T1], [P0, P1]);
    if (fn) st.dr++; else { fn = trackSegHermite(La, Lo, j, gap); st.hermite++; }
    for (; i < g.N && G[i] < T1; i++) { const p = fn(G[i], i); V.lat[i] = p[0]; V.lon[i] = p[1]; }
  }
  if (st.dr + st.hermite) S.posFill = st;
}
/* 속도 단위 자동 확인: 이름에 단위가 없어 기본 단위로 읽은 GS(또는 북·동 성분)를 위경도 이동 속도와 비교.
 * 중앙값 비가 1 에서 20 % 넘게 벗어나고 다른 단위(km/h·kt·m/s·mph)와 15 % 안으로 맞으면 그 단위를 고름 */
function speedUnitFix() {
  const syn = S.sig.gs && /합성/.test(S.sig.gs.label || ''), keys = syn ? ['gs_n', 'gs_e'] : S.sig.gs ? ['gs'] : [];
  if (!keys.length || !keys.every(k => S.uDef && S.uDef[k] && S.umap[k] === S.uDef[k] && UNITS.speed.list[S.umap[k]])) return null;
  const La = S.sig.lat; if (!La || !S.sig.lon || La.n < 20) return null;
  const st = Math.max(1, Math.floor(La.n / 20000)), rs = [];
  for (let i = 0, j = 0; i < La.n; i += st) {
    const ti = La.t[i]; if (j < i) j = i;
    while (j < La.n - 1 && La.t[j] - ti < 1) j++;
    const dt = La.t[j] - ti; if (dt < 0.5 || dt > 5) continue;
    const lo1 = sigAt('lon', ti), lo2 = sigAt('lon', La.t[j]); if (!isFinite(lo1) || !isFinite(lo2) || !isFinite(La.v[i]) || !isFinite(La.v[j])) continue;
    const pos = hav(La.v[i], lo1, La.v[j], lo2) / dt * 3.6, gs = sigAt('gs', (ti + La.t[j]) / 2);
    if (pos > 20 && pos < 2000 && isFinite(gs) && gs > 1) rs.push(pos / gs);
  }
  if (rs.length < 20) return null;
  rs.sort((a, b) => a - b);
  const r = rs[rs.length >> 1]; if (Math.abs(r - 1) < 0.2) return null;
  const from = S.umap[keys[0]], target = UNITS.speed.list[from][0] * r;
  const [to, fu] = Object.entries(UNITS.speed.list).map(([u, c]) => [u, c[0]]).sort((a, b) => Math.abs(Math.log(a[1] / target)) - Math.abs(Math.log(b[1] / target)))[0];
  if (to === from || Math.abs(fu / target - 1) > 0.15) return { keys, from, to: null, r };
  return { keys, from, to, r };
}
/* ---------- 이착륙 ---------- */
/* 0.94.5 전역 상태 주인: S.grid · S.ev · S.posFill · S._cumKm 은 이 파일 */
function gridClear() { S.grid = null; }
function posFillReset() { S.posFill = null; }
function extraEvents() {      // 이륙 포기 · 복행 (계산은 usar2.js detectRTO · detectGA, 0.94.5 에 usar2.js 에서 옮김)
  if (!S.ev || !S.grid) return;
  const D = dataOf();
  try { S.ev.RTO = detectRTO(D); } catch (x) { S.ev.RTO = []; console.error(x); }
  try { S.ev.GA = detectGA(D); } catch (x) { S.ev.GA = []; console.error(x); }
}
function cumKmOf() { return S._cumKm || (S._cumKm = cumDist(0, S.grid.N - 1)); }      // 이동 거리 (m) 누적, 위 가로축 '이동 거리'
function computeEvents() {              // 화면 자료(S)로 사건 찾기 → S.ev (계산은 events.js computeEventsOn)
  S.ev = computeEventsOn(dataOf());
  extraEvents();          // 이륙 포기 · 복행 (usar2.js, v0.52)
}

/* 접지 강하율 판정 표시: 주의 6 ft/s(1.83 m/s, AC 25-7 시험 평균 목표) · 경고 10 ft/s(3.05 m/s, 구조 설계 강하율) */
function sinkTag(v) {
  const c = S.cfg; if (!isFinite(v)) return '';
  return v >= sinkLim() ? ' <b style="color:var(--bad)">경고</b>' : v >= c.sinkCaution ? ' <b style="color:var(--warn,#ff9500)">주의</b>' : '';
}

/* ---------- 조종방식 ---------- */
function modeName(v) {
  if (!isFinite(v)) return '(없음)';
  const ie = icdEnumOf('mode');
  return S.modeNames[v] || S.sig.mode?.labels?.[v] || (ie && ie[v]) || (S.modeEnum && STANAG_MODES[v]) || enumTable(S.cfg.modeTable)[v] || (S.modeEnum && stanagModeName(v)) || `방식 ${v}`;
}
function sysModeName(v) {               // 체계모드
  if (!isFinite(v)) return '(없음)';
  const ie = icdEnumOf('sysmode');
  return S.sig.sysmode?.labels?.[v] || (ie && ie[v]) || enumTable(S.cfg.sysTable)[v] || `모드 ${v}`;
}
function rollRefTxt(e) { return rollRefTxtOn(e, dataOf()); }     // 계산은 verdict.js rollRefTxtOn (v0.74.1)
/* 체계모드 구간: 원본 샘플에서 값이 바뀌는 곳마다 나눔. 끝 = 다음 값이 시작한 시각 (마지막은 마지막 샘플) */
const SYS_N = 8;     // 체계모드 0 = 회색(대기), 1~7 = 그래프 선 색 순서 (v0.56: 예전 노랑 · 연회색은 흰 바탕에서 안 보여 바꿈)
function sysColor(v) { const i = Number.isInteger(v) && v >= 0 && v < SYS_N ? v : sysModeValues().indexOf(v); return i < 0 ? '#bbb' : i % SYS_N === 0 ? '#8e8e93' : seriesPal()[(i % SYS_N) - 1]; }
/* 비행구간 색 (라이트 = events.js PHASES, 다크 = 아래) · 이착륙 지점 표시 색 — v0.56 dataviz 검사 통과 (라이트 · 다크 각각) */
const PH_DARK = ['#8e8e93', '#e57c20', '#e24d87', '#3f93f7', '#3db355', '#af64e0', '#48484a'];
function phColor(pi) { return isDark() ? PH_DARK[pi] : PHASES[pi][2]; }
function EVC() { return isDark() ? { R: '#3f93f7', L: '#e57c20', C: '#25aabe', A: '#af64e0', D: '#ff6159', E: '#98989d' } : { R: '#0a64d6', L: '#b35600', C: '#00788c', A: '#8944ab', D: '#d70015', E: '#6e6e73' }; }
const SYS_STATS = new WeakMap();      // 0.94.6: 신호(S.sig)에 칸을 더하지 않음
function sysModeStats() {
  const s = S.sig.sysmode; if (!s || !s.n) return null;
  if (SYS_STATS.has(s)) return SYS_STATS.get(s);
  const segs = modeSegsOn(s);
  if (!segs.length) return null;
  const stat = {}, tot = segs[segs.length - 1].t1 - segs[0].t0;
  for (const g of segs) { const x = stat[g.v] || (stat[g.v] = { v: g.v, tot: 0, n: 0, t0: g.t0, t1: g.t1 }); x.tot += g.t1 - g.t0; x.n++; x.t1 = g.t1; }
  const v = { segs, stat, values: Object.values(stat).map(x => x.v).sort((a, b) => a - b), tot, t0: segs[0].t0, t1: segs[segs.length - 1].t1 };
  SYS_STATS.set(s, v); return v;
}
/* 체계모드 표 (개요·보고서): 모드별 합계 + 구간별 시작·종료 */
function sysModeHtml(maxRows = 300, bars = true) {
  const M = sysModeStats(); if (!M) return '';
  const tot = M.tot || 1, sw = v => `<span class="sw" style="background:${sysColor(v)}"></span>`;
  // 0.87.0 (사용자 요청): 체계모드별 연료 소모 (fuel.js 표 S.fuel 의 체계모드 줄 = 그 모드 구간 전체 합). 유량 열이 없으면 칸 없음
  const FR = S.fuel ? new Map(S.fuel.rows.filter(x => x.kind === 'mode').map(x => [x.v, x])) : null, fl = S.fuel && S.fuel.rows.find(x => x.kind === 'flight');
  const fSum = FR ? [...FR.values()].reduce((a, x) => a + (isFinite(x.kg) ? x.kg : 0), 0) : NaN;
  const fTd = v => { if (!FR) return ''; const x = FR.get(v); return `<td class="num">${x ? f(x.kg, 1) : '-'}</td><td class="num">${x ? f(x.kgh, 1) : '-'}</td><td class="num">${x && fSum > 0 ? f(100 * x.kg / fSum, 1) + '%' : '-'}</td>`; };
  const sum = `<table id="sysSumTbl"><tr><th>체계모드</th>${bars ? '<th></th>' : ''}<th class="num">유지 시간</th><th class="num">전체 대비</th><th class="num">횟수</th><th>처음 시작</th><th>마지막 종료</th>` +
    (FR ? '<th class="num" title="그 체계모드 구간 전체에서 유량계로 적분한 연료 (밀도 · 온도 보정)">연료 소모 kg</th><th class="num">평균 kg/h</th><th class="num">연료 비율</th>' : '') + '</tr>' +
    M.values.map(v => { const x = M.stat[v]; return `<tr><td>${sw(v)}${esc(sysModeName(v))}</td>${bars ? `<td style="width:26%"><div style="height:7px;border-radius:4px;background:${sysColor(v)};width:${Math.max(2, 100 * x.tot / tot)}%"></div></td>` : ''}
      <td class="num">${hms(x.tot, 0)}</td><td class="num">${f(100 * x.tot / tot, 1)}%</td><td class="num">${x.n}</td><td>${fmtT(x.t0)}</td><td>${fmtT(x.t1)}</td>${fTd(v)}</tr>`; }).join('') +
    `<tr><th>합계</th>${bars ? '<th></th>' : ''}<th class="num">${hms(M.tot, 0)}</th><th class="num">100%</th><th class="num">${M.segs.length}</th><th>${fmtT(M.t0)}</th><th>${fmtT(M.t1)}</th>` +
    (FR ? `<th class="num">${f(fSum, 1)}</th><th class="num">${fSum > 0 ? f(fSum / (M.tot / 3600), 1) : '-'}</th><th class="num">100%</th>` : '') + '</tr></table>' +
    (FR ? `<div class="hint">연료 소모 = 유량계(L/h)를 연료 온도로 밀도 보정해 적분한 값 (15 °C 밀도 ${f(S.fuel.rho15, 1)} kg/m³). ` +
      `합계는 체계모드 기록 전체${fl ? `, 비행 전체(이착륙 기준 구간)는 ${f(fl.kg, 1)} kg` : ''}. 연료량 감소와 비교는 분석 도구 '연료 소모'.</div>` : '');
  // 순서표 (v0.27): 비행 시작(첫 이륙)부터 비행 종료(마지막 접지)까지 수행한 순서대로 + 이륙·착륙 시각을 사이에 끼움. 경과 = 비행 시작 기준
  const rows = M.segs.slice(0, maxRows), TO = S.ev ? S.ev.TO.filter(e => e.pts.L) : [], LD = S.ev ? S.ev.LD.filter(e => e.pts.D) : [];
  const fs = TO.length ? TO[0].pts.L.t : NaN, fe = LD.length ? LD[LD.length - 1].pts.D.t : NaN;
  const el = t => isFinite(fs) ? `T${t < fs ? '−' : '+'}${hms(Math.abs(t - fs), 0)}` : '-';
  const where = g => !isFinite(fs) ? '' : g.t1 <= fs ? 'pre' : isFinite(fe) && g.t0 >= fe ? 'post' : 'fl';
  const evs = [...TO.map(e => ({ t: e.pts.L.t, txt: `▲ 이륙 #${e.k}${e === TO[0] ? ' (비행 시작)' : ''}`, c: EVC().L })), ...LD.map(e => ({ t: e.pts.D.t, txt: `▼ 접지 #${e.k}${e === LD[LD.length - 1] ? ' (비행 종료)' : ''}`, c: EVC().D }))].sort((a, b) => a.t - b.t);
  const seq = []; let ei = 0;       // 이벤트 행은 그 시각이 든 모드 구간 바로 뒤
  while (ei < evs.length && rows.length && evs[ei].t < rows[0].t0) seq.push({ ev: evs[ei++] });
  rows.forEach((g, i) => { seq.push({ g, i }); const nx = rows[i + 1] ? rows[i + 1].t0 : Infinity; while (ei < evs.length && evs[ei].t < nx) seq.push({ ev: evs[ei++] }); });
  const strip = `<div class="seqbar" title="체계모드 순서 (가로 = 시간)">` + M.segs.map(g => `<span style="flex:${Math.max(1e-3, g.t1 - g.t0)};background:${sysColor(g.v)}" title="${esc(sysModeName(g.v))} ${fmtT(g.t0)}~${fmtT(g.t1)}"></span>`).join('') + '</div>';
  const seg = (bars ? strip : '') + `<table class="seqT"><tr><th class="num">순서</th><th>체계모드</th><th>시작</th><th>종료</th><th class="num">유지 시간</th><th class="num">전체 대비</th><th class="num" title="비행 시작(첫 이륙) 기준 경과 시간">비행 경과</th></tr>` +
    seq.map(r => r.ev ? `<tr class="seqev"><td></td><td colspan="2" style="color:${r.ev.c};font-weight:600">${r.ev.txt}</td><td>${fmtT(r.ev.t)}</td><td></td><td></td><td class="num">${el(r.ev.t)}</td></tr>`
      : `<tr data-t="${r.g.t0}" class="seq-${where(r.g)}"><td class="num">${r.i + 1}</td><td>${sw(r.g.v)}${esc(sysModeName(r.g.v))}</td><td>${fmtT(r.g.t0)}</td><td>${fmtT(r.g.t1)}</td><td class="num">${hms(r.g.t1 - r.g.t0, 1)}</td><td class="num">${
          f(100 * (r.g.t1 - r.g.t0) / tot, 1)}%</td><td class="num">${el(r.g.t0)}</td></tr>`).join('')
          + '</table>' +
    (M.segs.length > rows.length ? `<div class="hint">구간이 많아 처음 ${rows.length}개만 보입니다 (전체 ${M.segs.length}개).</div>` : '');
  return { sum, seg, M };
}
/* 이름이 있는 상태 신호(조종방식·체계모드)면 이름, 아니면 null */
function discLabel(key, v) { return key === 'mode' ? modeName(v) : key === 'sysmode' ? sysModeName(v) : null; }
function sigValTxt(key, v, d = 3) { const n = discLabel(key, v); return n !== null ? esc(n) : f(v, Math.abs(v) >= 1000 ? 1 : d); }
function modeColor(v) {
  const i = S.modes ? S.modes.values.indexOf(v) : -1;
  const P = MODE_COLORS[isDark() ? 'dark' : 'light'];     // 0.77.5: 그래프 선 색(SERIES_COLORS)과 따로
  return i < 0 ? '#bbb' : i < P.length ? P[i] : MODE_EXTRA[(i - P.length) % MODE_EXTRA.length];
}
function computeModes() {
  const m = S.grid.v.mode;
  if (!m) { S.modes = null; return; }
  const values = [...new Set(Array.from(S.sig.mode.v))].sort((a, b) => a - b);
  const N = S.grid.N, dt = S.grid.dt, ph = S.ev.ph;
  const segs = [];
  const same = (a, b) => a === b || (isNaN(a) && isNaN(b));
  let s0 = 0;
  for (let i = 1; i <= N; i++) {
    if (i === N || !same(m[i], m[s0])) {
      if (isFinite(m[s0])) {
        const pc = new Array(PHASES.length).fill(0);
        for (let j = s0; j < i; j++) pc[ph[j]]++;
        segs.push({ val: m[s0], s: s0, e: i - 1, dur: (i - s0) * dt, pc });
      }
      s0 = i;
    }
  }
  const stat = {};
  for (const v of values) stat[v] = { tot: 0, air: 0, n: 0, pc: new Array(PHASES.length).fill(0) };
  let airTot = 0, allTot = 0;
  for (let i = 0; i < N; i++) {
    const v = m[i]; if (!isFinite(v)) continue;
    const s = stat[v] || (stat[v] = { tot: 0, air: 0, n: 0, pc: new Array(PHASES.length).fill(0) });
    s.tot += dt; s.pc[ph[i]] += dt; allTot += dt;
    if (S.ev.st[i] === 0) { s.air += dt; airTot += dt; }
  }
  for (const sg of segs) stat[sg.val].n++;
  S.modes = { values, segs, stat, airTot, allTot };
}

/* ---------- 파일 안 시간 열이 여러 개일 때: 항목별 시간 열 자동 선택 ----------
 * 값이 있는 행에 함께 채워져 있는 시간 열을 고름(같은 주기 묶음). 같으면 이름 앞부분이 같은 열(ADC_TIME ↔ ADC_EAS), 그다음 파일 기본 시간 열 */
const TIME_HDR = /time|시간|시각|utc|tow|irig|stamp|^\W*sod\W*$|sec_?of_?day/i;
function timeCols(F) {
  if (F._tc) return F._tc;
  const out = [];
  F.headers.forEach((h, ci) => {
    if (h === F.tcol || TIME_HDR.test(h)) { out.push(ci); return; }
    let n = 0, ok = 0;
    for (let i = 0; i < F.sample.length && n < 50; i++) { const v = F.sample[i][ci]; if (v && v.trim()) { n++; if (/\d:\d{2}:\d{2}/.test(v)) ok++; } }
    if (n && ok === n) out.push(ci);
  });
  return (F._tc = out);
}
function prefixLen(a, b) { a = a.toUpperCase(); b = b.toUpperCase(); let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }
function autoTime(F, ci) {
  const def = F.headers.indexOf(F.tcol), tcs = timeCols(F).filter(tc => tc !== ci);
  if (tcs.length <= 1) return tcs.length ? (def >= 0 ? def : tcs[0]) : def;
  let best = def, bs = -1;
  for (const tc of tcs) {
    let cov = 0;
    for (const r of F.sample) {
      const v = r[ci]; if (v === undefined || !v.trim()) continue;
      const t = r[tc]; if (t !== undefined && t.trim()) cov++;
    }
    const sc = cov * 1000 + prefixLen(F.headers[tc], F.headers[ci]) + (tc === def ? 0.5 : 0);
    if (sc > bs) { bs = sc; best = tc; }
  }
  return best;
}
