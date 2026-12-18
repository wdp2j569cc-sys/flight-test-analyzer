// @ts-check
'use strict';
/* 열 지정 상태 (v0.68, mapping.js 화면에서 떼어 냄 — docs/architecture-review.md 안 K)
 * 열 참조 = "파일번호::열이름". 저장은 열 이름으로만 해서, 파일 이름이 시험마다 달라도 같은 열 이름이면 다시 찾음.
 * 화면(DOM)을 읽지 않음 — 계산 쪽(redund · validity · analyze · icd)이 화면 파일 mapping.js 에 기대지 않게. 화면에서 읽는 것은 mapping.js readMapping */
/* 열 구성이 같은 파일(시간대별로 나뉜 기록 등)은 한 묶음으로 보고 시간 순으로 이어 붙임 */
/* 0.92.3: 묶음은 파일 목록 · 이어 붙이기 설정이 바뀔 때만 한 번 계산 (전에는 부를 때마다 모든 파일의 열 이름을 이어 비교해 파일 수의 제곱으로 느려짐) */
/* 0.94.6: 열 이름 열쇠는 파일 객체(S.files 주인 main.js)에 쓰지 않고 여기 WeakMap 에 기억 */
const GKEY = new WeakMap();
const gkey = F => { let k = GKEY.get(F); if (k === undefined) GKEY.set(F, k = F.headers.join('\u0001')); return k; };
let GRP = null;
function grpOf() {
  const fs = S.files, cs = !!S.cfg.concatSame;
  if (GRP && GRP.fs === fs && GRP.cs === cs && GRP.list.length === fs.length && GRP.list.every((F, i) => F === fs[i])) return GRP.m;
  const by = new Map(), m = new Map();
  for (const F of fs) { const k = cs ? gkey(F) : F; if (!by.has(k)) by.set(k, []); by.get(k).push(F); m.set(F, by.get(k)); }
  GRP = { fs, cs, list: fs.slice(), m };
  return m;
}
function members(F) { return grpOf().get(F) || [F]; }
const isRep = F => members(F)[0] === F;
function groupName(F) { const m = members(F); return m.length > 1 ? `${m[0].name} 외 ${m.length - 1}개(이어 붙임)` : F.name; }
const ref = (fi, h) => `${fi}::${h}`;
function unref(r) {
  if (!r) return null;
  const k = r.indexOf('::'), F = S.files[+r.slice(0, k)], h = r.slice(k + 2);
  if (!F) return null;
  const ci = F.headers.indexOf(h);
  return ci < 0 ? null : { F, fi: +r.slice(0, k), h, ci };
}
function findRef(h) { const fi = S.files.findIndex(F => isRep(F) && F.headers.includes(h)); return fi < 0 ? '' : ref(fi, h); }
/* 지금 열 지정(S.map · S.tmap · S.umap · S.extras · S.red2 · S.val2 · 파일 시간 열)을 열 이름으로 저장 (화면 readMapping 이 읽은 뒤 부름) */
/* 지금 열 지정을 저장 꼴로 (v0.70: 저장 안 하고 값만 — 기록 · 다시 분석 알림이 씀) */
function mappingOf() {
  const name = r => unref(r)?.h || '';
  const prev = loadLS('fta.mapping', {});
  return {
    map: Object.fromEntries(Object.entries(S.map).map(([k, r]) => [k, name(r)])),
    tmap: Object.fromEntries(Object.entries(S.tmap).map(([k, r]) => [k, name(r)])),
    units: Object.fromEntries(Object.entries(S.umap || {}).filter(([k]) => S.map[k])),
    res: cleanRes(resTab()),          // 열 분해능 (icd.js) — 빠뜨리면 다시 열 때 사라짐
    extras: S.extras.map(name),
    map2: Object.fromEntries(Object.entries(S.red2 || {}).map(([k, r]) => [k, r === 'none' ? 'none' : name(r)]).filter(([, v]) => v)),
    mapv: Object.fromEntries(Object.entries(S.val2 || {}).map(([k, r]) => [k, r === 'none' ? 'none' : name(r)]).filter(([, v]) => v)),
    ftime: [...new Set([...S.files.map(F => F.tcol).filter(Boolean), ...(prev.ftime || [])])].slice(0, 20),
    foff: Object.assign({}, prev.foff, Object.fromEntries(S.files.filter(F => F.tcol).map(F => [F.tcol, F.toff || 0]))),
  };
}
/* 이중 계통 · 유효 비트 참조 열 (S.red2 · S.val2) 하나 바꾸기 (0.94.5): 값이 비면 지움 */
function mapRefSet(w, k, v) { S[w] = S[w] || {}; if (v) S[w][k] = v; else delete S[w][k]; }
function resetMapping() { S.map = {}; S.tmap = {}; S.extras = []; S.umap = {}; S.guess = {}; S.uDef = {}; }
// 더 볼 열 켜기 · 끄기 (열 지정 표 · ICD 목록)
function extrasToggle(r, on) { if (on) { if (!S.extras.includes(r)) S.extras.push(r); } else S.extras = S.extras.filter(x => x !== r); }
function saveMapping() { saveLS('fta.mapping', mappingOf()); }

/* ==================== 열 지정 바꾸기 (0.90.9, 기술 부채 §37 항목 5) ====================
 * S.map · S.tmap · S.umap · S.guess · S.uDef 를 바꾸는 곳은 이 파일뿐 (정적 시험 8 이 다른 파일의 쓰기를 막음).
 * 다른 파일은 아래 함수를 부름: guessMapping (자동 판단) · mapFromUi (화면 표 읽기) · mapUserPick (직접 지정) ·
 * mapForgetAuto (ICD 로 다시 판단하기 전) · mapUnitAuto (속도 단위 자동 바꿈) · setAutoTmap (항목별 시간 열) */
function mapFromUi(map, tmap, units) {      // [[키, 값], ...] (mapping.js readMapping 이 화면에서 읽어 넘김)
  for (const [k, v] of map) S.map[k] = v;
  for (const [k, v] of tmap) S.tmap[k] = v;
  for (const [k, v] of units) S.umap[k] = v;
}
function mapUserPick(k) {      // 사람이 열 지정 표에서 고름: 근거 '직접', 이름의 단위, 같은 열을 쓰던 다른 항목은 비움
  const u = unref(S.map[k]), fd = FIELD[k];
  if (!u) { delete S.guess[k]; return; }
  const H = headerInfo(u.h);
  S.guess[k] = { conf: '직접', why: ['직접 지정'].concat(H.unit ? [`이름의 단위 ${H.unit[1]}`] : []) };
  if (fd.qty) { S.umap[k] = H.unit && H.unit[0] === fd.qty ? H.unit[1] : defUnitOf(fd); S.uDef = S.uDef || {}; if (H.unit) delete S.uDef[k]; else S.uDef[k] = S.umap[k]; }
  for (const fd2 of FIELDS) if (fd2.key !== k && S.map[fd2.key] === S.map[k]) { S.map[fd2.key] = ''; delete S.guess[fd2.key]; }
}
function mapForgetAuto() {      // 사람이 고르지 않은 항목(자동 판단 · 못 찾음)만 비움
  for (const fd of FIELDS) {
    const g = S.guess && S.guess[fd.key];
    if (!S.map[fd.key] || (g && (g.conf === '높음' || g.conf === '보통'))) { S.map[fd.key] = ''; S.tmap[fd.key] = ''; if (S.guess) delete S.guess[fd.key]; }
  }
}
function mapUnitAuto(keys, unit) { S.uDef = S.uDef || {}; for (const k of keys) { S.umap[k] = unit; S.uDef[k] = unit; } }
function setAutoTmap(key) {      // 기본 시간 열과 다른 열이 더 맞으면 그 열을 미리 골라 둠
  const u = unref(S.map[key]); if (!u) return;
  const tc = autoTime(u.F, u.ci);
  S.tmap[key] = tc >= 0 && u.F.headers[tc] !== u.F.tcol ? ref(u.fi, u.F.headers[tc]) : '';
}
function guessMapping(fresh = false) {
  const saved = fresh ? {} : loadLS('fta.mapping', {});
  // 파일별 기본 시간 열
  S.files.forEach((F, i) => {
    if (F.tcol && F.headers.includes(F.tcol)) return;
    fileTimeCol(i, (saved.ftime || []).find(h => F.headers.includes(h)) || guessTimeCol(F.headers) || '');
  });
  const used = new Set();
  for (const [fi, F] of S.files.entries()) if (F.tcol) used.add(ref(fi, F.tcol));
  const valid = r => !!unref(r);
  S.guess = S.guess || {}; S.umap = S.umap || {};
  for (const fd of FIELDS) {
    if (!valid(S.map[fd.key])) { S.map[fd.key] = ''; delete S.guess[fd.key]; }
    if (!valid(S.tmap[fd.key])) S.tmap[fd.key] = '';
    if (!S.map[fd.key] && saved.map?.[fd.key]) {
      S.map[fd.key] = findRef(saved.map[fd.key]);
      if (S.map[fd.key]) { S.guess[fd.key] = { conf: '저장', why: ['지난번에 지정한 열 이름'] }; if (saved.units?.[fd.key]) S.umap[fd.key] = saved.units[fd.key]; }
    }
    if (!S.tmap[fd.key] && saved.tmap?.[fd.key] && S.map[fd.key]) {
      const u = unref(S.map[fd.key]); if (u.F.headers.includes(saved.tmap[fd.key])) S.tmap[fd.key] = ref(u.fi, saved.tmap[fd.key]);
    }
    if (S.map[fd.key]) used.add(S.map[fd.key]);
  }
  fuelToFus('지난번 연료량 전체 열');      // 0.90.5 · 0.90.6: 동체 탱크 열이 '연료량 전체'로 잡혀 저장된 것 → 동체(중앙) 탱크
  // 나머지는 열 이름·단위·값으로 판단 (params.js)
  const done = new Set(FIELDS.filter(fd => S.map[fd.key]).map(fd => fd.key));
  const ids = identifyColumns(S.files.map(F => ({ headers: F.headers, sample: F.sample, rep: isRep(F) })), used, ref, done);
  S.stanag = ids._stanag;
  for (const fd of FIELDS) {
    const g = ids[fd.key]; if (S.map[fd.key] || !g) continue;
    S.map[fd.key] = g.ref; S.guess[fd.key] = g; used.add(g.ref);
    S.umap[fd.key] = g.unit || defUnitOf(fd);
    S.uDef = S.uDef || {}; if (g.unit) delete S.uDef[fd.key]; else if (fd.qty) S.uDef[fd.key] = S.umap[fd.key];
  }
  fuelToFus('연료량 열');
  for (const fd of FIELDS) if (fd.qty && !S.umap[fd.key]) { S.umap[fd.key] = defUnitOf(fd); (S.uDef = S.uDef || {})[fd.key] = S.umap[fd.key]; }
  for (const fd of FIELDS) if (S.map[fd.key] && !S.tmap[fd.key]) setAutoTmap(fd.key);
  S.extras = S.extras.filter(r => valid(r) && isRep(unref(r).F) && !Object.values(S.map).includes(r));
  S.red2 = {}; for (const [k, h] of Object.entries(saved.map2 || {})) { const r = h === 'none' ? 'none' : findRef(h); if (r) S.red2[k] = r; }
  S.val2 = {}; for (const [k, h] of Object.entries(saved.mapv || {})) { const r = h === 'none' ? 'none' : findRef(h); if (r) S.val2[k] = r; }
  for (const h of saved.extras || []) { const r = findRef(h); if (r && !S.extras.includes(r) && !Object.values(S.map).includes(r)) S.extras.push(r); }
}
/* 0.90.6 (0.90.9 에 mapping.js 에서 옮김): 좌 · 우 탱크 열이 있으면 '연료량' 열은 동체(중앙) 탱크 (총 연료량 = 좌 + 우 + 동체 는 analyze.js 가 합성).
   이름에 동체 · fus · body 가 있어도 동체 탱크. 동체 탱크 열이 이미 따로 있으면 그대로 둠 */
function fuelToFus(why) {
  const u = S.map.fuel && unref(S.map.fuel); if (!u || !fuelTanksOn(k => !!S.map[k], { fuelName: u.h }).fusFromFuel) return;      // 규칙: params.js fuelTanksOn
  S.map.fuel_c = S.map.fuel; S.map.fuel = ''; S.guess.fuel_c = { conf: (S.guess.fuel && S.guess.fuel.conf) || '저장', why: [`${why} → 연료량 동체 (좌 · 우 탱크와 함께 총 연료량)`] }; delete S.guess.fuel;
  if (S.umap.fuel) S.umap.fuel_c = S.umap.fuel; if (S.tmap.fuel) { S.tmap.fuel_c = S.tmap.fuel; S.tmap.fuel = ''; }
}
/* 항목 열의 값 바꾸기: 열 분해능 · ICD LSB·오프셋 (원시 → 공학값) → 단위 칸 단위 → 기준 단위. 이중 계통 #2 열도 그 열의 분해능으로 (v0.44.2). 0.94.9: report.js 에서 옮김 (열 지정 상태 S.umap 을 읽는 곳, 구조 검토 §40 안 4) */
function fieldConv(fd, r) {
  let cv = fd.qty && S.umap[fd.key] ? UNITS[fd.qty].list[S.umap[fd.key]] : null, from = S.umap[fd.key];
  const sc = colScale(r);
  if (sc) { const c = cv || [1, 0]; cv = [sc[0] * c[0], sc[1] * c[0] + c[1]]; from = `${scaleTxt(r, sc)}${S.umap[fd.key] ? ' ' + S.umap[fd.key] : ''}`; }
  return cv && (cv[0] !== 1 || cv[1] !== 0) ? { k: cv, from } : null;
}
