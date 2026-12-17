'use strict';
/* 단위 시험 묶음: cfg.js 설정 표 · MATLAB 기본값 (0.94.10, tests/unit/run.js 에서 나눔 — 구조 검토 §40 안 6). 실행기: tests/unit/run.js */
/* eslint-disable no-unused-vars */
module.exports = H => {
  const { X, is, section, throwsNoS, grid, DT, LA, LO, RWY, at, cfg0, sig, FL, fs, path, vm, ctx, ROOT } = H;
section('cfg.js 설정 표 CFG_SPEC (v0.57) — 표 하나에서 기본값 · 고를 값 · 범위 · 정리');
{
  const SP = X.CFG_SPEC, K = Object.keys(SP);
  is('키마다 기본값 있음 · 고를 값 목록에 기본값이 들어 있음 · 기본값이 범위 안', JSON.stringify([K.every(k => 'd' in SP[k]), K.filter(k => SP[k].e && !SP[k].e.includes(SP[k].d)), K.filter(k => SP[k].r && !(SP[k].d >= SP[k].r[0] && SP[k].d <= SP[k].r[1]))]), '[true,[],[]]');
  is('DEF_CFG · CFG_ENUM · CFG_LABEL · CMP_SKIP 이 표에서 나옴', [Object.keys(X.DEF_CFG).length === K.length, X.CFG_ENUM.legendPos.join(), X.CFG_LABEL.rollGs, X.CMP_SKIP.includes('legendPos') && X.CMP_SKIP.includes('theme') && !X.CMP_SKIP.includes('rollGs')], [true, 'tr,tl,out', 'GS 기준값(km/h)', true]);
  const c = X.cleanCfg({ figPt: 99, windH: 0.1, gustSec: 99, rtoGs: -3, legendPos: 'zz', rollGs: 'abc', atoMode: '0x52', excTable: 'x'.repeat(5000), tileUrl: 'javascript:alert(1)' });
  is('cleanCfg: 범위(그림 글자 40 · 풍속계 높이 5 ft · 돌풍 30 s · 0 미만 → 0) · 모르는 값 → 기본 · 글자 → 기본 · 16진 → 10진 · 글자 수 · 주소', [c.figPt, c.windH, c.gustSec, c.rtoGs, c.legendPos, c.rollGs, c.atoMode, c.excTable.length, c.tileUrl], [40, 1.524, 30, 0, 'tr', 30, '82', 4000, X.DEF_CFG.tileUrl]);
  is('바로 반영(live) · 판정 다시 그림(vd) 구분', [X.cfgLive('accToRoll'), X.cfgLive('rollGs'), X.cfgVd('sinkWarn'), X.cfgLive('sinkWarn'), X.cfgVd('nope')], [true, false, true, false, false]);
  is('0.86.1 바람 제한치 m/s → km/h: cfgVer 7 이하만 × 3.6 한 번 (0 은 그대로) · 최신 판은 그대로', [(m => [m.wlCross, m.wlHead, m.wlTail, m.cfgVer])(X.migrateCfg({ cfgVer: 7, wlCross: 8, wlHead: 15, wlTail: 0 })),
    X.migrateCfg({ cfgVer: 8, wlCross: 8 }).wlCross, X.migrateCfg(X.migrateCfg({ cfgVer: 7, wlCross: 8 })).wlCross].flat(), [28.8, 54, 0, 9, 8, 28.8]);
  is('0.92.6 풍속 단위 km/h → m/s: cfgVer 8 이하 · km/h(또는 없음)만 측풍 상한 ÷ 3.6 한 번 · m/s 는 그대로 · 두 번 읽어도 같음',
    [(m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 8, windUnit: 'kmh', accXwind: 36 })), (m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 8, accXwind: 18 })),
      (m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 8, windUnit: 'ms', accXwind: 10 })), X.migrateCfg(X.migrateCfg({ cfgVer: 8, windUnit: 'kmh', accXwind: 36 })).accXwind,
      (m => [m.windUnit, m.accXwind])(X.migrateCfg({ cfgVer: 9, windUnit: 'kmh', accXwind: 36 })), X.DEF_CFG.windUnit].flat(),
    ['ms', 10, 'ms', 5, 'ms', 10, 10, 'kmh', 36, 'ms']);
  is('예전 설정 고치기: cfgVer 0 · 공통 시간축 10 Hz → 자동 · 강하율 구간 2 s → 1 s', (m => [m.gridHz, m.sinkWin, m.cfgVer])(X.migrateCfg({ gridHz: 10, sinkWin: 2 })), [0, 1, X.DEF_CFG.cfgVer]);
}

section('MATLAB 설정 기본값 표 (v0.60, matlab/fta_defaults.json)');
{
  // MATLAB 은 기록에 없는 설정을 이 표에서 읽음 — cfg.js 를 바꾸면 node scripts/matlab-defaults.js 로 다시 만들어야 함
  const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_defaults.json'), 'utf8')), D = JSON.parse(JSON.stringify(X.DEF_CFG));
  const diff = [...new Set([...Object.keys(M), ...Object.keys(D)])].filter(k => JSON.stringify(M[k]) !== JSON.stringify(D[k]));
  is('matlab/fta_defaults.json = cfg.js DEF_CFG (다른 키 없음)', diff, []);
  const MR = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_runways.json'), 'utf8')).runways;
  is('matlab/fta_runways.json = core.js RWY_PRESET (논산 · 포천, 다르면 node scripts/matlab-defaults.js)', JSON.stringify(MR), JSON.stringify(X.RWY_PRESET));
  const MS = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_style.json'), 'utf8')).sig, SC = X.SIG_COLOR, SP = X.SERIES_COLORS.light;
  is('0.77.2 matlab/fta_style.json = cfg.js 신호 고정 색 (다르면 node scripts/matlab-defaults.js)', JSON.stringify(MS), JSON.stringify(Object.fromEntries(Object.keys(SC).sort().map(k => [k, SP[SC[k]]]))));
  const MC = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_cmdpairs.json'), 'utf8')).pairs;
  is('0.94.2 matlab/fta_cmdpairs.json = cmdresp.js 명령 → 응답 짝 · 오차 이름 · 허용 키 (다르면 node scripts/matlab-defaults.js)', JSON.stringify(MC),
    JSON.stringify(Object.keys(X.CMD_ACT).map(cmd => ({ cmd, acts: X.CMD_ACT[cmd], name: X.CMD_ERR[cmd][0], tol: X.CMD_ERR[cmd][1] }))));
  const co = ['alt_msl', 'radalt', 'alt_wgs', 'gs', 'tas', 'cas', 'agl', 'eas'].map(k => SC[k]);
  is('0.77.2 같이 그리는 고도 · 속도 8신호는 서로 다른 색 · 정풍 ≠ 측풍', [new Set(co).size, SC.head !== SC.cross], [8, true]);
  // 0.77.4: 같은 칸에 그리는 신호끼리 색 구분 (OKLab ΔE×100, 색약 = Machado 2009 1형 · 2형 모의) — dataviz 색 검사와 같은 셈
  const lin = h => [1, 3, 5].map(i => { const c = parseInt(h.substr(i, 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  const MAC = { p: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    d: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]] };
  const lab = ([r, g, b]) => { const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), q = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * q, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * q, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * q]; };
  const sim = (h, k) => { const v = lin(h); return k ? MAC[k].map(r => Math.max(0, Math.min(1, r[0] * v[0] + r[1] * v[1] + r[2] * v[2]))) : v; };
  const dE = (a, b, k) => { const x = lab(sim(a, k)), y = lab(sim(b, k)); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const lum = h => { const [r, g, b] = lin(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, cr = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const GRP = [['alt_msl', 'radalt', 'alt_wgs', 'agl'], ['gs', 'tas', 'cas', 'eas'], ['pitch', 'roll', 'hdg', 'q'], ['head', 'cross']], bad = [];
  for (const [mode, bg] of [['light', '#ffffff'], ['dark', '#262628']]) {
    const P = X.SERIES_COLORS[mode];
    for (const g of GRP) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
      const a = P[SC[g[i]]], b = P[SC[g[j]]], cv = Math.min(dE(a, b, 'p'), dE(a, b, 'd')), nv = dE(a, b);
      if (cv < 8 || nv < 15) bad.push(`${mode} ${g[i]}-${g[j]} 색약 ${cv.toFixed(1)} 정상 ${nv.toFixed(1)}`);
    }
    for (let i = 0; i < 8; i++) { if (cr(P[i], bg) < 3) bad.push(`${mode} ${P[i]} 대비 ${cr(P[i], bg).toFixed(2)}`); for (let j = i + 1; j < 8; j++) if (dE(P[i], P[j]) < 12) bad.push(`${mode} ${P[i]}-${P[j]} 정상 ${dE(P[i], P[j]).toFixed(1)}`); }
  }
  is('0.77.4 같은 칸 신호끼리 색약 ΔE ≥ 8 · 정상 ΔE ≥ 15, 8색 모두 정상 ΔE ≥ 12 · 바탕 대비 3:1 (라이트 · 다크)', bad, []);
  const badM = [];
  for (const [mode, bg] of [['light', '#ffffff'], ['dark', '#262628']]) {
    const M = X.MODE_COLORS[mode], P = X.SERIES_COLORS[mode];
    for (let i = 0; i < M.length; i++) {
      if (cr(M[i], bg) < 2) badM.push(`${mode} ${M[i]} 대비 ${cr(M[i], bg).toFixed(2)}`);
      for (let j = i + 1; j < M.length; j++) { const nv = dE(M[i], M[j]), cv = Math.min(dE(M[i], M[j], 'p'), dE(M[i], M[j], 'd')); if (nv < 15 || cv < 6) badM.push(`${mode} 구간 ${M[i]}-${M[j]} 정상 ${nv.toFixed(1)} 색약 ${cv.toFixed(1)}`); }
      for (const c of P) if (dE(M[i], c) < 12) badM.push(`${mode} 구간 ${M[i]} ↔ 선 ${c} 정상 ${dE(M[i], c).toFixed(1)}`);
    }
  }
  is('0.77.5 조종방식 구간 색: 구간끼리 정상 ΔE ≥ 15 · 색약 ΔE ≥ 6, 그래프 선 8색과 정상 ΔE ≥ 12, 바탕 대비 2:1 (라이트 · 다크)', badM, []);
  // M3: MATLAB 이 이름 앞부분 · 일부로 찾는 판정 항목이 HTML 판정 줄 만드는 코드에 그대로 있어야 함 (기록에 안 나오는 조건부 항목까지)
  const K = JSON.parse(fs.readFileSync(path.join(ROOT, 'matlab', 'fta_contract.json'), 'utf8')), src = ['verdict.js', 'limits.js', 'usar2.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
  is('matlab/fta_contract.json 판정 항목 이름이 modea · limits · usar2 판정 줄에 모두 있음', K.verdictItems.filter(v => !src.includes(v.item)).map(v => v.item), []);
  // M5: usar2 예제(이륙 포기 · 복행 · 퍼포이징 · 지상 루프)가 지금 HTML 계산과 같음
  const { execFileSync } = require('child_process'); let ok = true; try { execFileSync(process.execPath, [path.join(ROOT, 'matlab', 'tests', 'make_usar2.js'), '--check'], { stdio: 'pipe' }); } catch (x) { ok = false; }
  is('matlab/examples/usar2_case.json · usar2_grid.csv = 지금 usar2.js 결과 (다르면 node matlab/tests/make_usar2.js)', ok, true);
}
};
