'use strict';
/* 회귀 사례 79 (v0.78.0): GNSS 품질 — 위성 수 · HDOP 열 자동 인식, 나쁜 구간이 이륙 활주와 겹치면 품질 탭 경고, 활주 위치 불확도 × HDOP, 분석 기록 results.gnss. 실행기: tests/run.js */
module.exports = {
  id: '79', title: '79 GNSS 품질: 위성 수 · HDOP 열 인식 · 이륙 활주 중 나쁜 구간 경고 · 위치 불확도 × HDOP · 기록',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample();
      const load = async gps => {
        S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([gps]));
        S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
        Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }] });
        cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
      };
      // 1) 열 없는 샘플: GNSS 칸 없음 (예전과 같음)
      await load(smp.gps);
      const e0 = S.ev.TO[0], tA = S.grid.t[e0.R] + 2, tB = S.grid.t[e0.R] + 6, lt = S.sig.lat.t;
      o.none = [gnssOn(dataOf()), S.quality.rows.filter(x => x.item === 'GNSS').length, 'gnss' in analysisRecord().results, eventUncOn(dataOf(), e0).gnss];
      // 2) GPS 줄마다 위성 수 · HDOP: 기본 12 · 0.8, 이륙 활주 시작 +2 ~ +6 s 는 위성 4 · HDOP 3.5
      const L = smp.gps.trim().split('\n'); o.rows = L.length - 1 === lt.length;
      const gps = [L[0] + ',NUM_SATS,HDOP', ...L.slice(1).map((ln, k) => { const bad = lt[k] >= tA && lt[k] <= tB; return ln + (bad ? ',4,3.5' : ',12,0.8'); })].join('\n');
      await load(gps);
      o.map = [String(S.map.nsat).replace(/^\d+::/, ''), String(S.map.hdop).replace(/^\d+::/, ''), !!S.grid.v.nsat, !!S.grid.v.hdop];
      const G = gnssOn(dataOf()), e = S.ev.TO[0];
      o.seg = [G.segs.length, G.segs[0] && Math.abs(G.segs[0].t0 - tA) < 0.5, G.segs[0] && Math.abs(G.segs[0].dur - 4) < 0.6, G.satMin, G.hdopMax];
      const Q = S.quality.rows.filter(x => x.item === 'GNSS');
      o.q = [Q.length, Q[0].status, Q[1] && Q[1].status, Q[1] && /이륙 #1/.test(Q[1].note)];
      const u = eventUncOn(dataOf(), e);
      o.unc = [u.gnss && u.gnss.hdopMax, u.gnss && +u.gnss.uPos.toFixed(4), u.notes.some(n => /GNSS 품질 나쁨/.test(n)), evtUncRows(e).some(x => /GNSS \(활주 중\)/.test(x))];
      const rec = analysisRecord();
      o.rec = [rec.results.gnss && rec.results.gnss.segs.length, rec.results.gnss && rec.results.gnss.hdopMax, rec.results.takeoffs[0].gnss && rec.results.takeoffs[0].gnss.uPos, rec.results.landings[0].gnss && rec.results.landings[0].gnss.badDur];
      // 3) 기준을 바꾸면 (HDOP 4 · 위성 3) 나쁜 구간 없음
      Object.assign(S.cfg, { gnssMaxHdop: 4, gnssMinSat: 3 }); o.loose = gnssOn(dataOf()).segs.length;
      return o;
    });
    is('열 없음: GNSS 계산 · 품질 줄 · 기록 칸 · 불확도 칸 모두 없음 (예전과 같음)', r.none, [null, 0, false, null]);
    is('GPS 줄 수 = 위도 값 수 (줄마다 위성 수 · HDOP 를 붙임)', r.rows, true);
    is('열 자동 인식: NUM_SATS → 위성 수 · HDOP → HDOP, 공통 시간축에 들어감', r.map, ['NUM_SATS', 'HDOP', true, true]);
    is('나쁜 구간 1곳: 활주 시작 +2 s 부터 약 4 s, 위성 최소 4 · HDOP 최대 3.5', r.seg, [1, true, true, 4, 3.5]);
    is('품질 탭: 전체 줄 주의 · 나쁜 구간 줄은 이륙 #1 활주와 겹쳐 경고', r.q, [2, '주의', '경고', true]);
    is('이륙 #1 불확도: 활주 중 HDOP 3.5 → 위치 σ = 1.5 × 3.5 = 5.25 m, 알림 · 표 줄', r.unc, [3.5, 5.25, true, true]);
    is('분석 기록: results.gnss (구간 1 · HDOP 3.5) · takeoffs[0].gnss.uPos 5.25 · 착륙 활주는 나쁜 시간 0', r.rec, [1, 3.5, 5.25, 0]);
    is('기준을 HDOP 4 · 위성 3 으로 바꾸면 나쁜 구간 없음', r.loose, 0);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
