'use strict';
/* 회귀 사례 85 (0.84.3, docs/architecture-review.md §34 안 2 · §35 안 A): 같은 비행을 포천 04 · 논산 11L 위로 옮겨 그림 규칙이 같은지.
 *  샘플 비행(makeSample)의 위경도를 샘플 활주로 좌표(시단 거리 ÷ 길이, 중심선 편차 m)로 바꾼 뒤 각 내장 활주로 위로 옮김 (기수 방위도 같이 돌림).
 *  두 비행장 모두: 이착륙이 그 비행장 활주로로 잡힘 · 전체 궤적 처음 범위에 다른 비행장(약 180 km)이 들어가지 않음 · 이륙 그림 끝 규칙 · 착륙 그림 시작 규칙 · 높이 기준이 같음.
 *  0.84.0 전에는 논산 자료의 처음 범위가 두 비행장을 모두 담아 약 230 km 였음. */
module.exports = {
  id: '85', title: '85 비행장 비교: 같은 비행을 포천 04 · 논산 11L 위로 옮겨 활주로 선택 · 지도 범위 · 이착륙 그림 구간이 같은 규칙',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1400, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear());
      const smp = makeSample(), SG = rwyGeomOf({ lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21' });
      const out = {};
      for (const pre of RWY_PRESET) {
        const G = rwyGeomOf(pre), c = Math.cos(G.la1 * Math.PI / 180), h = G.hdg * Math.PI / 180, dh = G.hdg - SG.hdg;
        const move = (la, lo) => { const q = rwyPos(SG, +la, +lo, 1), s = q.along / SG.len * G.len, x = q.cross;      // 오른쪽 +
          return [(G.la1 + (s * Math.cos(h) - x * Math.sin(h)) / 111320).toFixed(7), (G.lo1 + (s * Math.sin(h) + x * Math.cos(h)) / (111320 * c)).toFixed(7)]; };
        const gl = smp.gps.split('\n'), gh = gl[0].split(','), iLa = gh.indexOf('GPS_LAT_deg'), iLo = gh.indexOf('GPS_LON_deg');
        const gps = [gl[0], ...gl.slice(1).map(l => { const v = l.split(','); if (v[iLa] && v[iLo]) [v[iLa], v[iLo]] = move(v[iLa], v[iLo]); return v.join(','); })].join('\n');
        const fl = smp.fcc.split('\n'), fh = fl[0].split(','), iH = fh.indexOf('AHRS_HDG_deg');
        const fcc = [fl[0], ...fl.slice(1).map(l => { const v = l.split(','); if (v[iH] !== '' && isFinite(v[iH])) v[iH] = (((+v[iH] + dh) % 360 + 360) % 360).toFixed(2); return v.join(','); })].join('\n');
        S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([fcc])); await addFile('gps.csv', new Blob([gps]));
        S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
        Object.assign(S.cfg, { runways: JSON.parse(JSON.stringify(RWY_PRESET)) }); cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
        const V = S.grid.v, lay = fitGeoRange(geoLayout(V.lat.find(isFinite)), 0, S.grid.N - 1), xr = lay.xaxis.range, yr = lay.yaxis.range;
        const other = RWY_PRESET.map(rwyGeomOf).find(R => R.label !== G.label), has = R => R.lo1 > xr[0] && R.lo1 < xr[1] && R.la1 > yr[0] && R.la1 < yr[1];
        const km = Math.max((xr[1] - xr[0]) * 111.32 * c, (yr[1] - yr[0]) * 111.32);
        const evs = [...S.ev.TO, ...S.ev.LD].map(e => { const { i0, i1 } = evtPlotRange(e), P = profCtx(e, i0, i1);
          return { type: e.type, rwy: e.rwy ? e.rwy.label : null, aName: P.PR && P.PR.aName, bName: P.PR && P.PR.bName, agl: P.AG ? 'agl' : P.F && V.radalt ? 'ralt' : 'msl' }; });
        out[G.label] = { n: [S.ev.TO.length, S.ev.LD.length], own: has(G), other: has(other), km: km < 20, evs };
      }
      return out;
    });
    const [P, N] = RWY_PRESET_LABELS.map(k => r[k]);
    for (const [k, R] of Object.entries(r)) {
      is(`${k}: 이륙 · 접지 1회 이상`, R.n.every(x => x >= 1), true);
      is(`${k}: 이착륙 모두 이 활주로로 잡힘`, R.evs.map(e => e.rwy).filter(x => x !== k), []);
      is(`${k}: 전체 궤적 처음 범위 = 자기 활주로 보임 · 다른 비행장 빠짐 · 20 km 안`, [R.own, R.other, R.km], [true, false, true]);
    }
    is('두 비행장 이착륙 그림 구간 규칙 · 높이 기준 같음 (시작 · 끝 이름)', JSON.stringify(P.evs.map(e => [e.type, e.aName, e.bName, e.agl])), JSON.stringify(N.evs.map(e => [e.type, e.aName, e.bName, e.agl])));
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
const RWY_PRESET_LABELS = ['포천 G-217 04/22', '논산 G-536 11L/29R'];
