'use strict';
/* 명령 추종 오차 신호 · 조종방식 전환 과도응답 화면 (0.94.0). 계산은 cmdresp.js (cmdErrOn · modeTransOn) */
const CMDR = { mt: null };
// 다시 계산 단계 'cmdresp' (pipeline.js): 오차 신호 e:* 를 계산 신호로 더하고 조종방식 전환 표를 만듦
function cmdRespRefresh() {
  const g = S.grid; CMDR.mt = null;
  if (!g) return;
  for (const k of Object.keys(S.sig)) if (k.startsWith('e:') && S.sig[k].derived) { delete S.sig[k]; delete g.v[k]; }
  const D = dataOf();
  for (const e of cmdErrOn(D)) { derivedAdd(e.key, e.arr, e.label, e.unit, '응답 − 명령'); S.sig[e.key].cmd = e.cmd; }
  CMDR.mt = modeTransOn(D);
}
// 시간 그래프: 오차 신호의 허용 띠 (± 허용 오차, 분석 설정 '명령 추종') — 띠가 다 보이게 세로 범위에 ± 허용 오차를 넣음
function cmdErrBand(s) {
  const sg = S.sig[s.key], tol = sg && sg.cmd ? cmdTolOn(S.cfg, sg.cmd) : 0;
  if (!(tol > 0)) return;
  s.crit = [{ lo: -tol, hi: tol, color: isDark() ? 'rgba(48,209,88,0.16)' : 'rgba(52,199,89,0.14)', label: `허용 ±${f(tol, tol < 10 ? 1 : 0)}${s.unit ? ' ' + s.unit : ''}` }];
  s.yIncl = [-tol, tol];
}
const MT_COLS = [['d_nz', '수직 가속도', 'g', 2], ['d_pitch', '피치', '°', 1], ['d_roll', '롤', '°', 1], ['d_alt', '고도', 'm', 1], ['d_spd', '속도', 'km/h', 1], ['d_hdg', '방위', '°', 1]];
function renderModeTr() {
  const el = $('#tool-mtr'), R = CMDR.mt;
  const head = `<h2>조종방식 전환 과도응답 <span class="hint">조종방식이 바뀐 시각마다 전환 직전 2초 평균에서 가장 크게 벗어난 값과 피치 · 롤이 다시 자리 잡기까지 걸린 시간</span>`;
  if (!R || !S.grid.v.mode) { el.innerHTML = `<div class="card">${head}</h2><div class="hint">조종방식 열이 없습니다. 자료 · 열 지정 탭에서 "조종방식" 항목을 고르고 다시 분석하세요.</div></div>`; return; }
  const cols = MT_COLS.filter(([k]) => R.rows.some(r => r[k] != null));
  const set = ['pitch', 'roll'].filter(n => R.rows.some(r => r['set_' + n] != null));
  const lim = { d_nz: +S.cfg.mtNz, d_pitch: +S.cfg.mtPitch, d_roll: +S.cfg.mtRoll };
  const cell = (r, k, d) => { const v = r[k]; if (v == null) return '<td class="num">-</td>'; const over = lim[k] > 0 && Math.abs(v) > lim[k];
    return `<td class="num"${over ? ' style="color:var(--bad);font-weight:600"' : ''}>${v > 0 ? '+' : ''}${f(v, d)}</td>`; };
  const spdU = R.spd ? (S.sig[R.spd].label || R.spd) : '';
  el.innerHTML = `<div class="card">${head} ${R.rows.length ? '<button class="btn sub" id="mtCopy">표 복사</button>' : ''}</h2>
    <div class="hint" style="margin-bottom:6px">살펴볼 시간 ${f(R.win, 0)} s · ${f(R.min, 1)} s 보다 짧게 바뀐 값 무시 · 정착 폭 피치 ±${MT_SETTLE.pitch}° · 롤 ±${MT_SETTLE.roll}° (창 끝 3초 평균 기준).
      다음 전환이 창 안에 있으면 그 앞에서 끊습니다. 줄을 누르면 그 구간의 시간 그래프로 갑니다. 기준과 시간은 분석 설정 "명령 추종 · 조종방식 전환" 에서 바꿉니다.</div>
    ${R.rows.length ? `<table class="mt" id="mtTbl"><tr><th>#</th><th>시각</th><th>전환</th><th>상태</th>${cols.map(([k, n, u]) => `<th>${n} 변화 (${u})</th>`).join('')}${
      set.map(n => `<th>${n === 'pitch' ? '피치' : '롤'} 정착 (s)</th>`).join('')}<th>판정</th></tr>
    ${R.rows.map((r, i) => `<tr class="click" data-mtr="${i}"><td>${i + 1}</td><td>${fmtT(r.t0)}</td><td><span style="color:${modeColor(r.from)}">■</span> ${esc(modeName(r.from))} → <span style="color:${modeColor(r.to)}">■</span> ${esc(modeName(r.to))}</td>
      <td>${r.air == null ? '-' : r.air ? '공중' : '지상'}${r.cut ? ` <span class="hint">(${f(r.dur, 0)} s)</span>` : ''}</td>${cols.map(([k, , , d]) => cell(r, k, d)).join('')}${
      set.map(n => { const v = r['set_' + n]; return `<td class="num">${v == null ? '-' : f(v, 1) + (r['ok_' + n] === false ? ' <span class="hint">정착 못 함</span>' : '')}</td>`; }).join('')}<td>${
      r.vd ? `<span style="color:var(${r.vd === '적합' ? '--ok' : '--bad'});font-weight:600">${r.vd}</span>` : '<span class="hint">기준 없음</span>'}</td></tr>`).join('')}</table>
    ${spdU ? `<div class="hint">속도 변화는 ${esc(spdU)} 기준입니다.</div>` : ''}` : '<div class="hint">조종방식이 바뀐 곳이 없습니다.</div>'}</div>`;
  const b = $('#mtCopy'); if (b) b.onclick = () => copyTables(['#mtTbl']);
}
document.addEventListener('click', e => {
  const tr = e.target && e.target.closest && e.target.closest('tr[data-mtr]'); if (!tr || !CMDR.mt) return;
  const r = CMDR.mt.rows[+tr.dataset.mtr]; if (!r) return;
  tsSelSet([...new Set([...(S.tsSel || []), ...['mode', 'nz', 'pitch', 'roll', CMDR.mt.alt, CMDR.mt.spd].filter(Boolean)])]);
  tsRangeSet([r.t0 - 5, r.t0 + CMDR.mt.win]); showTab('ts');
});
// 분석 설정의 '명령 추종 · 조종방식 전환' 값: 허용 오차는 다시 그리기만, 전환 기준은 전환 표만 다시 계산 (값 저장은 tab-verdict.js 의 바로 반영 처리)
document.addEventListener('change', e => {
  const k = e.target && e.target.dataset && e.target.dataset.cfg; if (!k || !/^(cmdTol|mt)[A-Z]/.test(k)) return;
  setTimeout(() => { if (!S.grid) return; if (/^mt/.test(k)) recalc({ cfg: [k] }); }, 0);
});
