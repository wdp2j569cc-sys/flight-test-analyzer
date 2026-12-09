'use strict';
/* 회귀 사례 54 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '54', title: "54 v0.36: 성긴 위경도 채우기 (속도 적분 + 위치 맞춤 · 3차 에르미트 · 직선)",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear());
        // 반지름 150 m 원 선회, 40 m/s: 속도·방위 10 Hz, 위치 2 s (현 80 m → 직선이면 가운데가 약 5.3 m 안쪽)
        const R = 150, v = 40, w = v / R, m = 111194.93, ml = m * Math.cos(37 * Math.PI / 180);
        const pos = t => [37 + R * Math.sin(w * t) / m, 127 + R * (1 - Math.cos(w * t)) / ml];
        const run = async ({ mode = 'auto', vel = 'hdg', hdgOff = 0, gsK = 1, posDt = 2, hole = null }) => {
          let a = 'TIME,GS_KMH,HDG,VN_KMH,VE_KMH\n';
          for (let i = 0; i <= 1200; i++) { const t = 0.5 + 0.1 * i, h = w * t; a += `${t.toFixed(2)},${(v * 3.6 * gsK).toFixed(4)},${((h * 180 / Math.PI + hdgOff) % 360).toFixed(5)},${(v * 3.6 * Math.cos(h)).toFixed(5)},${(v * 3.6 * Math.sin(h)).toFixed(5)}\n`; }
          let c = 'TIME,LAT,LON\n', fix = [];
          for (let t = 2; t <= 120 + 1e-9; t += posDt) { if (hole && t > hole[0] && t < hole[1]) continue; const q = pos(t); fix.push([t, +q[0].toFixed(9), +q[1].toFixed(9)]); c += `${+t.toFixed(3)},${q[0].toFixed(9)},${q[1].toFixed(9)}\n`; }
          S.files = []; await addFile('spd.csv', new Blob([a])); await addFile('pos.csv', new Blob([c])); filesChanged();
          for (const F of S.files) F.tcol = 'TIME';
          S.cfg.posFill = mode; cfgToUI();
          S.map = { lat: findRef('LAT'), lon: findRef('LON') };
          if (vel === 'hdg') Object.assign(S.map, { gs: findRef('GS_KMH'), hdg: findRef('HDG') });
          if (vel === 'ne') Object.assign(S.map, { gs_n: findRef('VN_KMH'), gs_e: findRef('VE_KMH') });
          if (vel === 'gsOnly') S.map.gs = findRef('GS_KMH');
          S.tmap = {}; renderMapping(); await runAnalysis();
          const G = S.grid; let mx = 0, holeN = 0, holeAll = 0;
          for (let i = 0; i < G.N; i++) {
            const t = G.t[i]; if (t < 2 || t > 120) continue;
            if (hole && t > hole[0] + 2 && t < hole[1] - 2) { holeAll++; if (!isFinite(G.v.lat[i])) holeN++; continue; }
            if (!isFinite(G.v.lat[i])) continue;
            const q = pos(t); mx = Math.max(mx, Math.hypot((G.v.lat[i] - q[0]) * m, (G.v.lon[i] - q[1]) * ml));
          }
          const fx = fix.slice(1, 6).map(([t, la, lo]) => Math.hypot((sigAt('lat', t) - la) * m, (sigAt('lon', t) - lo) * ml));
          return { rec: analysisRecord().results.positionFill, note: /성긴 위경도 \d+구간/.test($('#msg').textContent), mx: +mx.toFixed(3), fill: S.posFill ? [S.posFill.src, S.posFill.dr, S.posFill.hermite] : null, fixErr: Math.max(...fx), hole: [holeN, holeAll] };
        };
        return { off: await run({ mode: 'off' }), hdg: await run({}), ne: await run({ vel: 'ne' }), crab: await run({ hdgOff: 5 }), none: await run({ vel: 'gsOnly' }), slow: await run({ vel: 'none' }),
          bad: await run({ gsK: 3 }), fast: await run({ posDt: 0.2 }), hole: await run({ hole: [60, 80] }),
          cfg: [cleanCfg({ posFill: 'x' }).posFill, cleanCfg({}).posFill] };
      });
      is('직선(posFill off): 원 선회 현 가운데 오차 ≈ 5.3 m (80²/(8·150))', [r.off.fill, Math.abs(r.off.mx - 80 * 80 / 8 / 150) < 0.3], [null, true]);
      is('GS × 방위 적분 + 위치 맞춤: 오차 < 0.05 m, 모든 구간 적분 방식', [r.hdg.mx < 0.05, r.hdg.fill[0], r.hdg.fill[2]], [true, 'hdg', 0]);
      is('북·동 속도 적분: 오차 < 0.05 m', [r.ne.mx < 0.05, r.ne.fill[0], r.ne.fill[2]], [true, 'ne', 0]);
      is('방위가 항적과 5° 다름(옆바람 크랩): 위치에 맞춰 오차 < 0.6 m', [r.crab.mx < 0.6, r.crab.fill[2]], [true, 0]);
      is('방위가 없음(GS 만) → 3차 에르미트: 오차 < 1.6 m (직선 5.3 m; 가운데 구간 ≈ 0.4 m, 첫 구간은 한쪽 세 점이라 ≈ 1.4 m)', [r.none.fill[0], r.none.fill[1], r.none.mx < 1.6], ['', 0, true]);
      is('위치뿐(공통 시간축 1 Hz, 간격의 절반보다 촘촘하지 않음) → 채우지 않음', r.slow.fill, null);
      is('속도가 위치와 3배 다름 → 적분 안 쓰고 에르미트', [r.bad.fill[1], r.bad.fill[2] > 0, r.bad.mx < 1.6], [0, true, true]);
      is('위치 점 자체는 그대로 (지점 값 오차 < 1 mm)', [r.hdg.fixErr < 1e-3, r.none.fixErr < 1e-3, r.bad.fixErr < 1e-3], [true, true, true]);
      is('위치가 5 Hz(0.2 s)면 채우지 않음', r.fast.fill, null);
      is('20 s 끊김(자동 한도 10 s 초과)은 채우지 않고 비워 둠', [r.hole.hole[0] === r.hole.hole[1], r.hole.hole[1] > 100], [true, true]);
      is('설정 posFill: 모르는 값 → auto, 기본 auto', r.cfg, ['auto', 'auto']);
      is('분석 기록·안내에 채운 방식 (없으면 null)', [r.hdg.rec, r.hdg.note, r.none.rec.method, r.off.rec, r.off.note], [{ method: 'GS × 방위 적분 + 위치 맞춤', integrated: 59, hermite: 0 }, true, '3차 에르미트', null, false]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
