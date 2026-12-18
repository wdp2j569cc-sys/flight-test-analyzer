'use strict';
/* 도구 탭 '시험 계획 · 비행 범위' (v0.79.0) — 계산은 plan.js (planOn), 여기는 화면 · 그림만.
 * 계획 CSV 글은 설정 testPlan (이 PC · 프로필에 저장, 기체 값 아님). 바꾸면 바로 다시 계산 (분석 다시 안 함). */
const PLAN_EXAMPLE = '# 시험점마다 한 줄. 시간 · 허용 · 조종방식은 비우면 아래 기본값\n시험점,고도(m),속도(km/h),시간(s),고도허용(m),속도허용(km/h),조종방식\nTP-01,1000,150,30,,,\nTP-02,1500,180,30,,,\nTP-03,2000,200,60,50,8,';
const PLAN_INPUTS = [['planAltTol', '고도 허용 ±', 'm'], ['planSpdTol', '속도 허용 ±', 'km/h'], ['planMinDur', '최소 유지', 's']];
const planZ0 = (x, e) => Math.abs(x) < e ? 0 : x;          // 표시 반올림에서 −0 안 보이게
const PLAN_ST = { 완료: 'ok', 부족: 'warn', 미실시: 'bad', '신호 없음': 'bad' };

function renderPlan() {
  const el = $('#tool-plan'), c = S.cfg, P = planOn(dataOf());
  const inp = ([k, lab, u]) => `<label class="chk">${lab} <input type="number" data-plan="${k}" value="${esc(c[k])}" step="any" style="width:64px"> <span class="hint">${u}</span></label>`;
  const sel = `<label class="chk">속도 신호 <select data-plan="planSpd">${[['auto', '자동 (EAS → CAS → TAS)'], ['eas', 'EAS'], ['cas', 'CAS'], ['tas', 'TAS']].map(([v, n]) => `<option value="${v}"${c.planSpd === v ? ' selected' : ''}>${n}</option>`).join('')}</select></label>`;
  const sum = P ? `<div class="kpis"><div class="good"><span>완료</span><b>${P.done}</b></div><div class="warn"><span>부족</span><b>${P.short}</b></div><div class="bad"><span>미실시</span><b>${P.none}</b></div>
    <div><span>고도 · 속도 신호</span><b style="font-size:13px">${esc(P.hSig && S.sig[P.hSig] ? S.sig[P.hSig].label : '없음')} · ${esc(P.vSig && S.sig[P.vSig] ? S.sig[P.vSig].label : '없음')}</b></div></div>` : '';
  const errs = P && P.errs.length ? `<div class="hint" style="color:var(--warn)">${P.errs.map(esc).join('<br>')}</div>` : '';
  const hm = t => isFinite(t) ? fmtT(t) : '-';
  const tbl = P && P.rows.length ? `<div style="overflow:auto"><table id="planTbl"><tr><th>시험점</th><th class="num">고도 m</th><th class="num">속도 km/h</th><th class="num">± 고도</th><th class="num">± 속도</th><th class="num">필요 s</th><th>조종방식</th>
      <th>결과</th><th>가장 긴 구간</th><th class="num">유지 s</th><th class="num">평균 고도</th><th class="num">평균 속도</th><th class="num">상자 안 합계 s</th><th>가장 가까이 간 때</th></tr>` +
    P.rows.map(r => `<tr><td style="white-space:nowrap">${esc(r.id)}</td><td class="num">${f(r.alt, 0)}</td><td class="num">${f(r.spd, 1)}</td><td class="num">${f(r.altTol, 0)}</td><td class="num">${f(r.spdTol, 1)}</td><td class="num">${f(r.dur, 0)}</td>
      <td>${isFinite(r.mode) ? esc(String(r.mode)) : '-'}</td><td style="white-space:nowrap"><b style="color:var(--${PLAN_ST[r.status]})">${r.status}</b></td><td>${r.best ? `${hm(r.best.t0)}~${hm(r.best.t1)}` : '-'}</td>
      <td class="num">${r.best ? f(r.best.dur, 1) : '-'}</td><td class="num">${r.best ? f(r.best.alt, 0) : '-'}</td><td class="num">${r.best ? f(r.best.spd, 1) : '-'}</td><td class="num">${f(r.total, 1)}</td>
      <td>${r.near ? `${hm(r.near.t)} (Δ고도 ${f(planZ0(r.near.dAlt, 0.5), 0)} m · Δ속도 ${f(planZ0(r.near.dSpd, 0.05), 1)} km/h)` : '-'}</td></tr>`).join('') + '</table></div>' : '';
  el.innerHTML = `<div class="card"><h2>시험 계획 대비 실적 <span class="hint">계획 시험점(고도 · 속도)마다 공중에서 허용 상자 안에 머문 가장 긴 구간 ≥ 필요 시간이면 완료, 짧으면 부족, 없으면 미실시</span>
      ${P && P.rows.length ? '<button class="btn sub" id="planCopy">표 복사</button>' : ''}</h2>
    <div class="hint">CSV 글: 첫 줄 = 머리 (시험점 · 고도 · 속도 · 시간 · 고도허용 · 속도허용 · 조종방식. 이름으로 찾음, 고도 · 속도만 꼭 있으면 됨). 쉼표 · 탭 · 세미콜론, # 줄은 설명. 이 PC · 프로필 설정에 저장됩니다.</div>
    <textarea id="planText" rows="6" spellcheck="false" style="width:100%;font-family:var(--mono, monospace);font-size:12px;margin-top:6px">${esc(c.testPlan)}</textarea>
    <div style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin-top:6px">
      <button class="btn" id="planApply">적용</button><button class="btn sub" id="planEx">예시 넣기</button>
      <label class="btn sub">CSV 가져오기<input type="file" id="planFile" accept=".csv,.txt" hidden></label>
      ${PLAN_INPUTS.map(inp).join('')}${sel}</div>${errs}</div>
    ${P ? `<div class="card"><h2>결과</h2>${sum}${tbl}</div>` : ''}
    <div class="card"><h2>비행 범위 (고도 – 속도) <span class="hint">공중 자료 점 · 계획 허용 상자 (완료 실선 · 부족 파선 · 미실시 점선) · ◆ = 가장 긴 구간 평균</span></h2>
      <div id="planPlot" class="plot" style="height:480px"></div></div>`;
  const apply = () => { cfgSet({ testPlan: $('#planText').value }); later(renderPlan); };
  $('#planApply').onclick = apply;
  $('#planEx').onclick = () => { $('#planText').value = PLAN_EXAMPLE; apply(); };
  $('#planFile').onchange = async e => { const fl = e.target.files[0]; if (!fl) return; $('#planText').value = (await fl.text()).slice(0, 20000); e.target.value = ''; apply(); };
  for (const x of el.querySelectorAll('[data-plan]')) x.onchange = () => {
    const k = x.dataset.plan, v = x.tagName === 'SELECT' ? x.value : parseFloat(x.value);
    cfgSet({ [k]: x.tagName === 'SELECT' || isFinite(v) ? v : DEF_CFG[k] }); later(renderPlan);
  };
  if ($('#planCopy')) $('#planCopy').onclick = () => copyTables(['#planTbl']);
  drawPlanPlot(P);
}

/* 비행 범위 그림: 공중 칸 (최대 2만 점으로 솎음) + 계획 상자 (상태별 한 줄 묶음 → 범례 3개) + 이름 + 평균 점 */
function drawPlanPlot(P) {
  const div = $('#planPlot'), g = S.grid, V = g.v, sg = P ? { h: P.hSig, v: P.vSig } : planSigs(g, S.cfg);
  const H = sg.h && V[sg.h], W = sg.v && V[sg.v];
  if (!H || !W) { div.style.height = 'auto'; note(div, '고도 열과 속도(EAS · CAS · TAS) 열이 있어야 비행 범위를 그립니다.'); return; }
  clearNote(div); div.style.height = '480px';
  const air = i => !S.ev || !S.ev.st || S.ev.st[i] === 0, idx = [];
  for (let i = 0; i < g.N; i++) if (air(i) && isFinite(H[i]) && isFinite(W[i])) idx.push(i);
  const step = Math.max(1, Math.floor(idx.length / 20000)), use = idx.filter((_, j) => j % step === 0);
  const css = k => getComputedStyle(document.documentElement).getPropertyValue('--' + k).trim() || '#888';
  const data = [{ type: 'scattergl', mode: 'markers', name: '비행 자료 (공중)', x: use.map(i => W[i]), y: use.map(i => H[i]), text: use.map(i => fmtT(g.t[i])),
    marker: { size: 3, color: isDark() ? 'rgba(174,174,178,.45)' : 'rgba(99,99,102,.35)' }, hovertemplate: '%{text}<br>속도 %{x:.1f} km/h<br>고도 %{y:.0f} m<extra></extra>' }];
  if (P && P.rows.length) {
    for (const [st, dash, lab] of [['완료', 'solid', '완료'], ['부족', 'dash', '부족'], ['미실시', 'dot', '미실시']]) {
      const R = P.rows.filter(r => r.status === st || (st === '미실시' && r.status === '신호 없음')); if (!R.length) continue;
      const x = [], y = [];
      for (const r of R) { x.push(r.spd - r.spdTol, r.spd + r.spdTol, r.spd + r.spdTol, r.spd - r.spdTol, r.spd - r.spdTol, null); y.push(r.alt - r.altTol, r.alt - r.altTol, r.alt + r.altTol, r.alt + r.altTol, r.alt - r.altTol, null); }
      const col = css(PLAN_ST[st]);
      data.push({ type: 'scatter', mode: 'lines', name: `${lab} ${R.length}`, x, y, line: { color: col, width: LINE_W.data, dash }, hoverinfo: 'skip' });
      const B = R.filter(r => r.best);
      if (B.length) data.push({ type: 'scatter', mode: 'markers', name: `${lab} 평균`, showlegend: false, x: B.map(r => r.best.spd), y: B.map(r => r.best.alt), text: B.map(r => `${r.id}: ${f(r.best.dur, 1)} s 유지`),
        marker: { symbol: 'diamond', size: 9, color: col, line: { width: LINE_W.aux, color: isDark() ? '#1c1c1e' : '#fff' } }, hovertemplate: '%{text}<extra></extra>' });
    }
    const box = new Map();               // 같은 상자(같은 고도 · 속도 · 허용)는 한 이름표로 묶음 (MATLAB 과 같음)
    for (const r of P.rows) { const k = [r.spd, r.alt, r.spdTol, r.altTol].join('|'); if (box.has(k)) box.get(k).ids.push(r.id); else box.set(k, { r, ids: [r.id] }); }
    const L = [...box.values()];
    data.push({ type: 'scatter', mode: 'text', name: '시험점', showlegend: false, x: L.map(b => b.r.spd), y: L.map(b => b.r.alt + b.r.altTol), text: L.map(b => b.ids.join(' · ')),
      textposition: 'top center', textfont: { size: FIG_FONT.label }, hoverinfo: 'skip' });
  }
  const lab = k => S.sig[k] ? S.sig[k].label : k;
  drawPlot(div, data, { margin: { l: 64, r: 20, t: 10, b: 50 }, hovermode: 'closest', legend: { orientation: 'h', y: -0.16 },
    xaxis: { title: { text: `${lab(sg.v)} (km/h)` } }, yaxis: { title: { text: `${lab(sg.h)} (m)` } } });
}
