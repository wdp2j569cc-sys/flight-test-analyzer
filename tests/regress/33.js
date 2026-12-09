'use strict';
/* 회귀 사례 33 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '33', title: "33 사용성 측정 (과업 시간·횟수, SUS, 기존 방법 대비)",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.accept()); await pg.goto(URL);
      const u = await pg.evaluate(async () => {
        const o = {};
        o.sus = [susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1]), susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3]), susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5]), susScore([4, 2, 4, 2, 4, 2, 4, 2, 4]), susScore([6, 1, 5, 1, 5, 1, 5, 1, 5, 1])];
        o.grade = [susGrade(90), susGrade(70), susGrade(40)];
        const d = { tasks: [
          { pid: 'P1', method: '이 프로그램', task: 'T1 x', sec: 300, result: '성공', err: 1 }, { pid: 'P2', method: '이 프로그램', task: 'T1 x', sec: 500, result: '도움 받고 성공', err: 3 },
          { pid: 'P1', method: '기존 방법', task: 'T1 x', sec: 1200, result: '성공' }, { pid: 'P2', method: '기존 방법', task: 'T1 x', sec: 1000, result: '실패' }], sus: [{ method: '이 프로그램', score: 80 }, { method: '이 프로그램', score: 70 }] };
        const sm = uxSummary(uxClean(d));
        o.sum = sm.tasks.map(t => [t.method, t.n, t.med, t.ok, t.help, t.err]); o.ratio = sm.ratio.map(x => +x.r.toFixed(3)); o.susSt = sm.sus.map(x => [x.n, x.mean, +x.sd.toFixed(2)]);
        // 실제 흐름: 과업 시작 → 파일 열기 → 설정 바꿔 분석 2번 → 오류 → 끝
        LS.removeItem('fta.ux'); showTab('tool'); TOOL.sub = 'ux'; renderTool();
        $('#uxStart').click();
        o.badge = !!$('#uxBadge');
        $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
        S.cfg.toHeight = 20; await runAnalysis(); msg('시험 오류', 'err');
        showTab('tool'); TOOL.sub = 'ux'; renderTool(); $('[data-uxend="성공"]').click();
        const t = uxLoad().tasks[0]; o.task = [t.method, t.result, t.open, t.run >= 2, t.cfg, t.err >= 1]; o.badgeGone = !$('#uxBadge');
        o.evil = uxClean({ tasks: [{ pid: '<script>', method: 'x', task: 'T', sec: 'nan' }, { pid: '<i>', method: '기존 방법', task: '<b>T</b>', sec: 5, result: '??', run: 'x' }] }).tasks;
        o.csv = uxCsv().split('\n')[0];
        return o;
      });
      is('SUS 점수 (100·50·0·답 빠짐·범위 밖)', u.sus.map(x => x === null ? null : x), [100, 50, 0, null, null]);
      is('SUS 해석', u.grade, ['아주 좋음', '평균 이상', '나쁨']);
      is('과업 요약 (방법별 n·중앙값·성공·도움·오류)', u.sum, [['기존 방법', 2, 1100, 1, 0, 0], ['이 프로그램', 2, 400, 1, 1, 2]]);
      is('기존 방법 대비 시간 비율 (400 ÷ 1100)', u.ratio, [0.364]);
      is('SUS 통계', u.susSt, [[2, 75, 7.07]]);
      is('과업 중 표시 / 끝나면 사라짐', [u.badge, u.badgeGone], [true, true]);
      is('과업 중 횟수 (파일 열기·분석·설정 바꿈·오류)', u.task, ['이 프로그램', '성공', 1, true, 1, true]);
      is('가져온 기록 정리 (시간 없음 버림, 꺾쇠 제거, 결과·숫자 정리)', u.evil.map(t => [t.pid, t.method, t.task, t.result, t.run]), [['i', '기존 방법', 'bT/b', '실패', 0]]);
      is('기록 CSV 머리', u.csv, '종류,참가자,방법,과업,시작,걸린 시간(초),결과,분석 실행,설정 바꿈,오류 메시지,파일 열기,내보내기,SUS');
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
