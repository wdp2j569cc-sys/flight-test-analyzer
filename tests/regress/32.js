'use strict';
/* 회귀 사례 32 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '32', title: "32 검증 — 기존 방법과 비교 (차이·En·합격, 누적 통계)",
  async run(T) {
    const { X, is, analyze, browser, main } = T;
    let r;
    r = await analyze(browser, main, { post: `
      const L = S.ev.TO[0], D = S.ev.LD[0], out = {};
      renderValid();
      out.keys = valItems().map(x => x.key);
      VAL.method = '수작업';
      VAL.ref = { 'TO1.roll': { v: '400', U: '' }, 'LD1.roll': { v: String(${X.ldRollDist}), U: '' }, 'LD1.sink': { v: '3', U: '' }, 'TO1.time': { v: fmtClock(L.pts.L.t - 0.02), U: '' }, 'FL1.dur': { v: '5:19.98', U: '' } };
      out.rows = valRows().filter(x => isFinite(x.ref)).map(x => [x.key, +x.d.toFixed(3), x.ok]);
      VAL.ref['TO1.roll'] = { v: '430', U: '2' };
      const bad = valRows().find(x => x.key === 'TO1.roll'); out.bad = [+bad.d.toFixed(2), +bad.En.toFixed(2), bad.ok];
      // 자정 걸침: 프로그램 00:00:00.005, 기존 23:59:59.995 → +0.01 s
      const off = S.cfg.tOffset; S.cfg.tOffset = -(((L.pts.L.t) % 86400 + 86400) % 86400) + 0.005; VAL.ref['TO1.time'] = { v: '23:59:59.995', U: '' };
      out.wrap = +valRows().find(x => x.key === 'TO1.time').d.toFixed(4); S.cfg.tOffset = off; VAL.ref['TO1.time'] = { v: fmtClock(L.pts.L.t - 0.02), U: '' };
      const rec = analysisRecord(); out.recN = rec.validation.rows.length; out.method = rec.validation.method;
      const h = histClean(histEntryFromRecord(JSON.parse(JSON.stringify(rec)), 'x')); TOOL.hist = [h, h];
      const st = valStats(valHistRows()); out.st = { n: st.dist.n, pass: st.dist.pass, bias: +st.dist.bias.toFixed(2) };
      out.csv = valImportCsv(valTemplateCsv().replace('LD1.sink,착륙 #1 접지 강하율,3,', 'LD1.sink,착륙 #1 접지 강하율,2.9,0.2'));
      out.imp = VAL.ref['LD1.sink'];
      out.evil = valClean({ method: '<b>', rows: [{ kind: 'dist', key: 'x', name: '<img>', d: 'abc' }, { kind: 'nope' }] });
      renderValid(); out.html = $('#valTable').rows.length;
      return out;` });
    is('JS 오류 없음', r.errs, []);
    is('검증 항목', r.post.keys, ['TO1.time', 'TO1.roll', 'LD1.time', 'LD1.sink', 'LD1.roll', 'FL1.dur']);
    is('참값을 기존 값으로 → 모두 합격', r.post.rows.map(x => x[2]), [true, true, true, true, true]);
    is('시각 차이 = +0.02 s (기존이 한 샘플 빠름)', r.post.rows.find(x => x[0] === 'TO1.time')[1], 0.02);
    is('30 m 어긋난 값 → 불합격 (En > 1)', [r.post.bad[0] < -29, r.post.bad[1] > 1, r.post.bad[2]], [true, true, false]);
    is('자정 걸친 시각 차이', r.post.wrap, 0.01);
    is('분석 기록에 검증 (5항목, 방법)', [r.post.recN, r.post.method], [5, '수작업']);
    is('누적: 이력 2회 × 거리 2항목', r.post.st.n, 4);
    is('CSV 가져오기 (값·불확도)', [r.post.csv >= 1, r.post.imp], [true, { v: '2.9', U: '0.2' }]);
    is('이력 검증값 정리 (모르는 종류 버림, 글자 수 → null)', [r.post.evil.rows.length, r.post.evil.rows[0].d, r.post.evil.method], [1, null, '<b>']);
    is('검증 표 그림 (머리 + 6행)', r.post.html, 7);

  },
};
