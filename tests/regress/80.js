'use strict';
/* 회귀 사례 80 (v0.79.0): 시험 계획 대비 실적 · 비행 범위 그림 — 계획 CSV (도구 탭 글 칸) → 완료 · 부족 · 미실시, 표 · 그림 · 설정 저장 · 분석 기록 results.plan. 실행기: tests/run.js */
module.exports = {
  id: '80', title: '80 시험 계획 대비 실적: 계획 CSV → 완료 · 부족 · 미실시 · 비행 범위 그림 · 기록',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample();
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }] });
      cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
      const wait = ms => new Promise(res => setTimeout(res, ms));
      // 계획 없음: 계산 · 기록 칸 없음
      o.none = [planOn(dataOf()), 'plan' in analysisRecord().results];
      // 실제 비행의 공중 한가운데 칸 고도 · 속도로 계획을 만듦 (넉넉한 상자) + 아무도 안 간 점 + 너무 긴 시간
      const g = S.grid, sg = planSigs(g, S.cfg), air = [];
      for (let i = 0; i < g.N; i++) if (S.ev.st[i] === 0 && isFinite(g.v[sg.h][i]) && isFinite(g.v[sg.v][i])) air.push(i);
      const m = air[Math.floor(air.length / 2)], h = Math.round(g.v[sg.h][m]), v = Math.round(g.v[sg.v][m]);
      const plan = `시험점,고도(m),속도(km/h),시간(s),고도허용(m),속도허용(km/h)\nA,${h},${v},5,200,40\nB,9000,${v},5,,\nC,${h},${v},99999,200,40`;
      showTab('tool'); TOOL.sub = 'plan'; renderTool(); await wait(200);
      o.empty = [!!$('#planText'), !!$('#planTbl'), $$('#tool-plan [data-plan]').length, !!$('#planPlot .main-svg')];
      $('#planText').value = plan; $('#planApply').click(); await wait(300);
      const P = planOn(dataOf());
      o.st = P.rows.map(x => x.status);
      o.best = [P.rows[0].best.dur >= 5, Math.abs(P.rows[0].best.alt - h) <= 200, P.rows[2].best.dur === P.rows[0].best.dur, P.rows[1].near.k > 1];
      o.ui = [$$('#planTbl tr').length, /완료/.test($('#tool-plan .kpis').textContent), !!$('#planCopy')];
      const pd = $('#planPlot').data || [];
      o.plot = [pd[0] && pd[0].type, pd.filter(x => x.mode === 'lines').map(x => x.name), pd.some(x => x.mode === 'text')];
      o.save = [loadLS('fta.cfg').testPlan === plan, S.cfg.testPlan === plan];
      const inp = $('#tool-plan [data-plan="planMinDur"]'); inp.value = '20'; inp.dispatchEvent(new Event('change', { bubbles: true })); await wait(100);
      o.cfg = [S.cfg.planMinDur, loadLS('fta.cfg').planMinDur];
      const rec = analysisRecord().results.plan;
      o.rec = [rec && rec.points.length, rec && rec.points.map(x => x.status), rec && rec.altSignal === sg.h, rec && rec.done];
      // 오류 줄: 머리에 고도 없음 → 안내 글, 표 없음
      $('#planText').value = 'id,eas\nX,100'; $('#planApply').click(); await wait(200);
      o.err = [/고도 · 속도 칸이 없습니다/.test($('#tool-plan').textContent), !!$('#planTbl')];
      return o;
    });
    is('계획 없음: 계산 · 기록 칸 없음', r.none, [null, false]);
    is('도구 탭: 계획 글 칸 · 설정 칸 4 · 그림 (계획 없어도 비행 범위), 표 없음', r.empty, [true, false, 4, true]);
    is('A (실제 비행 칸) 완료 · B (9000 m) 미실시 · C (99999 s) 부족', r.st, ['완료', '미실시', '부족']);
    is('A 가장 긴 구간 ≥ 5 s · 평균 고도 상자 안 · C 는 A 와 같은 구간 · B 는 가장 가까운 k > 1', r.best, [true, true, true, true]);
    is('표 4줄 (머리 + 3) · 요약 완료 · 표 복사 단추', r.ui, [4, true, true]);
    is('비행 범위 그림: 공중 점 scattergl · 상태별 상자 완료 1 · 부족 1 · 미실시 1 · 이름', r.plot, ['scattergl', ['완료 1', '부족 1', '미실시 1'], true]);
    is('계획 글은 설정 testPlan 으로 이 PC 에 저장', r.save, [true, true]);
    is('최소 유지 칸 바꾸면 설정 저장', r.cfg, [20, 20]);
    is('분석 기록 results.plan: 3점 · 상태 · 고도 신호 · 완료 1', r.rec, [3, ['완료', '미실시', '부족'], true, 1]);
    is('머리에 고도 칸 없으면 안내 · 표 없음', r.err, [true, false]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
