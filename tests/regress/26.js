'use strict';
/* 회귀 사례 26 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '26', title: "26 비행 비교 · 추세 (이력)",
  needs: ["21"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { is, analyze, browser } = T;
    const { toolFlight, toolMore } = T.shared;
    let r;
    r = await analyze(browser, toolFlight, { more: toolMore,
      post: `const a = histEntryFromRecord(analysisRecord(), 'A'), b = histEntryFromRecord(JSON.parse(JSON.stringify(analysisRecord())), 'B');
        TOOL.hist = [a, b]; TOOL.sub = 'cmp'; showTab('tool'); await new Promise(r => setTimeout(r, 300));
        return { rows: $$('#cmpTable tr').length, traces: a.traces.to[0].t.length, over: ($('#cmpOver').data || []).length, trend: ($('#cmpTrend').data || [{ y: [] }])[0].y.length, corr: a.corr.length };` });
    is('비교 표 (머리 + 2 + 평균)', r.post.rows, 4);
    is('이착륙 겹쳐 보기 선 2개', r.post.over, 2);
    is('추세 점 2개', r.post.trend, 2);
    is('기록에 이착륙 부근 신호 (±40 s, 5 Hz)', r.post.traces, 401);
    is('기록에 보정 결과', r.post.corr, 2);
    is('JS 오류 없음', r.errs, []);

  },
};
