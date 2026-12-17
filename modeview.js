'use strict';
/* 상태 신호 · 사건 화면 표시 (0.94.8, ingest.js 에서 떼어 냄, 구조 검토 §40 안 1): 체계모드 · 비행구간 · 사건 색, 체계모드 표, 상태 신호 값 글, 접지 강하율 표시.
 * 자료 읽기 파일(ingest.js)이 화면 파일(plot.js seriesPal · sysModeValues, shell.js isDark)을 부르지 않게 함. 계산(sysModeStats · computeModes · modeName)은 ingest.js 에 둠. index.html 에서 plot-tools.js 다음에 읽음 */
/* 접지 강하율 판정 표시: 주의 6 ft/s(1.83 m/s, AC 25-7 시험 평균 목표) · 경고 10 ft/s(3.05 m/s, 구조 설계 강하율) */
function sinkTag(v) {
  const c = S.cfg; if (!isFinite(v)) return '';
  return v >= sinkLim() ? ' <b style="color:var(--bad)">경고</b>' : v >= c.sinkCaution ? ' <b style="color:var(--warn,#ff9500)">주의</b>' : '';
}
const SYS_N = 8;     // 체계모드 0 = 회색(대기), 1~7 = 그래프 선 색 순서 (v0.56: 예전 노랑 · 연회색은 흰 바탕에서 안 보여 바꿈)
function sysColor(v) { const i = Number.isInteger(v) && v >= 0 && v < SYS_N ? v : sysModeValues().indexOf(v); return i < 0 ? '#bbb' : i % SYS_N === 0 ? '#8e8e93' : seriesPal()[(i % SYS_N) - 1]; }
/* 비행구간 색 (라이트 = events.js PHASES, 다크 = 아래) · 이착륙 지점 표시 색 — v0.56 dataviz 검사 통과 (라이트 · 다크 각각) */
const PH_DARK = ['#8e8e93', '#e57c20', '#e24d87', '#3f93f7', '#3db355', '#af64e0', '#48484a'];
function phColor(pi) { return isDark() ? PH_DARK[pi] : PHASES[pi][2]; }
function EVC() { return isDark() ? { R: '#3f93f7', L: '#e57c20', C: '#25aabe', A: '#af64e0', D: '#ff6159', E: '#98989d' } : { R: '#0a64d6', L: '#b35600', C: '#00788c', A: '#8944ab', D: '#d70015', E: '#6e6e73' }; }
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
