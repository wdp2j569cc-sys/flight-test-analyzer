'use strict';
/* 회귀 사례 19 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '19', title: "19 비행 공역 이탈 점검 (다각형: 북쪽 경계·상한 1000 ft)",
  async run(T) {
    const { makeFlight, toCsv, URL, near, is, analyze, browser } = T;
    let r;
    {
      const as = [{ name: '시험공역', kind: 'poly', pts: [[37.49, 126.99], [37.49, 127.01], [37.58, 127.01], [37.58, 126.99]], floor: '', ceil: '1000', unit: 'ft', check: true, on: true },
        { name: '넓은 원', kind: 'circle', c: [37.55, 127.0], r: 20, ru: 'NM', floor: '', ceil: '', unit: 'ft', check: true, on: true }];
      r = await analyze(browser, [['flight.csv', toCsv(makeFlight())]], { cfg: { airspaces: as } });
      const A = r.asc && r.asc[0], B = r.asc && r.asc[1];
      // 상한(304.8 m) 초과: 고도 150+h > 304.8 → 110.96 s ~ 348.4 s, 북쪽 경계(37.58°): 292.64 s 이후 → 이탈 110.96 s ~ 접지 400 s
      near('이탈 시간 s', A && A.tOut, 400 - (80 + 154.8 / 5), 0.2);
      is('이탈 횟수', A && A.segs, 1);
      near('상한 초과 최대 m (450 − 304.8)', A && A.maxUp, 145.2, 0.6);
      near('수평 최대 이탈 m (13200 − 8905.6)', A && A.maxLat, 13200 - (37.58 - 37.5) * 111320, 45);
      is('반경 20 NM 원 안 → 이탈 없음', B && B.tOut, 0);
      is('품질 점검에 공역 행', r.qrows.filter(x => /^주의 시험공역/.test(x)).length, 1);
    }
    {
      const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.goto(URL);
      const got = await page.evaluate(() => ["37°30'15\"N 127°05'10\"E", '373015N 1270510E', 'N37 30 15 E127 05 10', '북위 37 30 15 동경 127 05 10', '37.504167, 127.086111', '127.086111,37.504167,0', '3730.25N 12705.1667E']
        .map(parseCoordLine).map(x => x && x.map(v => +v.toFixed(4))));
      for (const [i, x] of got.entries()) is(`좌표 읽기 ${i + 1}`, x, [37.5042, 127.0861]);
      is('JS 오류 없음 (좌표)', errs, []);
      await page.close();
    }

  },
};
