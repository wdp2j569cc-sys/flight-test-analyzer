'use strict';
/* 회귀 사례 68 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '68', title: "68 v0.49: 레이더 고도계 측정 상한 610 m — 넘는 값은 분석 자료에서 뺌",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight(), H = base.head.split(','), iRA = H.indexOf('RAD_ALT');
      // 200~260 s: 레이더 고도가 650~900 m (참값 아님) — 그 밖은 원래 값
      const bad = t => t >= 200 && t < 260;
      const csv = base.head + '\n' + base.rows.map(([t, row]) => { if (!bad(t)) return row; const c = row.split(','); c[iRA] = (650 + (t - 200) * 4).toFixed(2); return c.join(','); }).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([A, RW]) => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        S.files = []; await loadFiles([new File([A], 'ra.csv')]); S.cfg.runways = RW; cfgToUI();
        o.def = [S.cfg.raMax, +$('[data-cfg="raMax"]').value];
        await runAnalysis();
        const s = S.sig.radalt, g = S.grid, V = g.v, at = t => V.radalt[Math.round((S.t0 + t - g.t[0]) / g.dt)];
        o.sig = [Math.max(...s.v) <= 610, S.raCut.radalt.dropped > 0, S.raCut.radalt.segs.length, +S.raCut.radalt.segs[0].t0.toFixed(0) - +S.t0.toFixed(0)];
        o.grid = [isNaN(at(200)), isNaN(at(230)), isNaN(at(259.9)), isFinite(at(150)), isFinite(at(300)), Array.from(V.radalt).every(v => !(v > 610))];
        o.ev = [S.ev.TO.length, S.ev.LD.length];
        o.q = S.quality.rows.some(q => q.item === '레이더 고도 측정 상한' && /610 m 초과/.test(q.value));
        const R = analysisRecord(); o.rec = !!(R.results.dataValidity && R.results.dataValidity.radaltMax && R.results.dataValidity.radaltMax.radalt.limit === 610);
        // 상한 0 = 끔 → 값 그대로
        const el = $('[data-cfg="raMax"]'); el.value = 0; el.dispatchEvent(new Event('change', { bubbles: true })); cfgFromUI(); await runAnalysis();
        o.off = [S.cfg.raMax, Math.max(...S.sig.radalt.v) > 610, Object.keys(S.raCut).length];
        o.clean = [cleanCfg({ raMax: -5 }).raMax, cleanCfg({}).raMax, cleanCfg({ raMax: 'x' }).raMax];
        return o; }, [csv, RUNWAYS]);
      is('설정 기본 610 m · 화면 칸', r.def, [610, 610]);
      is('신호: 610 m 넘는 샘플 뺌 · 1곳 · 200 s 부터', r.sig, [true, true, 1, 200]);
      is('공통 시간축: 뺀 구간(200~260 s)은 보간 없이 비움 · 밖은 값 있음 · 610 넘는 값 없음', r.grid, [true, true, true, true, true, true]);
      is('이착륙 그대로 찾음', r.ev, [1, 1]);
      is('품질 탭 · 분석 기록에 남김', [r.q, r.rec], [true, true]);
      is('상한 0 = 끔 → 값 그대로', r.off, [0, true, 0]);
      is('설정 정리: 음수 → 0 · 없으면 610 · 글자 → 610', r.clean, [0, 610, 610]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
