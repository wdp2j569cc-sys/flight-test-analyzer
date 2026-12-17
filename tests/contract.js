'use strict';
/* MATLAB 기록 약속 (matlab/fta_contract.json) 확인 — 회귀 시험 · 단위 시험이 같이 씀 (v0.69).
 * fields: 경로 → 생긴 버전. a.b = 칸, a[] = 목록의 모든 항목, a.* = 이름 자유. 부모가 없거나 null 이면 그 아래는 안 봄.
 * MATLAB 쪽 같은 확인: matlab/private/contract_missing.m */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const CONTRACT = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_contract.json'), 'utf8'));

const verNum = v => String(v || '0').split('.').map(Number).reduce((a, x, i) => a + (x || 0) * [1e6, 1e3, 1][i], 0);

/* 기록에서 빠진 경로 목록 — 기록의 appVersion 보다 늦게 생긴 경로는 안 봄 */
function fieldsMissing(rec, C = CONTRACT) {
  const miss = [], rv = verNum(rec && rec.appVersion);
  for (const [p, since] of Object.entries(C.fields)) {
    if (verNum(since) > rv) continue;
    const segs = p.split('.'), last = segs.pop();
    if (last === '*') continue;
    let objs = [rec];
    for (const s of segs) {
      const arr = s.endsWith('[]'), k = arr ? s.slice(0, -2) : s;
      objs = objs.flatMap(o => { const v = o[k]; return arr ? (Array.isArray(v) ? v : []) : [v]; }).filter(o => o && typeof o === 'object');
    }
    const arr = last.endsWith('[]'), k = arr ? last.slice(0, -2) : last;
    if (objs.some(o => !(k in o))) miss.push(p);
  }
  return miss;
}

/* 판정 줄 값 · 판정 항목 (when: 'always' 기본 · 'wind' · 'usar' · 'usarWind' · 'weight') */
function verdictMissing(rec, when, C = CONTRACT) {
  const miss = [];
  for (const v of rec.verdict || []) if (!C.verdictValues.includes(v.verdict)) miss.push('판정 값 ' + v.verdict);
  for (const it of C.verdictItems.filter(x => when.includes(x.when))) {
    const evOk = v => it.ev === '*' || (it.ev === 'to' ? v.ev.startsWith(C.eventNames.to) : it.ev === 'ld' ? v.ev.startsWith(C.eventNames.ld) : v.ev === it.ev);
    const itOk = v => it.match === 'prefix' ? v.item.startsWith(it.item) : v.item.includes(it.item);
    if (!(rec.verdict || []).some(v => evOk(v) && itOk(v))) miss.push(`판정 항목 ${it.ev} '${it.item}'`);
  }
  return miss;
}

/* + 기록 missing (v0.69: HTML 이 계산하다 오류 난 칸) 이 비어 있지 않으면 그 칸들 — 시험 자료에서는 없어야 함 */
function contractMissing(rec, when = ['always'], C = CONTRACT) {
  return [...new Set([...fieldsMissing(rec, C), ...verdictMissing(rec, when, C), ...(rec.missing || []).map(m => `계산 오류 ${m.field}: ${m.error}`)])];
}

/* MATLAB 코드(.m, 자체 시험 빼고)에 나오는 이름 중 기록 키인 것이 약속(fields 의 이름 · notRecord)에 다 있는지 — 없는 이름과 파일.
 * recs: 기록 키를 모을 기록들 (예제 · 회귀 기록). profile.cfg · profile.mapping 속은 설정 표(matlab-defaults --check)가 맡음 */
function matlabUnknownNames(recs, C = CONTRACT) {
  const free = new Set(['profile.cfg', 'profile.mapping', ...[...Object.keys(C.fields), ...Object.keys(C.notRecord)].filter(p => p.endsWith('.*')).map(p => p.slice(0, -2).replace(/\[\]/g, ''))]);
  const keys = new Set(), walk = (o, p) => {          // free = 이름이 자료에서 오는 칸 (a.* · 설정 표) — 그 속 이름은 안 모음
    if (Array.isArray(o)) return o.forEach(x => walk(x, p));
    if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { const q = p ? p + '.' + k : k; if (free.has(q)) continue; keys.add(k); walk(v, q); }
  };
  recs.forEach(r => walk(r, ''));
  const known = new Set([...Object.keys(C.fields).flatMap(p => p.split('.').map(s => s.replace(/\[\]$/, ''))), ...Object.keys(C.notRecord)]);
  const M = path.join(ROOT, 'matlab'), files = [...fs.readdirSync(M).filter(f => f.endsWith('.m')).map(f => path.join(M, f)),
    ...fs.readdirSync(path.join(M, 'private')).filter(f => f.endsWith('.m')).map(f => path.join(M, 'private', f))].filter(f => !/(fta_selftest|selftest_\w+|stsample|stlong)\.m$/.test(f));
  const out = {};
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8').replace(/%.*$/mg, '');
    for (const m of s.matchAll(/\.([A-Za-z]\w*)\b|'([A-Za-z]\w*)'/g)) {
      const k = m[1] || m[2];
      if (keys.has(k) && !known.has(k)) (out[k] = out[k] || new Set()).add(path.basename(f));
    }
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
}

module.exports = { CONTRACT, verNum, fieldsMissing, verdictMissing, contractMissing, matlabUnknownNames };
