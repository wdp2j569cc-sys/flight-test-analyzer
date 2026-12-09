'use strict';
/* 회귀 사례 24 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '24', title: "24 명령 추종: 고도 명령 계단 150→450 m (80 s), 450→150 m (300 s)",
  needs: ["21"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { near, is, analyze, browser } = T;
    const { toolFlight, toolMore } = T.shared;
    let r;
    r = await analyze(browser, toolFlight, { more: toolMore,
      post: `const k = Object.keys(S.sig).find(x => x.startsWith('x:') && /ALT_CMD/.test(x)); const P = trackPairs()[0];
        const R = trackingAnalysis({ cmd: k, act: 'alt_msl', band: 15, wrap: false, air: false, mode: '' });
        return { auto: P ? [P.cmd === k, P.act] : null, steps: R.steps.map(s => ({ t: s.t - S.t0, rise: s.rise, over: s.over, settle: s.settle, sse: s.sse })) };` });
    is('명령 열 자동 짝 (ALT_CMD ↔ 고도)', r.post.auto, [true, 'alt_msl']);
    is('계단 2개', r.post.steps.length, 2);
    const [s1, s2] = r.post.steps;
    near('계단1 시각 s (명령 10 Hz: 직전 샘플)', s1 && s1.t, 80, 0.11); near('계단1 상승시간 s (86→134)', s1 && s1.rise, 48, 0.1); near('계단1 오버슈트 %', s1 && s1.over, 0, 0.01);
    near('계단1 정착시간 s (±15 m: 137 s)', s1 && s1.settle, 57, 0.1); near('계단1 정상상태 오차 m', s1 && s1.sse, 0, 0.01);
    near('계단2 상승시간 s (310→390)', s2 && s2.rise, 80, 0.1); near('계단2 정착시간 s (395 s)', s2 && s2.settle, 95, 0.1);

  },
};
