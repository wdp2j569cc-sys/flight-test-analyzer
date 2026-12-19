'use strict';
/* 단위 시험 묶음: pipeline.js · validity.js · tdBoxOn · quality.js · 화면 없이 (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
section('pipeline.js 다시 계산 순서 (v0.82)');
{
  const P = c => X.pipePlan(c);
  is('새 자료: 모든 단계를 표 순서대로', P({ data: true }), ['events', 'fuel', 'perf', 'derived', 'tools', 'cmdresp', 'modes', 'quality']);
  is('자동이륙 방식(atoMode) 바꿈: 이착륙 → 연료 · 성능 → 계산 신호(식이 ff_kg 를 볼 수 있음) → 모드 → 품질 (도구 초기화는 안 함)', P({ cfg: ['atoMode'] }), ['events', 'fuel', 'perf', 'derived', 'cmdresp', 'modes', 'quality']);
  is('0.94.0: 계산 신호를 다시 만들면 명령 오차 e:* 도 다시 · 조종방식 전환 기준(mtWin) → 전환 표만 · 허용 오차(cmdTolAlt) → 다시 그리기만', [P({ cfg: ['mtWin'] }), P({ cfg: ['cmdTolAlt'] })].map(x => x.join()), ['cmdresp', '']);
  is('v0.82.3: 사용자 식 → 계산 신호만 · 성능 입력(cruVs) → 성능 · 계산 신호(v0.82.7: 식이 p:* 를 볼 수 있음) · 공역 → 품질만', [P({ cfg: ['formulas'] }), P({ cfg: ['cruVs'] }), P({ cfg: ['airspaces'] })].map(x => x.join()), ['derived,cmdresp', 'perf,derived,cmdresp', 'quality']);
  { const sp = vm.runInContext('CFG_SPEC', ctx), perfK = Object.keys(sp).filter(k => /^성능:/.test(sp[k].l || '')), st = X.PIPE_STAGES, onStage = new Set(st.flatMap(s => s.cfg)), memoK = new Set(Object.values(X.PIPE_MEMOS).flat());
    is('성능 단계 키 = cfg.js 의 \'성능:\' 설정 전부', st.find(s => s.name === 'perf').cfg.slice().sort(), perfK.sort());
    // 설정 키 분류 일관성: 단계를 다시 돌리는 키는 화면에서 바로 반영(live · view)이거나 지정 화면(atoMode · formulas)에서만 바뀜 — 다시 분석 알림 키와 섞이지 않음
    is('단계 키는 모두 live · view 이거나 지정 화면 키 (atoMode · formulas)', [...onStage].filter(k => !(sp[k] && (sp[k].live || sp[k].view)) && !['atoMode', 'formulas'].includes(k)), []);
    is('기억 키는 모두 CFG_SPEC 에 있음', [...memoK].filter(k => !(k in sp)), []); }
  is('판정 기준 키(accToRoll)만 바꿈: 다시 돌릴 단계 없음 (화면만 다시 그림)', P({ cfg: ['accToRoll'] }), []);
  is('빈 변경 · 없는 변경: 없음', JSON.stringify([P({}), P(null)]), '[[],[]]');
  const S0 = X.PIPE_STAGES, names = S0.map(s => s.name), spec = vm.runInContext('CFG_SPEC', ctx);
  is('단계 표: 이름 겹침 없음 · after 는 앞 단계만 · cfg 키는 모두 CFG_SPEC 에 있음 (사용자 식 formulas 는 cfg.js cleanCfg 가 따로 다룸)',
    [new Set(names).size === names.length, S0.every((s, i) => s.after.every(a => names.indexOf(a) > -1 && names.indexOf(a) < i)), S0.every(s => s.cfg.every(k => k in spec || k === 'formulas'))], [true, true, true]);
  is('단계 표: 모든 단계에 진행 글(label, 0.96.0 단계 사이 쉼에서 보임)', S0.every(s => typeof s.label === 'string' && s.label.length > 0), true);
  const log = [], st = [{ name: 'a', after: [], cfg: ['x'], run: () => log.push('a') }, { name: 'b', after: ['a'], cfg: [], run: () => log.push('b') }, { name: 'c', after: [], cfg: ['y'], run: () => log.push('c') }];
  is('recalc: 고른 단계만 표 순서대로 부르고 이름을 돌려줌', JSON.stringify([X.recalc({ cfg: ['x'] }, st), log]), '[["a","b"],["a","b"]]');
  // v0.82.1 계산 기억: 각 계산이 실제로 읽는 설정 키(Proxy 로 추적) ⊆ PIPE_MEMOS 표 — 빠뜨리면 설정을 바꿔도 낡은 결과가 남음
  const M = X.PIPE_MEMOS, used = (D, fn) => { const u = new Set(); fn(Object.assign({}, D, { cfg: new Proxy(D.cfg, { get: (o, k) => { if (typeof k === 'string') u.add(k); return o[k]; } }) })); return u; };
  const { D: F0 } = FL, DF = Object.assign({}, F0, { cfg: Object.assign({}, X.DEF_CFG, F0.cfg, { excTable: 'roll, -5, 5, 0' }) }), evF = X.computeEventsOn(DF);
  const gL = grid(40, () => {}), tL = new Float64Array(300).map((_, i) => 5 + i * 0.1), eL = { type: 'ld', pts: { D: { t: 5 } }, D: 50, E: 250, stop: null, bounce: { n: 1 }, rwy: X.rwyGeomOf(RWY), dir: 1 };
  const DL = { grid: gL, sig: { pitch: sig(tL, tL.map((t, i) => 3 * Math.sin(i / 6))), hdg: sig(tL, tL.map((t, i) => (350 + i / 5) % 360)) }, cfg: Object.assign({}, X.DEF_CFG, cfg0), st: null };
  const R = { unc: new Set(), att: new Set(), dyn: new Set(), exc: new Set(), acw: new Set() }, put = (n, u) => u.forEach(k => R[n].add(k));
  for (const e of [...evF.TO, ...evF.LD]) { put('unc', used(DF, d => X.eventUncOn(d, e))); put('att', used(DF, d => X.evAttitudeOn(e, d))); put('dyn', used(DF, d => X.ldDynOn(e, d))); }
  put('dyn', used(DL, d => X.ldDynOn(eL, d))); put('att', used(DL, d => X.evAttitudeOn(eL, d))); put('exc', used(DF, d => X.excResultOn(d)));
  for (const e of [...evF.TO, ...evF.LD]) put('acw', used(DF, d => X.acWindCalc(d, e)));
  is('계산 기억 표 PIPE_MEMOS: 불확도 · 자세 · 착륙 거동 · 한계 초과 · 이착륙 바람이 읽는 설정 키가 모두 표에 있음', Object.keys(R).map(n => [...R[n]].filter(k => !M[n].includes(k)).join() || 'ok'), ['ok', 'ok', 'ok', 'ok', 'ok']);
  is('바람 기억 표 acw: 이착륙 바람 계산이 읽는 키 = 표 (빠진 것도 남는 것도 없음)', [...R.acw].sort(), [...M.acw].sort());
  is('착륙 거동이 자기 편차 hdgVar 를 읽음 (0.82.0 까지 기억 키에서 빠짐)', R.dyn.has('hdgVar'), true);
  let n = 0; const own = {}, fn = () => ++n, c = Object.assign({}, X.DEF_CFG), D1 = { grid: gL, sig: {}, cfg: c, st: null };
  X.pipeMemo(own, 'unc', D1, fn); X.pipeMemo(own, 'unc', D1, fn); const a = n;
  X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { accToRoll: 1 }) }), fn); const b = n;
  X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { uGs: 9 }) }), fn); const d = n;
  X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { uGs: 9 }), grid: grid(1, () => {}) }), fn); const e = n;
  X.pipeMemoDrop(own); X.pipeMemo(own, 'unc', Object.assign({}, D1, { cfg: Object.assign({}, c, { uGs: 9 }), grid: grid(1, () => {}) }), fn);
  is('pipeMemo: 같으면 기억 · 표 밖 키(accToRoll)는 기억 · uGs 바꿈 → 다시 · 시간축 바뀜 → 다시 · 버림 → 다시', [a, b, d, e, n], [1, 1, 2, 3, 4]);
}

section('validity.js 값 고정 검사와 시간축 (v0.82.5, 기술 부채 §31 안 2)');
{
  // GS 10 km/h (느림) 가 1 s 비었을 때: 시간축 없음 → 공백 기준 max(5 × 0.1, 0.2) = 0.5 s 라 보간 안 함 → 움직임 판단 못 해 '움직임' 으로 봄.
  // 시간축 간격 1 s 를 주면 기준 2 s 라 이어서 10 km/h → '멈춤'. 그래서 분석은 시간축 없이 부름 (처음 · 다시 분석 같은 기준)
  const tt = Float64Array.from({ length: 41 }, (_, i) => i * 0.1).filter(t => t < 1.5 || t > 2.5), gs = sig(tt, tt.map(() => 10), { mdt: 0.1 });
  const Dz = { sig: { gs }, cfg: { maxGap: 0 }, grid: null }, D1 = Object.assign({}, Dz, { grid: { dt: 1 } });
  is('frzMovingOn: 시간축 없음 → 움직임으로 봄 · 시간축 1 s → 멈춤 (시간축에 따라 다름)', [X.frzMovingOn(Dz, 'alt_msl', 2), X.frzMovingOn(D1, 'alt_msl', 2)], [true, false]);
}

section('core.js 접지 목표 상자 tdBoxOn (v0.82.4, 기술 부채 §31 안 1)');
{
  const B = (c, x, y) => { const b = X.tdBoxOn(c, x, y); return [b.on, b.inside]; };
  is('조준점 300 ± 150, ± 10: 400 / 5 안 · 460 / 0 밖 · 300 / −11 밖', [B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, 400, 5), B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, 460, 0), B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, 300, -11)].map(String), ['true,true', 'true,false', 'true,false']);
  is('상자 크기 0 → 상자 없음 · 안/밖 없음 (조준점 0 이어도 크기가 있으면 상자 있음)', [B({ gsAim: 300, tdBoxAlong: 0, tdBoxCross: 10 }, 300, 0), B({ gsAim: 0, tdBoxAlong: 50, tdBoxCross: 10 }, 20, 0), B({ gsAim: 300, tdBoxAlong: 150, tdBoxCross: 10 }, NaN, 0)].map(String), ['false,', 'true,true', 'true,']);
}

section('quality.js 데이터 품질 점검 qualityOn(D) (v0.82.6, 기술 부채 §31 안 3)');
{
  // GS 100 Hz 20 s: 100 + 0.01·i 로 오르다 5~7 s 공백 (2 s) · 12 s 에 1600 (범위 밖 + 튐)
  const tt = [], vv = []; for (let i = 0; i <= 2000; i++) { const t = i / 100; if (t > 5 && t < 7) continue; tt.push(t); vv.push(i === 1200 ? 1600 : 100 + i * 0.01); }
  const gs = sig(Float64Array.from(tt), Float64Array.from(vv), { kind: 'cont', label: 'GS', hz: 100, mdt: 0.01, missT: 0, back: 0, dup: 0 });
  const g = grid(20, (t, v) => { v.gs = new Float64Array(t.length).fill(100); });
  const D = { grid: g, sig: { gs }, cfg: Object.assign({}, X.DEF_CFG), ev: { TO: [], LD: [], st: new Int8Array(g.N) }, emptySig: ['빈 열 (X)'] };
  const Q = X.qualityOn(D), r = Q.rows[0];
  is('신호 줄: GS · 범위 밖 1개 (경고) · 공백 1곳 2 s · 튐 1개', [r.sig, r.status, /범위 밖 1개/.test(r.note), /공백 1곳, 합 2\.\d s, 최대 2\.\d s/.test(r.note), /튐 1개/.test(r.note)], ['GS', '경고', true, true, true]);
  is('값 0개 열은 경고 줄 · 합계 = 경고 2 · 주의 0', [Q.rows.some(x => x.sig === '빈 열 (X)' && x.status === '경고'), Q.summary.warn, Q.summary.caution], [true, 2, 0]);
  const Q2 = X.qualityOn(Object.assign({}, D, { icdLim: k => k === 'gs' ? [0, 150, 'km/h'] : null, extra: [add => add('교차', '추가 점검', '-', '주의', '시험')], fmt: t => 'T' + t }));
  is('ICD 범위 · 덧붙인 점검 · 시각 글 fmt 를 D 로 받음', [/ICD 범위 0~150 km\/h 밖/.test(Q2.rows[0].note), Q2.rows.some(x => x.sig === '추가 점검'), /처음 T12/.test(Q2.rows[0].note)], [true, true, true]);
  { const D2 = Object.assign({}, D, { icdLim: k => k === 'gs' ? [0, 150, 'km/h'] : null, fmt: t => 'T' + t }), it = X.qualitySteps(D2); let n = 0, r2 = it.next(); while (!r2.done) { n++; r2 = it.next(); }
    is('qualitySteps (0.96.1): 신호 · 점검 묶음마다 멈춤 · 결과는 qualityOn 과 같음', [n >= X.QC_CHECKS.length, JSON.stringify(r2.value) === JSON.stringify(X.qualityOn(D2))], [true, true]); }
}

section('전역 S · 화면 없이 돎');
throwsNoS('vm 안에 S 와 document 가 없음 (시험한 함수가 쓰지 않았다는 뜻)', () => { if (vm.runInContext('typeof S', ctx) !== 'undefined' || vm.runInContext('typeof document', ctx) !== 'undefined') throw new Error('S 있음'); });
};
