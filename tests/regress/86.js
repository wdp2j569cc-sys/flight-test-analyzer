'use strict';
/* 회귀 사례 86 (0.85.1, 사용자: 논산 이륙 그림이 반대쪽(29R) 시단 기준 · 편차 최대 3519 m · 이륙 활주 중 AGL 이 0 으로 모이지 않음).
 *  원인: 이륙 시작 = 이륙 전 마지막 브레이크 풀림을 범위 제한 없이 찾아, 대기점에서 브레이크를 다시 잡지 않으면 계류장에서 활주이동을 시작한 순간이 잡힘
 *        → 이륙 방향(시작 → 이륙 위치)이 뒤집히고 · 그림이 계류장부터 · AGL 기준 고도에 유도로 고도가 섞임.
 *  재현: 샘플 비행을 포천 04 · 논산 11L 위로 옮기고, 처음 21 s(정지 · 활주이동 시작)를 활주로 옆 1.5 km · 시단 90 % 지점 옆 계류장으로, 대기점 브레이크 조작을 지움. */
module.exports = {
  id: '86', title: '86 계류장 브레이크 풀림: 이륙 시작 · 방향 · 그림 구간이 활주로 위 기준 (포천 04 · 논산 11L)',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1400, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear());
      const smp = makeSample(), SG = rwyGeomOf({ lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21' });
      const sec = s => { const [h, m, x] = s.split(':'); return +h * 3600 + +m * 60 + +x; }, out = {};
      for (const pre of RWY_PRESET) {
        const G = rwyGeomOf(pre), c = Math.cos(G.la1 * Math.PI / 180), h = G.hdg * Math.PI / 180, dh = G.hdg - SG.hdg;
        const put = (s, x) => [(G.la1 + (s * Math.cos(h) - x * Math.sin(h)) / 111320).toFixed(7), (G.lo1 + (s * Math.sin(h) + x * Math.cos(h)) / (111320 * c)).toFixed(7)];
        const move = (la, lo) => { const q = rwyPos(SG, +la, +lo, 1); return put(q.along / SG.len * G.len, q.cross); };
        const gl = smp.gps.split('\n'), gh = gl[0].split(','), iLa = gh.indexOf('GPS_LAT_deg'), iLo = gh.indexOf('GPS_LON_deg'), iT = gh.indexOf('GPS_TIME'), t0 = sec(gl[1].split(',')[iT]);
        const gps = [gl[0], ...gl.slice(1).map(l => { const v = l.split(','); if (v[iLa] && v[iLo]) [v[iLa], v[iLo]] = sec(v[iT]) - t0 < 21 ? put(0.9 * G.len, 1500) : move(v[iLa], v[iLo]); return v.join(','); })].join('\n');
        const fl = smp.fcc.split('\n'), fh = fl[0].split(','), iH = fh.indexOf('AHRS_HDG_deg'), iB = fh.indexOf('BRAKE_REL'), iF = fh.indexOf('TIME_UTC'), f0 = sec(fl[1].split(',')[iF]);
        const fcc = [fl[0], ...fl.slice(1).map(l => { const v = l.split(','), t = sec(v[iF]) - f0;
          if (v[iH] !== '' && isFinite(v[iH])) v[iH] = (((+v[iH] + dh) % 360 + 360) % 360).toFixed(2);
          if (v[iB] !== '' && t > 20 && t < 200) v[iB] = '1';      // 대기점에서 브레이크를 다시 잡지 않음 → 마지막 풀림 = 계류장 20 s
          return v.join(','); })].join('\n');
        S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([fcc])); await addFile('gps.csv', new Blob([gps]));
        S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
        Object.assign(S.cfg, { runways: JSON.parse(JSON.stringify(RWY_PRESET)) }); cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
        const e = S.ev.TO[0], g = S.grid, { i0, i1 } = evtPlotRange(e), P = profCtx(e, i0, i1), F = P.F, PR = P.PR;
        let cm = 0; for (let i = PR.a; i <= PR.b; i++) { const q = Math.abs(F.pos(i).cross); if (q > cm) cm = q; }
        const mid = e.L - Math.round(5 / g.dt);
        out[G.label] = { rwy: e.rwy && e.rwy.label, name: F.name, dir: e.dir, rollUsed: e.rollUsed, off: e.rollOffRwy, startS: +(g.t[e.R] - g.t[0]).toFixed(0),
          range: [PR.aName, PR.bName], endAlong: Math.round(F.pos(PR.b).along - F.len), cross: Math.round(cm), agl: P.AG ? +P.AG.f(mid).toFixed(1) : null, n1: G.n1 };
      }
      return out;
    });
    for (const [k, R] of Object.entries(r)) {
      is(`${k}: 활주로 · 0 = 이륙한 쪽 시단 (${R.n1}) · 방향 +1`, [R.rwy, R.name, R.dir], [k, `활주로 ${R.n1} 시단`, 1]);
      is(`${k}: 계류장 브레이크 풀림은 버리고 GS 기준으로 이륙 시작 (활주이동 20 s 가 아닌 활주로 위)`, [(R.off || []).join(), R.rollUsed, R.startS > 60], ['brake', 'gs', true]);
      is(`${k}: 그림 = 이륙시작 → 반대쪽 EOR + 216 m · 편차 최대 40 m 안 (계류장 빠짐)`, [R.range.join(' → '), R.endAlong >= 216 && R.endAlong < 230, R.cross <= 40], ['이륙시작 → 반대쪽 EOR + 216 m', true, true]);
      is(`${k}: 이륙 활주 중(이륙 5 s 전) AGL 0 근처 (|AGL| < 2 m)`, Math.abs(R.agl) < 2, true);
    }
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
