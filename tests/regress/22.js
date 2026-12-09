'use strict';
/* 회귀 사례 22 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '22', title: "22 계산 채널 (수식)",
  needs: ["21"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { near, is, analyze, checkCore, browser } = T;
    const { toolFlight, toolMore } = T.shared;
    let r;
    r = await analyze(browser, toolFlight, { more: toolMore, cfg: { formulas: [
        { name: '지형', unit: 'm', expr: 'alt_msl - radalt' }, { name: 'vs2', unit: 'm/s', expr: 'smooth(deriv(alt_msl), 1)' },
        { name: '거리', unit: 'm', expr: 'integ(gs / 3.6)' }, { name: '명령오차', unit: 'm', expr: 'alt_msl - [ALT_CMD]' }, { name: '조건', expr: 'alt_msl > 300 ? 1 : 0' },
        { name: '틀림', expr: 'alt_msl +' }, { name: '없는것', expr: 'foo * 2' }] },
      post: `const at = (k, t) => S.grid.v['f:' + k][lowerBound(S.grid.t, S.grid.t[0] + t)];
        return { terr: at('지형', 200), vs: at('vs2', 110), dist: at('거리', 429.9), err: at('명령오차', 200), cond: [at('조건', 50), at('조건', 200)], errs: TOOL.fxErr, inTs: !!S.sig['f:지형'] && Object.keys(S.sig).includes('f:vs2') };` });
    checkCore(r);
    near('alt_msl − radalt (공중) m', r.post.terr, 150, 0.05);
    near('smooth(deriv(alt_msl)) 상승 중 m/s', r.post.vs, 5, 0.05);
    near('integ(gs/3.6) 끝까지 이동 거리 m (400 + 12800 + 400)', r.post.dist, 13600, 20);
    near('[추가 신호] 참조: 고도 − 고도 명령 (순항) m', r.post.err, 0, 0.05);
    is('조건식 ? :', r.post.cond, [0, 1]);
    is('수식 오류 표시', Object.keys(r.post.errs || {}).sort(), ['없는것', '틀림']);
    is('계산 채널이 신호 목록에', r.post.inTs, true);

  },
};
