'use strict';
/* 회귀 사례 44 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '44', title: "44 경로 그림 글씨 없음 · 개요 고도-속도 = 체계모드만 · 모든 그래프 왼쪽/오른쪽 세로축 바로 넣기 · 체계모드 순서표 · 식별성(축 제목 색·상태 눈금 고르게·이벤트 이름 겹침)",
  async run(T) {
    const { makeFlight, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight({ extra: true }), sysAt = t => t < 20 ? '000' : t < 60 ? '001' : t < 83 ? '010' : t < 395 ? '011' : '100';
      const csv = 'SYS_MODE,' + base.head + '\n' + base.rows.map(([t, r], j) => (j % 25 === 0 ? sysAt(t) : '') + ',' + r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 's.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const o = {}, pick = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
        const noText = id => $(id).data.filter(t => /text/.test(t.mode || '')).length;
        showTab('ov'); await sleep(500);
        const A = $('#ovAlt').layout;
        o.ov = [A.shapes.filter(x => x.type === 'rect' && x.opacity === 0.11).length, A.shapes.filter(x => x.type === 'rect' && x.opacity === 0.15).length,
          A.annotations.filter(a => a.name === 'evLab').length, A.shapes.filter(x => x.type === 'line' && x.line && x.line.dash === 'dot').length > 0];
        o.ovChip = /inset/.test($('#ovAxEd .chip').style.boxShadow);
        // 체계모드 순서표
        o.seq = $$('#ovSys .seqT tr').slice(1).map(tr => tr.cells[1].textContent.trim());
        o.pre = $$('#ovSys tr.seq-pre').length; o.bar = $$('#ovSys .seqbar span').length; o.det = !!$('#ovSys details');
        o.el = $$('#ovSys tr.seqev').map(tr => tr.cells[tr.cells.length - 1].textContent);
        o.rep = (() => { const H = sysModeHtml(1000, false); return [/비행 시작/.test(H.seg), /seqbar/.test(H.seg)]; })();
        o.path = [noText('#ovMap')];
        showTab('trk'); await sleep(900); o.path.push(noText('#trkPlot'));
        // 고도 프로필: 오른쪽 세로축에 EAS
        pick($('#prAxEd [data-add="0|R"]'), 'eas'); await sleep(900);
        o.prof = [!!$('#trkProf').layout.yaxis2, $('#trkProf').data.some(t => /오른쪽 축/.test(t.name || '') && t.yaxis === 'y2'), JSON.parse(LS.getItem('fta.prAxes')).R];
        showTab('evt'); await sleep(900); o.path.push(noText('#evtTrk'));
        { const dv = document.createElement('div'); dv.style.width = '900px'; document.body.appendChild(dv); const t = S.ev.TO[0].pts.L.t;
          stackPlot(dv, [Object.assign(sigSeries('gs', 'raw', null), { panel: 1, axis: 'L1' })], { events: [{ t, label: 'A', color: '#000' }, { t: t + 3, label: 'B', color: '#000' }, { t: t + 200, label: 'C', color: '#000' }, { t: t + 200.5, label: 'D', color: '#000' }] });
          await sleep(400); { const an = dv.layout.annotations.filter(a => a.name === 'evLab'); o.stag = an.map(a => a.yshift); o.merged = an.map(a => a.text.replace(/<[^>]+>/g, '')).join('|'); } Plotly.purge(dv); document.body.removeChild(dv); }
        pick($('#evtAxEd [data-add="0|R"]'), 'hdg'); await sleep(900);
        o.evt = [S.evtLay && S.evtLay.hdg, JSON.parse(LS.getItem('fta.evtLay') || '{}').hdg, $('#evtTs').data.some(t => t.meta && t.meta.key === 'hdg')];
        $('#evtAxEd [data-rm$="|brake"]').click(); await sleep(900); o.evtRm = [S.evtLay.brake === undefined, $('#evtTs').data.some(t => t.meta && t.meta.key === 'brake')];
        // 시간 그래프: 칸 1 오른쪽에 기수방위(0.90.0: 칸 1 은 고도만 · 오른쪽 축 없음 → 우1), 왼쪽에 브레이크(단위 다름 → 좌2), × 로 빼기, 새 칸
        showTab('ts'); await sleep(700);
        o.tsRows = $$('#tsAxEd .axrow').length;
        pick($('#tsAxEd [data-add="0|R"]'), 'hdg'); await sleep(700);
        o.addR = [S.tsSel.includes('hdg'), panelOf('hdg') === panelOf('alt_msl'), axisOf('hdg'), $('#tsPlot').data.some(t => t.meta && t.meta.key === 'hdg'), $('[data-ts="hdg"]').checked];
        pick($('#tsAxEd [data-add="0|R"]'), 'w:trk'); await sleep(700); o.same = axisOf('w:trk');       // ° = 기수방위와 같은 눈금
        pick($('#tsAxEd [data-add="0|L"]'), 'brake'); await sleep(700); o.addL = [axisOf('brake'), panelOf('brake') === panelOf('alt_msl')];
        $('#tsAxEd [data-rm$="|hdg"]').click(); await sleep(700);
        o.rm = [S.tsSel.includes('hdg'), $('#tsPlot').data.some(t => t.meta && t.meta.key === 'hdg'), $('[data-ts="hdg"]').checked];
        const free = Object.keys(S.sig).find(k => !S.tsSel.includes(k)), pmax = Math.max(...S.tsSel.map(panelOf));
        pick($('#tsAxEd [data-addrow]'), free); await sleep(700);
        o.row = [$$('#tsAxEd .axrow').length - o.tsRows, panelOf(free) === pmax + 1, axisOf(free)];
        const L = $('#tsPlot').layout, axes = Object.keys(L).filter(k => /^yaxis/.test(k)).map(k => L[k]);
        const sy = axes.find(a => a.ticktext && a.ticktext.includes('임무'));
        o.rank = sy ? [sy.tickvals, sy.ticktext] : null;
        o.ttl = (L.annotations || []).some(a => (a.name === 'sigLeg' || /^endLab:/.test(a.name || '')) && /<span style="color:#/.test(a.text));      // 0.79.2 바깥 범례 → 0.90.0 선 끝 이름
        o.chip = $$('#tsAxEd .chip').every(c => /inset/.test(c.style.boxShadow));
        const t0 = $('#tsPlot').data.find(t => t.meta && t.meta.key === 'sysmode'); o.hov = t0 ? [t0.y.every(v => v === null || (v >= 0 && v <= 4)), t0.text.includes('임무')] : null;
        // 프로파일로 저장된 이착륙 배치 받기 (잘못된 축은 버림)
        await applyProfile({ evtLay: { gs: [2, 'R1'], bad: [1, 'X9'], aoa: [99, 'L2'] } }); o.prf = S.evtLay;
        o.gl = figTraces([{ type: 'scattergl', x: [1], y: [1] }, { type: 'scatter' }], 9).map(t => t.type);
        return o; }, csv);
      is('경로 그림(개요·비행경로·이착륙)에 글씨 없음', r.path, [0, 0, 0]);
      is('개요 고도-속도: 조종방식 띠 0, 체계모드 띠 5, 이벤트 이름 글씨 0, 이벤트 점선 없음 (v0.28)', r.ov, [0, 5, 0, false]);
      is('개요 축 칩 = 선 색 표시', r.ovChip, true);
      is('체계모드 순서표: 수행 순서대로 + 이륙(비행 시작)·접지(비행 종료) 시각 끼움', r.seq, ['대기', '지상', '이륙', '▲ 이륙 #1 (비행 시작)', '임무', '착륙', '▼ 접지 #1 (비행 종료)']);
      is('순서표: 비행 전 흐린 행 2 · 순서 막대 5칸 · 모드별 합계는 접어 둠', [r.pre, r.bar, r.det], [2, 5, true]);
      is('순서표 비행 경과: 비행 시작 T+0, 비행 종료 T+00:05:20', r.el, ['T+00:00:00', 'T+00:05:20']);
      is('보고서 순서표 (막대 없이)', r.rep, [true, false]);
      is('고도 프로필 오른쪽 세로축에 EAS 바로 그림 · 저장', r.prof, [true, true, ['eas']]);
      is('이벤트 이름(가로, 0.90.0): 가까우면 다음 줄로 올림, 멀면 첫 줄', [r.stag[1] > r.stag[0], r.stag[2] === r.stag[0]], [true, true]);
      is('이벤트 이름: 2 s 안의 이벤트는 한 이름표로 합침 (0.80.1)', r.merged, 'A|B|C · D');
      is('이착륙 시간 그래프: 칸 1 오른쪽에 기수방위 넣기 → 바로 그림 · 저장', r.evt, [[1, 'R1'], [1, 'R1'], true]);
      is('이착륙 시간 그래프: × 로 브레이크 빼기', r.evtRm, [true, false]);
      is('시간 그래프 편집기: 칸마다 한 줄', r.tsRows >= 3, true);
      is('칸 1 오른쪽에 기수방위(°) → 같은 칸 우1 (0.90.0 기본은 오른쪽 축 없음) · 바로 그림 · 신호 목록 체크', r.addR, [true, true, 'R1', true, true]);
      is('단위가 같으면 같은 눈금 (항적 방위 → 기수방위의 우1)', r.same, 'R1');
      is('칸 1 왼쪽에 브레이크(단위 다름) → 다른 칸에서 옮겨 와 좌2', r.addL, ['L2', true]);
      is('× 로 빼면 그림·목록에서 빠짐', r.rm, [false, false, false]);
      is('＋ 새 칸 → 맨 아래 새 칸 왼쪽', r.row, [1, true, 'L1']);
      is('체계모드 눈금 = 순번 0~4 (값 000·001·010·011·100 이어도 고르게)', r.rank, [[0, 1, 2, 3, 4], ['대기', '지상', '이륙', '임무', '착륙']]);
      is('체계모드 선 = 순번 · 마우스 올리면 이름', r.hov, [true, true]);
      is('한 칸에 여럿이면 선 끝 이름(0.90.0) · 범례에 선 색 (예전 축 제목 색)', r.ttl, true);
      is('칩마다 선 색 표시', r.chip, true);
      is('프로파일의 이착륙 배치 받기 (잘못된 축 버림, 칸 1~20 (PANEL_MAX, 0.90.2))', r.prf, { gs: [2, 'R1'], aoa: [20, 'L2'] });
      is('내보내는 그림은 WebGL 없이 (scattergl → scatter, v0.27.1)', r.gl, ['scatter', 'scatter']);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
