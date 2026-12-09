'use strict';
/* 회귀 사례 50 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '50', title: "50 접지 판정 (v0.31): WOW 없을 때 nz 충격으로 접지 시각 보정 · 접지 하중(하드랜딩 의심) · 완전 정지 · 착륙거리 · 강하율 주의/경고 · 예전 sinkWin 2 → 1",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser } = T;
    let r;
    {
      // WOW 없음 + NZ 열: 1 g, 400.10 ~ 400.30 s 에 1.9 g (접지 충격)
      const f = makeFlight({ noWow: true }), csv = 'NZ,' + f.head + '\n' + f.rows.map(([t, r]) => (t >= 400.1 && t <= 400.3 ? '1.9' : '1.0') + ',' + r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([csv, RW]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'nz.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
        const e = S.ev.LD[0], o = {};
        o.td = [S.ev.LD.length, +e.pts.D.t.toFixed(2) - S.grid.t[0], /nz 충격/.test(S.ev.wowSrc)];
        o.nz = [+e.nzPk.toFixed(2), e.stop && +(e.stop.t - S.grid.t[0]).toFixed(2), e.stop && +e.stop.totGS.toFixed(0), e.stop && +e.stop.rollGS.toFixed(0)];
        o.q = JSON.stringify(S.quality).includes('하드랜딩 의심');
        showTab('evt'); $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(500);
        const txt = $('#tab-evt').innerText;
        o.card = [/하드랜딩 의심/.test(txt), /완전 정지/.test(txt), /USAR 75 방식/.test(txt), /강하율[^\n]*경고/.test(txt)];
        o.tag = [sinkTag(1.0), sinkTag(2.0).includes('주의'), sinkTag(3.2).includes('경고')];
        o.mig = [migrateCfg({ cfgVer: 5, sinkWin: 2 }).sinkWin, migrateCfg({ cfgVer: 5, sinkWin: 1.5 }).sinkWin, migrateCfg({ cfgVer: 6, sinkWin: 2 }).sinkWin, cleanCfg({}).sinkWin];
        return o; }, [csv, RUNWAYS]);
      is('WOW 없이 레이더 고도로 찾은 접지를 nz 충격 첫 샘플(400.10 s)로 보정 · 출처 표시', [r.td[0], Math.abs(r.td[1] - 400.1) <= 0.03, r.td[2]], [1, true, true]);
      is('접지 하중 1.9 g → 하드랜딩 의심 (품질 점검)', [r.nz[0], r.q], [1.9, true]);
      is('완전 정지: GS < 5 km/h 1 s → 419.3 s, 착륙거리(기준높이 395 s ~ 정지) ≈ 600 m, 접지~정지 ≈ 400 m', [r.nz[1] != null && Math.abs(r.nz[1] - 419.31) < 0.3, r.nz[2] != null && Math.abs(r.nz[2] - 599.5) < 6, r.nz[3] != null && Math.abs(r.nz[3] - 399.5) < 4], [true, true, true]);
      is('착륙 카드: 하드랜딩 의심 · 완전 정지 · 착륙거리(USAR 75) · 강하율 3 m/s 경고(Part 2 7 ft/s)', r.card, [true, true, true, true]);
      is('강하율 꼬리표: 1.0 없음 · 2.0 주의(≥1.83) · 3.2 경고(≥2.13)', r.tag, ['', true, true]);
      is('예전 설정 sinkWin 2 → 1 (직접 바꾼 1.5 와 새 설정은 그대로), 기본 1', r.mig, [1, 1.5, 2, 1]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
