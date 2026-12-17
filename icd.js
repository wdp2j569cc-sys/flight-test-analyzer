'use strict';
/* ---------- ICD 사전 (ESICD · Access ICD) ----------
 * Access 파일(.accdb/.mdb)을 내보내기 없이 바로 읽는다(vendor/mdb-reader.min.js). 표를 CSV로 내보낸 파일 여러 개도 된다.
 * 1) 표마다 열 이름으로 역할(약어·ID·설명·단위·최소·최대·LSB·오프셋·열거 그룹·메시지·자료형)을 추측
 * 2) 파라미터 표(여러 개 가능)와 열거값 표를 골라 사전을 만듦
 * 3) 시험 CSV 의 열 이름을 사전에서 찾아 → 열 자동 판단(설명·단위), 단위 변환, 조종방식 이름, 범위 점검, 신호 설명에 씀
 * 사전은 이 PC 브라우저(IndexedDB)에 저장되어 다음에 다시 열 필요가 없고, .json 으로 내보내 다른 PC 에서 가져올 수 있다. */

const ICD = { files: [], tables: [], dict: null, idx: null, busy: false };

const icdKey = s => String(s ?? '').toLowerCase().replace(/[\[(（][^\])）]*[\])）]/g, '').replace(/[^a-z0-9가-힣]/g, '');
const colKey = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');

/* 역할: [정확히 같은 열 이름, 포함하는 낱말] */
const ICD_ROLES = {
  name: ['약어 (Mnemonic)', ['fieldname', 'fieldmnemonic', 'fieldlabel', 'field', 'mnemonic', 'mnem', 'paramname', 'parametername', 'signalname', 'signame', 'varname', 'variablename', 'tagname', 'tag', 'name', 'label', 'labelname', 'shortname', 'symbol',
    '약어', '니모닉', '신호명', '파라미터명', '변수명', '신호이름', '파라미터이름', '약칭', '심볼', '필드명', '필드이름'], ['fieldname', '필드명', 'mnemonic', '니모닉', '약어', '신호명', '파라미터명', '변수명', 'signame', 'paramname', 'varname', 'shortname']],
  id: ['ID', ['paramid', 'parameterid', 'id', 'signalid', 'sigid', 'pid', 'paramno', 'parameterno', 'paramkey', 'key', 'number', 'no', '번호', '파라미터번호', '신호번호', '식별번호', '식별자', 'id번호'],
    ['paramid', 'parameterid', 'sigid', 'signalid', '식별']],
  desc: ['설명', ['description', 'desc', 'descr', '설명', '명칭', 'fullname', 'longname', '한글명', '국문명', 'korname', 'namekr', 'krname', 'koreanname', '파라미터설명', '신호설명', '내용', '이름'],
    ['desc', '설명', '명칭', 'fullname', 'longname', '한글', '국문']],
  unit: ['단위', ['unit', 'units', '단위', 'engunit', 'engunits', 'engineeringunit', 'unitname', 'uom'], ['unit', '단위']],
  lo: ['최소', ['min', 'minimum', 'minval', 'minvalue', '최소', '최소값', 'lower', 'lowerlimit', 'rangemin', 'engmin', 'minrange', '하한', '하한값'], ['min', '최소', 'lower', '하한']],
  hi: ['최대', ['max', 'maximum', 'maxval', 'maxvalue', '최대', '최대값', 'upper', 'upperlimit', 'rangemax', 'engmax', 'maxrange', '상한', '상한값'], ['max', '최대', 'upper', '상한']],
  k: ['LSB·배율', ['resolution', 'lsb', 'res', 'resol', 'lsbweight', 'scale', 'scalefactor', 'factor', 'weight', 'lsbvalue', 'slope', 'gain', '분해능', '배율', '계수', '환산계수'], ['resolution', 'lsb', 'scale', '분해능', '배율', '환산']],
  o: ['오프셋', ['offset', 'bias', 'intercept', '오프셋', '편차', '보정값'], ['offset', 'bias', '오프셋']],
  enm: ['열거 그룹', ['enumgrp', 'enumgroup', 'enumid', 'enum', 'enumname', 'enumtype', 'discrete', 'discreteid', 'lookup', 'lookupid', 'codegroup', 'stategroup', 'states', 'enumeration', '열거', '열거그룹', '열거값', '코드그룹', '상태값'],
    ['enum', '열거', 'discrete', 'lookup', 'states']],
  msg: ['메시지', ['msgid', 'msgname', 'msg', 'message', 'messageid', 'messagename', 'frame', 'frameid', 'block', 'label8', '메시지', '메시지명', '메시지id', '메시지번호'], ['msg', 'message', '메시지']],
  type: ['자료형', ['datatype', 'type', 'dtype', 'format', '자료형', '데이터형', '형식', '데이터타입'], ['datatype', '자료형', '데이터형']],
};
const ICD_EROLES = {
  ref: ['파라미터·그룹', ['enumgrp', 'enumgroup', 'enumid', 'enumname', 'enumtype', 'group', 'groupid', 'lookupid', 'codegroup', 'paramid', 'parameterid', 'mnemonic', 'paramname', 'signame', 'id',
    '그룹', '열거그룹', '코드그룹', '파라미터', '약어'], ['grp', 'group', 'enum', '그룹', 'paramid', 'mnemonic', '약어', 'lookup']],
  val: ['값', ['value', 'rawvalue', 'raw', 'code', 'val', 'enumvalue', 'bitvalue', 'num', 'number', 'no', 'state', '값', '코드', '코드값', '원시값'], ['value', 'raw', 'val', '값', '코드', 'code']],
  txt: ['의미', ['text', 'enumtext', 'label', 'meaning', 'desc', 'description', 'name', 'statename', 'valuename', 'mnemonic', '의미', '설명', '상태', '명칭', '내용', '이름', '상태명'],
    ['text', 'label', 'meaning', 'desc', '의미', '설명', '상태', '명칭', 'name']],
};
/* 열 이름들 → {역할: 열 이름} (같은 열은 한 역할만) */
function icdAssign(cols, ROLES) {
  const cand = [];
  Object.entries(ROLES).forEach(([r, [, exact, part]], ri) => cols.forEach(c => {
    const k = colKey(c);
    let sc = exact.includes(k) ? 30 - exact.indexOf(k) * 0.1 : 0;
    if (!sc) { const p = part.find(w => k.includes(w)); if (p) sc = 10 + p.length * 0.1; }
    if (sc) cand.push({ r, c, sc: sc - ri * 0.01 });
  }));
  cand.sort((a, b) => b.sc - a.sc);
  const out = {}, used = new Set();
  for (const x of cand) if (!out[x.r] && !used.has(x.c)) { out[x.r] = x.c; used.add(x.c); }
  return out;
}
function icdClassify(t) {
  t.roles = icdAssign(t.cols, ICD_ROLES);
  t.eroles = icdAssign(t.cols, ICD_EROLES);
  const R = t.roles, E = t.eroles, nm = colKey(t.name);
  const enumName = /enum|discrete|lookup|state|code|열거|코드|상태/.test(nm);
  const pScore = (R.name || R.id) ? 2 + (R.unit ? 2 : 0) + (R.desc ? 2 : 0) + (R.lo && R.hi ? 1 : 0) + (R.k ? 1 : 0) + (/param|signal|sig|icd|파라미터|신호/.test(nm) ? 2 : 0) : 0;
  const eScore = E.ref && E.val && E.txt ? 3 + (enumName ? 3 : 0) + (t.cols.length <= 5 ? 1 : 0) : 0;
  t.pScore = pScore; t.eScore = eScore;
  t.use = eScore >= 6 ? 'enum' : pScore >= 5 && t.rows >= 3 ? 'param' : eScore >= 4 && pScore < 5 ? 'enum' : 'none';
}

/* 표 머리줄 찾기 (v0.44.2): 시트·CSV 위에 제목 줄이 있으면 첫 줄이 머리줄이 아님 → 앞 30줄 중 역할(이름·단위·분해능 …)이 가장 많이 맞는 줄 */
function icdHeadScore(row) {
  const cols = (row || []).map(v => v === null || v === undefined ? '' : String(v).trim()).filter(Boolean);
  if (cols.length < 2 || cols.some(c => NUM_RE.test(c))) return 0;                     // 숫자가 든 줄은 머리줄이 아님
  const R = icdAssign(cols, ICD_ROLES), E = icdAssign(cols, ICD_EROLES);
  return Math.max(Object.keys(R).length + (R.name || R.id ? 2 : 0), E.ref && E.val && E.txt ? 5 : 0);
}
/* 첫 줄이 기본. 다른 줄이 분명히(2점 넘게) 더 맞을 때만 그 줄 (열거값 표의 자료 줄 'No'·'Name' 같은 값에 속지 않게) */
function icdHeaderRow(rows2d) {
  const s0 = icdHeadScore(rows2d[0]); let best = 0, bs = s0;
  for (let i = 1; i < Math.min(30, rows2d.length - 1); i++) { const sc = icdHeadScore(rows2d[i]); if (sc > bs) { bs = sc; best = i; } }
  return bs >= s0 + 2 ? best : 0;
}
/* CSV 구분자: 머리줄 점수가 가장 높은 구분자 (같으면 첫 줄로 판단한 것) — 소수점 쉼표 · 설명 안 쉼표에 속지 않게 */
function icdDelim(lines) {
  const top = lines.slice(0, 30), d0 = delimOf(lines[0]);
  let best = d0, bs = -1;
  for (const d of [d0, ',', ';', '\t', '|']) { const rows = top.map(l => splitQuoted(l, d)); const sc = icdHeadScore(rows[icdHeaderRow(rows)]); if (sc > bs) { bs = sc; best = d; } }
  return best;
}
function icdTableFrom2d(name, file, rows2d) {
  const h = icdHeaderRow(rows2d), seen = {};
  const cols = (rows2d[h] || []).map((v, i) => { let c = v === null || v === undefined || v === '' ? `col${i + 1}` : String(v).trim(); if (seen[c]) c += ` (${++seen[c]})`; else seen[c] = 1; return c; });
  const data = rows2d.slice(h + 1).map(x => Object.fromEntries(cols.map((c, i) => [c, x[i] === undefined || x[i] === null ? '' : x[i]])));
  return { name, file, cols, rows: data.length, get: () => data, sample: data.slice(0, 20), headRow: h + 1 };
}

/* ---------- 열기 ---------- */
function icdNum(x) {
  if (x === null || x === undefined || x === '') return NaN;
  if (typeof x === 'number') return x;
  let s = String(x).trim().replace(/\s+/g, '');
  const thou = /^[-+]?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(s);                                     // 1,000 · 12,345,678 (천 단위; 0 으로 시작하면 아님)
  if (thou) s = s.replace(/,/g, '');
  else if (/^[-+]?\d+,\d+$/.test(s)) s = s.replace(',', '.');                                      // 0,5 · 0,139 · 12,5 (쉼표 소수점)
  if (/^0x[0-9a-f]+$/i.test(s)) return parseInt(s, 16);                                           // 0x10
  let m = s.match(/^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)\/2\^\(?([-+]?\d+)\)?$/i); if (m) return +m[1] / Math.pow(2, +m[2]);   // 180/2^15 (BNR)
  m = s.match(/^([-+]?\d*\.?\d+)\s*\/\s*([-+]?\d*\.?\d+)$/); if (m) return +m[1] / +m[2];          // 1/1024
  m = s.match(/^(?:([-+]?\d*\.?\d+)\s*[*x×]\s*)?2\s*\^\s*\(?([-+]?\d+)\)?$/); if (m) return (m[1] ? +m[1] : 1) * Math.pow(2, +m[2]);   // 2^-7
  return NUM_RE.test(s) ? +s : NaN;
}
const icdStr = x => x === null || x === undefined ? '' : (x instanceof Date ? x.toISOString().slice(0, 10) : String(x)).trim();
function delimOf(line) { const c = { '\t': 0, ',': 0, ';': 0, '|': 0 }; for (const ch of line) if (ch in c) c[ch]++; return Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; }

/* Access 파일 열기: 암호가 걸려 있으면 세 번까지 물음 (v0.82.16, 중첩 줄이려고 떼어 냄) */
function icdOpenMdb(buf, file) {
  let pw;
  for (let tries = 0; ; tries++) {
    try { const db = readMdb(buf, pw); db.getTableNames(); return db; }
    catch (e) {
      if (!(tries < 3 && /password|encrypt|decrypt|암호/i.test(e.message))) throw new Error(`${file.name} 을 Access 파일로 읽지 못했습니다: ${e.message}`);
      pw = prompt(`${file.name} 은 암호가 걸려 있습니다. 데이터베이스 암호를 넣으세요.`);
      if (pw === null) throw new Error('암호를 넣지 않아 열지 않았습니다.');
    }
  }
}
async function icdOpen(fileList) {
  const files = [...fileList];                       // 읽는 중에 또 넣으면 앞 파일이 끝난 뒤 이어서 읽음 (예전엔 말없이 무시, v0.31.1)
  let json = files.find(f => /\.json$/i.test(f.name));
  if (!json && files.length === 1 && !/\.(accdb|mdb|accde|mde|csv|tsv|txt)$/i.test(files[0].name) && /^\s*\{/.test(await files[0].slice(0, 64).text())) json = files[0];   // 확장자 없는 사전 파일
  for (let w = 0; ICD.busy && w < 6000; w++) await sleep(50);
  if (ICD.busy) { icdMsg('앞 파일을 아직 읽고 있습니다. 끝난 뒤 다시 넣어 주세요.', 'err'); return; }
  if (json) return icdImportJson(json);
  ICD.busy = true;                                   // 기다림 뒤 await 없이 바로 잡음
  try {
    ICD.files = []; ICD.tables = [];
    for (const file of files) {
      const t0 = performance.now(); let ex;
      icdMsg(`읽는 중: ${file.name} (${fmtSize(file.size)})…`); await sleep(20);
      const buf = await file.arrayBuffer();
      const h = new Sha256(); h.update(new Uint8Array(buf)); const sha = h.hex();
      if (/\.(accdb|mdb|accde|mde)$/i.test(file.name)) {
        if (typeof readMdb !== 'function') throw new Error('Access 읽기 모듈(vendor/mdb-reader.min.js)이 없습니다.');
        const db = icdOpenMdb(buf, file);
        let linked = [];
        try { linked = db.getTableNames({ normalTables: false, systemTables: false, linkedTables: true }); } catch (e) {}
        for (const name of db.getTableNames()) {
          const T = db.getTable(name);
          const t = { name, file: file.name, cols: T.getColumnNames(), rows: T.rowCount, get: () => T.getData() };
          t.sample = T.getData({ rowLimit: 20 });
          icdClassify(t); ICD.tables.push(t);
        }
        ICD.files.push({ name: file.name, size: file.size, sha, kind: 'access', linked, ms: Math.round(performance.now() - t0) });
      } else if (XL.isExcelName(file.name) && (ex = await excelTables(file))) {   // Excel: 시트 하나 = 표 하나
        for (const t0x of ex) { const t = t0x.raw ? icdTableFrom2d(t0x.name, t0x.file, t0x.raw) : t0x; icdClassify(t); ICD.tables.push(t); }
        ICD.files.push({ name: file.name, size: file.size, sha, kind: 'excel', ms: Math.round(performance.now() - t0) });
      } else {                                      // 내보낸 CSV/TSV/TXT 표: 파일 하나 = 표 하나
        let text = new TextDecoder(S.cfg.enc || 'utf-8').decode(buf);
        if (text.includes('�') && (S.cfg.enc || 'utf-8') === 'utf-8') text = new TextDecoder('euc-kr').decode(buf);   // 한글 Access 내보내기는 흔히 EUC-KR
        const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
        if (!lines.length) continue;
        const d = icdDelim(lines);
        const t = icdTableFrom2d(file.name.replace(/\.[^.]+$/, ''), file.name, lines.map(l => splitQuoted(l, d).map(s => s.trim())));
        icdClassify(t); ICD.tables.push(t);
        ICD.files.push({ name: file.name, size: file.size, sha, kind: 'csv', ms: Math.round(performance.now() - t0) });
      }
    }
    if (!ICD.tables.length) throw new Error('읽을 표가 없습니다.');
    await icdBuild();
  } catch (e) { icdMsg(e.message, 'err'); console.error(e); }
  finally { ICD.busy = false; }
}

/* ---------- 사전 만들기 ---------- */
async function icdBuild() {
  const P = ICD.tables.filter(t => t.use === 'param'), En = ICD.tables.filter(t => t.use === 'enum');
  if (!P.length) { icdMsg('파라미터 표를 찾지 못했습니다. 아래 "표 구성"에서 파라미터 표와 열을 직접 고르세요.', 'warn'); ICD.dict = null; ICD.idx = null; renderIcd(); return; }
  icdMsg('사전 만드는 중…'); await sleep(10);
  const list = []; let badK = 0;
  for (const t of P) {
    const R = t.roles, rows = t.get();
    for (const row of rows) {
      const n = icdStr(row[R.name]), id = icdStr(row[R.id]);
      if (!n && !id) continue;
      const e = { n, id, d: icdStr(row[R.desc]), u: icdStr(row[R.unit]), lo: icdNum(row[R.lo]), hi: icdNum(row[R.hi]), k: icdNum(row[R.k]), o: icdNum(row[R.o]),
        g: icdStr(row[R.enm]), m: icdStr(row[R.msg]), ty: icdStr(row[R.type]), src: t.name };
      // 열거값이 한 칸에 "0:OFF, 1:ON" 처럼 들어 있는 경우
      const pairs = e.g ? [...e.g.matchAll(/(-?(?:0x[0-9a-f]+|\d+))\s*[:=]\s*(.*?)(?=\s*[,;\n]|\s+-?(?:0x[0-9a-f]+|\d+)\s*[:=]|$)/gi)] : [];
      if (pairs.length >= 2) { e.e = {}; for (const m of pairs) e.e[icdNum(m[1])] = m[2].trim(); e.g = ''; }
      const rawK = icdStr(row[R.k]); if (rawK && !isFinite(e.k)) badK++;
      list.push(e);
    }
  }
  // 열거값 표 → 그룹별 {값: 의미}
  const groups = {};
  for (const t of En) {
    const E = t.eroles; if (!E.ref || !E.val || !E.txt) continue;
    for (const row of t.get()) {
      const r = icdStr(row[E.ref]), v = icdNum(row[E.val]), x = icdStr(row[E.txt]);
      if (!r || !isFinite(v)) continue;
      (groups[r] || (groups[r] = {}))[v] = x;
    }
  }
  // 열거값 표의 그룹 이름이 파라미터의 무엇(열거 그룹·ID·약어)과 이어지는지: 겹치는 수로 판단
  const gk = Object.keys(groups);
  let link = 'g';
  if (gk.length) {
    const gs = new Set(gk), cnt = f => list.reduce((a, e) => a + (e[f] && gs.has(e[f]) ? 1 : 0), 0);
    link = ['g', 'id', 'n'].map(f => [f, cnt(f)]).sort((a, b) => b[1] - a[1])[0][0];
    for (const e of list) if (!e.e && e[link] && groups[e[link]]) e.e = groups[e[link]];
  }
  ICD.dict = { ver: 2, made: new Date().toISOString(), files: ICD.files.map(({ name, size, sha, kind }) => ({ name, size, sha, kind })),
    tables: ICD.tables.map(t => ({ name: t.name, file: t.file, rows: t.rows, use: t.use, roles: t.use === 'enum' ? t.eroles : t.use === 'param' ? t.roles : null })),
    link, nEnumGroups: gk.length, list };
  icdIndex();
  await icdSave();
  icdApplyToApp();
  const dup = ICD.dict.dup;
  icdMsg(`ICD 사전: 파라미터 ${list.length.toLocaleString()}개, 열거값 묶음 ${gk.length}개${dup ? ` · 이름이 겹치는 파라미터 ${dup}개(먼저 나온 것을 씀)` : ''}${badK ? ` · 읽지 못한 LSB·배율 ${badK}칸(그 파라미터는 배율 1로 봄)` : ''}`, badK ? 'warn' : 'ok');
}
function icdIndex() {
  const idx = new Map(), all = new Map(); let dup = 0;
  for (const e of ICD.dict.list) for (const k of new Set([icdKey(e.n), icdKey(e.id)])) {
    if (!k) continue;
    (all.get(k) || all.set(k, []).get(k)).push(e);
    if (idx.has(k)) { if (k === icdKey(e.n)) dup++; continue; }
    idx.set(k, e);
  }
  ICD.idx = idx; ICD.all = all; ICD.dict.dup = dup;
}
/* CSV 열 이름 → 사전 항목 (없으면 null). "FCC.ALT", "M01:ALT", "ALT (ft)", "P-0201 ALT" 같은 모양도 찾음 */
const ICD_QUAL = /^(rate|rt|dot|cmd|command|ref|sel|set|tgt|target|des|demand|dmd|trim|err|error|delta|dlt|max|min|avg|mean|filt|flt|raw|lim|limit|bias|offset|gain|accel|acc|var|std|valid|vld|flag|stat|status|fail|cnt|count|명령|지령|설정|목표|변화율|오차)$/i;
function icdFindEx(h) {
  if (!ICD.idx || !h) return null;
  const s = String(h);
  let e = ICD.idx.get(icdKey(s)); if (e) return { e, exact: true };
  // "FCC.ALT", "M01:ALT", "P-0201 AD_HB": 나머지 조각에 rate·cmd 같은 수식어가 없을 때만
  const ok = rest => !rest.some(p => p.split(/[\s_\-]+/).some(w => ICD_QUAL.test(w)));
  const parts = s.split(/[.:/\\|>]+/).filter(Boolean);
  if (parts.length > 1) for (const [i, p] of [[parts.length - 1, parts[parts.length - 1]], [0, parts[0]]]) { e = ICD.idx.get(icdKey(p)); if (e && ok(parts.filter((_, j) => j !== i))) return { e, exact: false }; }
  const toks = s.replace(/[\[(（][^\])）]*[\])）]/g, ' ').split(/\s+/).filter(Boolean);
  if (toks.length > 1) for (const [i, p] of toks.entries()) { e = ICD.idx.get(icdKey(p)); if (e && ok(toks.filter((_, j) => j !== i))) return { e, exact: false }; }
  return null;
}
function icdFind(h) { const r = icdFindEx(h); return r ? r.e : null; }
/* ICD 단위 글자 → [양, 단위] (params.js UNIT_WORDS) */
const icdUnitless = u => /^(-|n\/?a|none|없음|1|%|count|cnt|bit|bool|enum|discrete|ea|개)?$/i.test(String(u || '').trim());
function icdUnit(u, E) {
  if (!u) return null;
  if (/^m$/i.test(String(u).trim()) && E && /mach|마하/i.test(`${E.d} ${E.n}`)) return null;     // 'M' = Mach
  const s = String(u).trim().toLowerCase(), c = s.replace(/\s/g, '');
  return UNIT_WORDS[c] || UNIT_WORDS[c.replace(/[^a-z°²/0-9가-힣]/g, '')] || (/^(°|도)$/.test(c) ? ['angle', 'deg'] : null) || (/^(℃|°c)$/.test(c) ? ['temp', '°C'] : null);
}
/* 열 참조(파일::열) → 사전 항목 */
function icdOfRef(r) { const u = unref(r); return u ? icdFind(u.h) : null; }
/* 분석 항목(key)에 지정된 열의 열거값 */
function icdEnumOf(key) { const e = S.map && S.map[key] ? icdOfRef(S.map[key]) : null; return e && e.e ? e.e : null; }
/* ICD LSB·오프셋 (설정에서 켰을 때만: CSV 값이 원시 정수일 때) */
function icdScaleOf(r) {
  if (!S.cfg.icdScale) return null;
  const e = icdOfRef(r); if (!e) return null;
  const k = isFinite(e.k) && e.k !== 0 ? e.k : 1, o = isFinite(e.o) ? e.o : 0;
  return k === 1 && o === 0 ? null : [k, o];
}
/* 열 분해능 (v0.44): 열 이름별 '값 × 분해능' (원시 카운트 → 공학값, 예: 레이더 고도계 0.25).
 * 사용자가 열 지정 표에 넣거나, ICD 사전에서 열 이름과 같은 항목의 LSB·분해능을 불러옴. 넣은 값이 'ICD LSB·오프셋 적용'(전체)보다 먼저 */
function resTab() { if (!S.res) { const v = loadLS('fta.mapping', {}).res; S.res = v && typeof v === 'object' ? cleanRes(v) : {}; } return S.res; }
function resReset() { S.res = null; }
/* 열 분해능 하나 넣기 · 빼기 (0.94.6, v 가 없으면 뺌) — 다른 파일은 resTab() 을 고치지 않고 이것을 부름 */
function resPut(h, v) { const T = resTab(); if (v === undefined) delete T[h]; else T[h] = v; }      // 열 분해능은 이 파일만 바꿈: 다음 resTab() 때 저장값에서 다시 읽음
function cleanRes(o) {
  const out = {}; let n = 0;
  for (const [h, v] of Object.entries(o || {})) { const x = +v; if (typeof h === 'string' && h.length <= 200 && isFinite(x) && x !== 0 && Math.abs(x) < 1e9 && n < 5000) { out[h] = x; n++; } }
  return out;
}
function resOf(r) { const u = unref(r); if (!u) return NaN; const v = resTab()[u.h]; return isFinite(v) && v !== 0 ? +v : NaN; }
/* ICD 사전에서 열 이름과 같은 항목(괄호 단위·기호만 다른 것까지)의 LSB·분해능. 없거나 1 이면 NaN */
function icdResAll(h) {                                                    // 같은 이름 항목들의 서로 다른 분해능 [{k, m}] (여러 메시지)
  const L = ICD.all && ICD.all.get(icdKey(h)); if (!L) return null;        // 열 이름 = ICD Field Name (대소문자·괄호 단위·기호만 다른 것까지)
  const out = [];
  for (const x of L) if (isFinite(x.k) && x.k !== 0 && !out.some(y => y.k === +x.k)) out.push({ k: +x.k, m: x.m || x.src || '' });
  return out;
}
function icdResOf(h) {                                                      // 하나로 정해질 때만 (메시지마다 다르면 NaN — 직접 고름)
  const A = icdResAll(h); return A && A.length === 1 && A[0].k !== 1 ? A[0].k : NaN;
}
/* 열의 [배율, 오프셋]: 열 분해능 → 없으면 ICD 전체 적용 */
function colScale(r) {
  const k = resOf(r);
  if (isFinite(k)) { const u = unref(r), L = S.cfg.icdScale && ICD.all ? ICD.all.get(icdKey(u.h)) : null, e = L && L.find(x => isFinite(x.o)); return [k, e ? e.o : 0]; }
  return icdScaleOf(r);
}
const scaleTxt = (r, sc) => `${isFinite(resOf(r)) ? '분해능' : 'ICD'}×${+sc[0].toPrecision(6)}${sc[1] ? `+${sc[1]}` : ''}`;
/* 표본(파일 앞부분) 값 범위 · 소수 있는지 — 이미 공학값인 열에 분해능을 넣는 실수 알림 */
function resSample(r) {
  const u = unref(r); if (!u) return null;
  let lo = Infinity, hi = -Infinity, frac = false, n = 0;
  for (const row of u.F.sample || []) { const x = parseFloat(row[u.ci]); if (!isFinite(x)) continue; n++; if (x < lo) lo = x; if (x > hi) hi = x; if (!frac && Math.abs(x - Math.round(x)) > 1e-9) frac = true; }
  return n ? { lo, hi, frac, n } : null;
}
function resCell(key) {
  const r = S.map[key], u = unref(r); if (!u) return '<span class="muted">-</span>';
  const k = resOf(r), A = ICD.idx && S.cfg.resIcd ? icdResAll(u.h) || [] : [], sm = isFinite(k) ? resSample(r) : null, many = A.length > 1;   // v0.50: ICD 자동 조회는 설정에서 켤 때만 (기본 = 수동 입력)
  const btn = A.filter(x => x.k !== 1
      && x.k !== k).map(x => ` <button class="btn sub mini" data-resicd="${key}" data-k="${x.k}" title="ICD 사전의 같은 이름 항목 LSB·분해능${many ? ' (메시지마다 다름. 이 열에 맞는 것을 고르세요)' : ''}">ICD ${+x.k.toPrecision(6)}${many && x.m ? ` (${esc(String(x.m).slice(0, 12))})` : ''}</button>`).join('')
      + (many ? '<div class="hint" style="color:var(--warn)">ICD 분해능이 메시지마다 다름</div>' : '');
  const note = sm ? `<div class="hint"${sm.frac ? ' style="color:var(--warn)"' : ''}>${sm.frac ? '값에 소수가 있음(이미 공학값이면 비우세요) · ' : ''}표본 ${+sm.lo.toPrecision(6)}~${+sm.hi.toPrecision(6)} → ${+(sm.lo * k).toPrecision(6)}~${+(sm.hi * k).toPrecision(6)}</div>` : '';
  return `<input type="number" step="any" class="res" data-res="${key}" value="${isFinite(k) ? k : ''}" placeholder="1" title="값 × 분해능 (원시 카운트일 때). 비우면 그대로">${btn}${note}`;
}
/* 쓰는 열(지정 · 추가)에서 ICD 분해능 모두 불러오기 */
function resFromIcd() {
  if (!ICD.idx) return { n: 0, list: [], noDict: true };
  const T = resTab(), list = [], seen = new Set(), miss = [], one = [], conf = [];
  for (const F of S.files) for (const h of F.headers) {                    // 파일의 모든 열 (열 지정·추가 여부와 상관없이)
    if (seen.has(h) || h === F.tcol) continue; seen.add(h);
    const L = ICD.all && ICD.all.get(icdKey(h));
    if (!L) { miss.push(h); continue; }
    const A = icdResAll(h);
    if (A.length > 1) { conf.push(`${h} (${A.map(x => +x.k.toPrecision(6)).join('/')})`); continue; }   // 메시지마다 다르면 넣지 않음
    const k = icdResOf(h); if (isFinite(k)) { T[h] = k; list.push(`${h} ×${+k.toPrecision(6)}`); } else one.push(h);
  }
  return { n: list.length, list, miss, one, conf, cols: seen.size };
}
function saveRes() { const m = loadLS('fta.mapping', {}); m.res = cleanRes(resTab()); saveLS('fta.mapping', m); }
/* ---------- 분해능 표 CSV (v0.51): ESICD 를 한 번 정리한 표(MATLAB fta_esicd)나 직접 만든 표를 가져오고 내보냄 ----------
 * 머리줄: 앞 30줄 중 이름 열(Field Name · 열 이름 …)과 분해능 열(Resolution · LSB · 분해능 …)이 둘 다 있는 첫 줄. 없으면 1열 = 이름, 2열 = 분해능.
 * 같은 이름에 분해능이 다르면(메시지마다 다름) 넣지 않고 알림. 분해능 1 · 빈칸 · 0 은 뺌.
 * 열려 있는 파일의 열 이름과 대소문자 · 괄호 단위 · 기호만 다르면 그 열 이름으로도 넣음. 넣은 값은 열 지정 저장값 → 기체 프로필에 같이 들어감 */
const RES_ROLES = { name: ICD_ROLES.name, k: ICD_ROLES.k, unit: ICD_ROLES.unit, o: ICD_ROLES.o, msg: ICD_ROLES.msg };
function resCsvSplit(l) {
  const d = l.includes('\t') ? '\t' : l.split(';').length > l.split(',').length ? ';' : ',', out = []; let cur = '', q = false;
  for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === d && !q) { out.push(cur); cur = ''; } else cur += ch; }
  out.push(cur); return out.map(x => x.trim());
}
function resTableParse(src) {
  // src: CSV 글자, 또는 Access · Excel 표 목록 [{ name, rows: 2차원 배열(첫 줄 = 열 이름) }]
  const T = typeof src === 'string' ? [{ name: '', rows: src.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim()).slice(0, 200000).map(resCsvSplit), plain: true }] : src;
  const seen = new Map(), conf = new Set(), used = []; let one = 0, bad = 0, off = 0, rows = 0, nameCol = '', kCol = '';
  for (const t of T) {
    const L = t.rows; let h = -1, R = null;
    for (let i = 0; i < Math.min(30, L.length); i++) { const r = icdAssign(L[i].map(String), RES_ROLES); if (r.name && r.k) { h = i; R = r; break; } }
    if (!R && !t.plain) continue;                 // Access 표 중 이름 · 분해능 열이 없는 표(열거값 · 메시지 표 등)는 건너뜀
    const ci = R ? { name: L[h].indexOf(R.name), k: L[h].indexOf(R.k), o: R.o ? L[h].indexOf(R.o) : -1 } : { name: 0, k: 1, o: -1 };
    if (!nameCol) { nameCol = R ? R.name : '1열'; kCol = R ? R.k : '2열'; }
    let n0 = seen.size + conf.size;
    for (const r of L.slice(h + 1)) {
      const nm = icdStr(r[ci.name]), kt = r[ci.k]; if (!nm) continue; rows++;
      const k = icdNum(kt);                       // 0.25 · 0,25 · 1/1024 · 2^-7 · 180/2^15 (ICD 사전과 같은 해석)
      if (!isFinite(k) || k === 0) { if (icdStr(kt)) bad++; continue; }
      if (k === 1) { one++; continue; }
      if (ci.o >= 0 && icdNum(r[ci.o])) off++;
      if (seen.has(nm) && Math.abs(seen.get(nm) - k) > 1e-12 * Math.abs(k)) conf.add(nm); else seen.set(nm, k);
    }
    if (R) used.push(t.name ? `${t.name}(${R.name} · ${R.k}, ${seen.size + conf.size - n0}개)` : '');
  }
  for (const nm of conf) seen.delete(nm);
  if (!nameCol || (!seen.size && !conf.size && nameCol === '1열')) throw new Error('이름 열과 분해능 열을 찾지 못했습니다 (머리줄에 Field Name · Resolution 같은 이름이 필요).');
  return { map: Object.fromEntries(seen), conf: [...conf], one, bad, off, rows, nameCol, kCol, tables: used.filter(Boolean) };
}
/* Access(.accdb · .mdb) ESICD 에서 바로 (v0.51.1): 모든 표 중 이름 · 분해능 열이 있는 표만 읽음 — ICD 사전 전체를 만들지 않아 가벼움 */
async function resAccessTables(file) {
  if (typeof readMdb !== 'function') throw new Error('Access 읽기 모듈(vendor/mdb-reader.min.js)이 없습니다.');
  const buf = await file.arrayBuffer(); let db, pw;
  for (let tries = 0; ; tries++) {
    try { db = readMdb(buf, pw); db.getTableNames(); break; }
    catch (e) {
      if (tries < 3 && /password|encrypt|decrypt|암호/i.test(e.message)) { pw = prompt(`${file.name} 은 암호가 걸려 있습니다. 데이터베이스 암호를 넣으세요.`); if (pw === null) throw new Error('암호를 넣지 않아 열지 않았습니다.'); continue; }
      throw new Error(`${file.name} 을 Access 파일로 읽지 못했습니다: ${e.message}`);
    }
  }
  const out = [];
  for (const name of db.getTableNames()) {
    const T = db.getTable(name), cols = T.getColumnNames(), R = icdAssign(cols, RES_ROLES);
    if (!R.name || !R.k) continue;
    out.push({ name, rows: [cols, ...T.getData().map(r => cols.map(c => r[c]))] });
  }
  if (!out.length) throw new Error(`${file.name}: 이름 열(Field Name 등)과 분해능 열(Resolution · LSB 등)이 둘 다 있는 표가 없습니다.`);
  return out;
}
function resImport(src) {
  const P = resTableParse(src), T = resTab(), byKey = new Map();
  for (const [nm, k] of Object.entries(P.map)) { T[nm] = k; const q = icdKey(nm); if (q) byKey.set(q, byKey.has(q) && byKey.get(q) !== k ? NaN : k); }
  const hit = [];
  for (const F of S.files || []) for (const h of F.headers || []) {
    if (h === F.tcol) continue;
    const k = h in P.map ? P.map[h] : byKey.get(icdKey(h));
    if (isFinite(k)) { T[h] = k; if (!hit.includes(h)) hit.push(h); }
  }
  S.res = cleanRes(T); saveRes();
  return Object.assign(P, { n: Object.keys(P.map).length, hit });
}
function resExportCsv() {
  const E = Object.entries(resTab()).sort(([a], [b]) => a.localeCompare(b));
  return '\uFEFFField Name,Resolution\n' + E.map(([h, k]) => `${csvCell(h)},${+k.toPrecision(12)}`).join('\n') + '\n';
}
function renderResList() {
  const el = $('#resList'); if (!el) return;
  const used = new Set([...Object.values(S.map), ...S.extras].map(r => unref(r)).filter(Boolean).map(u => u.h));
  const E = Object.entries(resTab()).filter(([h]) => used.has(h));
  el.innerHTML = E.length ? `분해능 적용 열: ${E.map(([h, k]) => `<b>${esc(h)}</b> ×${esc(String(+k.toPrecision(6)))}`).join(' · ')} <button class="btn sub mini" id="btnResClr">모두 지우기</button>` : '';
}
function icdDescLabel(h) { const e = icdFind(h); return e && e.d ? e.d : ''; }

/* ---------- 저장 (IndexedDB: 크기 제한이 넉넉함) ---------- */
function idb() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) { rej(new Error('IndexedDB 없음')); return; }
    const q = indexedDB.open('fta', 1);
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
  });
}
async function idbPut(k, v) { try { if (v != null && typeof VAULT !== 'undefined') v = await VAULT.seal(v);
  const db = await idb();
  await new Promise((res, rej) => { const tr = db.transaction('kv', 'readwrite'); tr.objectStore('kv').put(v, k); tr.oncomplete = res; tr.onerror = () => rej(tr.error); });
  db.close();
  return true; } catch (e) { return false; } }
async function idbGet(k) { try { const db = await idb(); const v = await new Promise((res, rej) => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); db.close();
  if (v && v.ftaSealed) return await VAULT.unseal(v);
  if (v != null && typeof VAULT !== 'undefined' && VAULT.isUnlocked()) await idbPut(k, v);   // 이전 판이 평문으로 남긴 값: 암호화해 다시 저장
  return v; } catch (e) { return undefined; } }
async function icdSave() { if (ICD.dict) ICD.saved = await idbPut('icd', ICD.dict); }
async function icdRestore() {
  const d = await idbGet('icd');
  if (d && d.list) { ICD.dict = d; icdIndex(); icdApplyToApp(true); }
  renderIcd();
  if (d && d.list && !(d.ver >= 2)) icdMsg('저장된 ICD 사전은 예전 방식으로 만든 것입니다. "Field Name" 열을 이름으로 쓰려면 ICD 파일(Access·Excel·CSV)을 다시 가져오세요 (v0.44.2).', 'warn');
}
async function icdClear() {
  ICD.dict = null; ICD.idx = null; ICD.all = null; ICD.tables = []; ICD.files = [];
  await idbPut('icd', null);
  icdApplyToApp(); icdMsg('ICD 사전을 지웠습니다.');
}
function icdExportJson() {
  if (!ICD.dict) return;
  const nm = (ICD.dict.files[0] && ICD.dict.files[0].name.replace(/\.[^.]+$/, '')) || 'icd';
  download(`${nm}_icd사전.json`, JSON.stringify(ICD.dict), 'application/json');
}
async function icdImportJson(file) {
  try {
    const d = JSON.parse(await file.text());
    if (!d || !Array.isArray(d.list)) throw new Error('ICD 사전 파일(.json)이 아닙니다.');
    for (const e of d.list) { for (const k of ['lo', 'hi', 'k', 'o']) e[k] = icdNum(e[k]); for (const k of ['n', 'id', 'd', 'u', 'g', 'm', 'ty', 'src']) e[k] = icdStr(e[k]);
      if (e.e && typeof e.e === 'object') e.e = Object.fromEntries(Object.entries(e.e).map(([v, x]) => [v, icdStr(x)])); else delete e.e; }
    d.nEnumGroups = +d.nEnumGroups || 0;     // 화면에 그대로 들어가는 값: 숫자만
    d.files = Array.isArray(d.files) ? d.files.map(x => ({ name: icdStr(x && x.name), size: +(x && x.size) || 0, sha: icdStr(x && x.sha), kind: icdStr(x && x.kind) })) : [];
    ICD.dict = d; ICD.tables = []; ICD.files = [];
    icdIndex(); await icdSave(); icdApplyToApp();
    icdMsg(`ICD 사전을 가져왔습니다: 파라미터 ${d.list.length.toLocaleString()}개`, 'ok');
  } catch (e) { icdMsg(e.message, 'err'); }
}

/* ---------- 앱에 반영: 열 자동 판단 다시 · 화면 갱신 ---------- */
function icdApplyToApp(quiet) {
  if (S.files && S.files.length) {
    // 사람이 고르지 않은 항목(자동 판단·못 찾음)만 ICD 로 다시 판단
    mapForgetAuto();      // 자동 판단 · 못 찾음 항목만 비움 (mapstate.js)
    guessMapping(); renderMapping();
    if (!quiet && ICD.dict) { const m = icdMatchStats(); msg(`ICD 사전으로 열을 다시 판단했습니다: CSV 열 ${m.tot}개 중 ${m.hit}개를 ICD에서 찾음.`, 'ok'); }
  }
  renderIcd(); renderSideFoot && renderSideFoot();
}
function icdMatchStats() {
  let tot = 0, hit = 0; const miss = [], found = [];
  for (const [fi, F] of (S.files || []).entries()) {
    if (!isRep(F)) continue;
    for (const h of F.headers) {
      if (TIME_LIKE.test(h) && !icdFind(h)) continue;
      tot++; const e = icdFind(h);
      if (e) { hit++; found.push([fi, h, e]); } else miss.push(h);
    }
  }
  return { tot, hit, miss, found };
}

/* ---------- 화면 ---------- */
function icdMsg(t, cls = '') { const el = $('#icdMsg'); if (el) { el.textContent = t; el.className = 'icdmsg ' + cls; } if (cls === 'err' || cls === 'ok') msg(t, cls === 'err' ? 'err' : 'ok'); }
const ICD_USE = { param: '파라미터', enum: '열거값', none: '쓰지 않음' };
function renderIcd() {
  if (!$('#tab-icd')) return;
  const D = ICD.dict;
  $('#icdState').innerHTML = D
    ? `<b>${esc(D.files.map(f => f.name).join(', ') || '(가져온 사전)')}</b> · 파라미터 <b>${D.list.length.toLocaleString()}</b>개 · 열거값 묶음 ${D.nEnumGroups || 0}개 · 만든 때 ${esc(ofcDate(D.made || '', true))}
       ${ICD.saved === false ? ' · <span class="bad">브라우저에 저장하지 못함(파일로 저장하세요)</span>' : ' · 이 PC에 저장됨(다음에 자동으로 씀)'}`
    : '불러온 ICD 사전이 없습니다.';
  $('#icdSaveJson').disabled = $('#icdClear').disabled = !D;
  // 표 구성
  const T = ICD.tables;
  $('#icdTablesCard').style.display = T.length ? '' : 'none';
  if (T.length) {
    const linked = ICD.files.flatMap(f => f.linked || []);
    $('#icdTables').innerHTML = `<tr><th>표</th><th class="num">행</th><th class="num">열</th><th>쓰임</th><th>알아낸 열 (역할 = 열 이름)</th><th></th></tr>` + T.map((t, i) => {
      const R = t.use === 'enum' ? t.eroles : t.roles, DEF = t.use === 'enum' ? ICD_EROLES : ICD_ROLES;
      const chips = t.use === 'none' ? '<span class="muted">-</span>' : Object.keys(DEF).filter(r => R[r]).map(r => `<span class="chip">${DEF[r][0]} = ${esc(R[r])}</span>`).join(' ');
      return `<tr><td>${esc(t.name)}${ICD.files.length > 1 ? ` <span class="muted">${esc(t.file)}</span>` : ''}</td><td class="num">${t.rows.toLocaleString()}</td><td class="num">${t.cols.length}</td>
        <td><select data-icduse="${i}">${Object.entries(ICD_USE).map(([k, v]) => `<option value="${k}"${t.use === k ? ' selected' : ''}>${v}</option>`).join('')}</select></td>
        <td>${chips}</td><td>${t.use !== 'none' ? `<button class="btn sub" data-icded="${i}">열 바꾸기</button>` : ''}</td></tr>`;
    }).join('') + (linked.length ? `<tr><td colspan="6" class="hint">다른 파일에 연결된 표(${esc(linked.join(', '))})는 읽지 못합니다. 그 원본 Access 파일을 같이 여세요.</td></tr>` : '');
    const ei = ICD.editing;
    const t = T[ei];
    if (t && t.use !== 'none') {
      const DEF = t.use === 'enum' ? ICD_EROLES : ICD_ROLES, R = t.use === 'enum' ? t.eroles : t.roles;
      $('#icdRoleEd').innerHTML = `<div class="rwy"><b>${esc(t.name)}</b> 열 역할 <span class="hint">(앞 3행 미리보기)</span>
        <div class="roles">${Object.entries(DEF).map(([r, [lab]]) => `<label>${lab} <select data-icdrole="${r}"><option value="">(없음)</option>${t.cols.map(c => `<option${R[r] === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`).join('')}</div>
        <div style="overflow:auto;margin-top:6px"><table class="cur"><tr>${t.cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr>${t.sample.slice(0, 3).map(r => `<tr>${t.cols.map(c => `<td>${esc(icdStr(r[c])).slice(0, 40)}</td>`).join('')}</tr>`).join('')}</table></div>
        <div style="margin-top:6px"><button class="btn" id="icdRebuild">이대로 사전 다시 만들기</button> <button class="btn sub" id="icdEdClose">닫기</button></div></div>`;
    } else $('#icdRoleEd').innerHTML = '';
  }
  // CSV ↔ ICD 연결
  const m = D && S.files && S.files.length ? icdMatchStats() : null;
  $('#icdMatch').innerHTML = !D ? '<span class="muted">ICD 사전을 먼저 여세요.</span>' : !m ? '<span class="muted">시험 CSV 를 열면 열 이름을 사전에서 찾아 연결합니다.</span>'
    : `<p>CSV 열 <b>${m.tot}</b>개 중 <b>${m.hit}</b>개를 ICD에서 찾았습니다${m.tot ? ` (${f(m.hit / m.tot * 100, 0)}%)` : ''}.
       ${m.miss.length ? `<br><span class="hint">못 찾은 열: ${esc(m.miss.slice(0, 40).join(', '))}${m.miss.length > 40 ? ` 외 ${m.miss.length - 40}개` : ''}</span>` : ''}</p>`;
  renderIcdList();
}
function renderIcdList() {
  const el = $('#icdList'); if (!el) return;
  const D = ICD.dict;
  if (!D) { el.innerHTML = ''; return; }
  const q = ($('#icdQ').value || '').trim().toLowerCase(), only = $('#icdOnlyCsv').checked;
  const inCsv = new Map();
  if (S.files && S.files.length) for (const [fi, h, e] of icdMatchStats().found) if (!inCsv.has(e)) inCsv.set(e, ref(fi, h));
  const words = q.split(/\s+/).filter(Boolean);
  const hits = [];
  const src = only ? [...inCsv.keys()] : D.list;
  for (const e of src) {
    if (words.length) { const s = `${e.n} ${e.id} ${e.d} ${e.u} ${e.m}`.toLowerCase(); if (!words.every(w => s.includes(w))) continue; }
    hits.push(e); if (hits.length >= 500) break;
  }
  const mapped = new Map(Object.entries(S.map || {}).filter(([, r]) => r).map(([k, r]) => [r, k]));
  el.innerHTML = `<div class="hint" style="margin:0 0 4px">${hits.length >= 500 ? '앞 500개만 보입니다. 검색어를 더 넣으세요.' : `${hits.length}개`}</div>
    <table><tr><th>약어</th><th>ID</th><th>설명</th><th>단위</th><th class="num">최소</th><th class="num">최대</th><th class="num">LSB</th><th>열거값</th><th>메시지</th><th>CSV</th></tr>${hits.map(e => {
      const r = inCsv.get(e), asg = r && mapped.get(r);
      const csv = !r ? '' : asg ? `<span class="chip">${esc(FIELD[asg] ? FIELD[asg].label : asg)}</span>` : `<label class="chk" style="margin:0"><input type="checkbox" data-icdx="${esc(r)}"${S.extras.includes(r) ? ' checked' : ''}> 추가 신호</label>`;
      const en = e.e ? Object.entries(e.e).slice(0, 4).map(([v, x]) => `${v}=${x}`).join(', ') + (Object.keys(e.e).length > 4 ? ` … (${Object.keys(e.e).length})` : '') : '';
      return `<tr><td><b>${esc(e.n)}</b></td><td class="muted">${esc(e.id)}</td><td>${esc(e.d)}</td><td>${esc(e.u)}</td><td class="num">${Number.isFinite(e.lo) ? +e.lo.toPrecision(6) : ''}</td><td class="num">${Number.isFinite(e.hi) ? +e.hi.toPrecision(6) : ''}</td>
        <td class="num">${Number.isFinite(e.k) ? +e.k.toPrecision(6) : ''}</td><td class="hint">${esc(en)}</td><td class="muted">${esc(e.m)}</td><td>${csv}</td></tr>`;
    }).join('')}</table>`;
}
function bindIcd() {
  const inp = $('#icdFile');
  inp.onchange = () => { if (inp.files.length) icdOpen(inp.files); inp.value = ''; };
  $('#icdSaveJson').onclick = icdExportJson;
  $('#icdClear').onclick = () => { if (confirm('ICD 사전을 이 PC에서 지울까요?')) icdClear(); };
  $('#icdQ').oninput = () => { clearTimeout(ICD._qt); ICD._qt = setTimeout(renderIcdList, 150); };
  $('#icdOnlyCsv').onchange = renderIcdList;
  const drop = $('#tab-icd');
  drop.addEventListener('dragover', e => { e.preventDefault(); });
  drop.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); if (e.dataTransfer.files.length) icdOpen(e.dataTransfer.files); });
  $('#tab-icd').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.icduse !== undefined) { const T = ICD.tables[+t.dataset.icduse]; T.use = t.value; ICD.editing = T.use === 'none' ? null : +t.dataset.icduse; icdBuild(); }
    if (t.dataset.icdrole !== undefined) { const T = ICD.tables[ICD.editing]; (T.use === 'enum' ? T.eroles : T.roles)[t.dataset.icdrole] = t.value || undefined; }
    if (t.dataset.icdx !== undefined) {
      const r = t.dataset.icdx;
      extrasToggle(r, t.checked);
      renderExtraList(); readMapping();
    }
  });
  $('#tab-icd').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.icded !== undefined) { ICD.editing = ICD.editing === +b.dataset.icded ? null : +b.dataset.icded; renderIcd(); }
    if (b.id === 'icdRebuild') icdBuild();
    if (b.id === 'icdEdClose') { ICD.editing = null; renderIcd(); }
  });
}
