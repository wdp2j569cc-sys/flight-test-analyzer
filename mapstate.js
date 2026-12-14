'use strict';
/* 열 지정 상태 (v0.68, mapping.js 화면에서 떼어 냄 — docs/architecture-review.md 안 K)
 * 열 참조 = "파일번호::열이름". 저장은 열 이름으로만 해서, 파일 이름이 시험마다 달라도 같은 열 이름이면 다시 찾음.
 * 화면(DOM)을 읽지 않음 — 계산 쪽(redund · validity · analyze · icd)이 화면 파일 mapping.js 에 기대지 않게. 화면에서 읽는 것은 mapping.js readMapping */
/* 열 구성이 같은 파일(시간대별로 나뉜 기록 등)은 한 묶음으로 보고 시간 순으로 이어 붙임 */
const gkey = F => F.headers.join('\u0001');
function members(F) { return S.cfg.concatSame ? S.files.filter(G => gkey(G) === gkey(F)) : [F]; }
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
function resetMapping() { S.map = {}; S.tmap = {}; S.extras = []; S.umap = {}; S.guess = {}; S.uDef = {}; }
// 더 볼 열 켜기 · 끄기 (열 지정 표 · ICD 목록)
function extrasToggle(r, on) { if (on) { if (!S.extras.includes(r)) S.extras.push(r); } else S.extras = S.extras.filter(x => x !== r); }
function saveMapping() { saveLS('fta.mapping', mappingOf()); }
