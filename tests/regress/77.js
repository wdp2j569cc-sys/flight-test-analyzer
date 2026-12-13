'use strict';
/* 회귀 사례 77 (0.77.1): 그래프 범례가 자료를 가리지 않음 · 빈 그래프 대신 안내 · 지점 이름표 겹침 없음. 실행기: tests/run.js
 * MATLAB 자체 시험의 ftlegend('clash') 와 같은 생각 — 범례 상자 안에 든 자료 점(선은 점 사이까지) · 글 수 = 0 */
module.exports = {
  id: '77', title: '77 범례 자리 · 신호 고정 색: 모든 탭 범례가 자료를 가리지 않음 · 꽉 찬 그래프는 밖으로 · 빈 순항 그래프 안내 · 지점 이름표 겹침 없음',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1400 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = { clash: [], inside: 0, legends: 0, overlap: [] }, smp = makeSample(), wait = ms => new Promise(res => setTimeout(res, ms));
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }] });
      cfgToUI(); renderRunwayUI(); filesChanged(); await runAnalysis();
      // 세로 지점 이름표(textangle −90) 상자끼리 겹침
      const evOverlap = d => { const L = (d.layout && d.layout.annotations) || [], B = [];
        for (const g of d.querySelectorAll('g.annotation')) { const k = +g.getAttribute('data-index'); if (L[k] && L[k].textangle === -90) { const b = boxIn(d, g); if (b) B.push(b); } }
        let n = 0; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j]; if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 1) n++; }
        return [B.length, n]; };
      for (const [tab, sub] of [['ov'], ['ts'], ['trk'], ['evt'], ['info'], ['xy'], ['tool', 'perf']]) {
        showTab(tab); if (sub) { TOOL.sub = sub; renderTool(); }
        await wait(1500);
        for (const d of document.querySelectorAll('.js-plotly-plot')) {
          if (!d.offsetParent || !d._fullLayout || !d._fullLayout.showlegend) continue;
          o.legends++; if (d.layout.legend && d.layout.legend._in) o.inside++;
          const n = legendClash(d); if (n) o.clash.push(`${d.id}:${n}`);
        }
        for (const id of ['tsPlot', 'evtTs', 'evtWind']) { const d = $('#' + id); if (d && d.offsetParent && tab !== 'info') { const [nb, nv] = evOverlap(d); if (nb) o.overlap.push(`${id}:${nb}/${nv}`); } }
      }
      // 0.77.2 신호 고정 색: 개요 고도 · 속도 그래프와 시간 그래프 · 이착륙 시간 그래프에서 같은 신호 = 같은 색 (= cfg.js SIG_COLOR)
      const colOf = (id, nm) => { const d = $('#' + id); const t = d && (d.data || []).find(x => x.name === nm); return t && t.line ? t.line.color : null; };
      showTab('ov'); await wait(800); o.ovc = ['alt_msl', 'radalt', 'eas', 'gs'].map(k => colOf('ovAlt', S.sig[k].label));
      showTab('ts'); await wait(800); o.tsc = ['alt_msl', 'radalt', 'eas', 'gs'].map(k => colOf('tsPlot', S.sig[k].label));
      showTab('evt'); await wait(1200); o.evc = ['gs', 'pitch'].map(k => colOf('evtTs', S.sig[k].label)); o.wind = colOf('evtWind', '정풍 (기체 계산)');
      o.want = ['alt_msl', 'radalt', 'eas', 'gs', 'pitch', 'head'].map(sigColor);
      // 0.77.5: 조종방식 구간 색은 그래프 선 색과 따로 (이착륙 높이 그래프의 '방식' 막대 ≠ RALT 선 색)
      o.modec = [S.modes.values.length > 1, S.modes.values.map(modeColor).filter(c => seriesPal().includes(c)).length, new Set(S.modes.values.slice(0, 8).map(modeColor)).size === Math.min(8, S.modes.values.length)];
      // 같은 색 신호 둘 (해발 고도 · 피치 = 파랑) 을 한 칸에 → 뒤 것은 다른 색
      const tmp = document.createElement('div'); tmp.style.cssText = 'width:600px;height:300px'; $('#tab-evt').appendChild(tmp);
      stackPlot(tmp, [Object.assign(sigSeries('alt_msl', 'raw', null), { panel: 1, axis: 'L1' }), Object.assign(sigSeries('pitch', 'raw', null), { panel: 1, axis: 'R1' })], { height: 300 }); await wait(500);
      o.clash2 = [tmp.data[0].line.color === sigColor('alt_msl'), tmp.data.find(t => t.name === S.sig.pitch.label).line.color !== sigColor('alt_msl')];
      const dsh = () => [tmp.data[0].line.dash, tmp.data.find(t => t.name === S.sig.pitch.label).line.dash]; o.dash = [dsh()];     // 0.77.4: 같은 칸 2번째 선 = 점선 (왼쪽 · 오른쪽 축이 달라도)
      stackPlot(tmp, [Object.assign(sigSeries('alt_msl', 'raw', null), { panel: 1, axis: 'L1' }), Object.assign(sigSeries('pitch', 'raw', null), { panel: 2, axis: 'L1' })], { height: 300 }); await wait(500);
      o.clash2.push(tmp.data.find(t => t.name === S.sig.pitch.label).line.color === sigColor('pitch')); o.dash.push(dsh());
      Plotly.purge(tmp); tmp.remove();
      // 비행 성능: 연료 열 없음 → 순항 그래프 대신 안내 · 상승 그래프 표준일 = 테이프라인 한 벌
      o.perf = [!$('#perfCruPlot').data, /연료량/.test($('#perfCruPlot').textContent), ($('#perfClbPlot').data || []).filter(t => /고도 칸/.test(t.name)).length, ($('#perfClbPlot').data || []).some(t => t.name === '테이프라인')];
      // 일부러 만든 그래프: 오른쪽 위가 차 있음 → 다른 빈 자리 / 모든 자리가 차 있음 → 오른쪽 밖
      showTab('tool'); TOOL.sub = 'perf'; renderTool(); await wait(300);
      const box = document.createElement('div'); box.style.cssText = 'width:600px;height:300px'; $('#tool-perf').appendChild(box);
      const tr2 = (y1, y2) => [{ type: 'scatter', mode: 'lines', name: 'A', x: [0, 1], y: [y1, y1] }, { type: 'scatter', mode: 'lines', name: 'B', x: [0, 1], y: [y2, y2] }];
      await drawPlot(box, tr2(0.97, 0.5), { xaxis: { range: [0, 1] }, yaxis: { range: [0, 1] } }); await wait(200);
      o.moved = [legendClash(box), box.layout.legend.x < 0.5 || box.layout.legend.y < 0.9, !!box.layout.legend._in];
      const full = []; for (let k = 0; k <= 20; k++) full.push(k / 20);
      await drawPlot(box, [{ type: 'scatter', mode: 'markers', name: 'A', x: full.flatMap(a => full.map(() => a)), y: full.flatMap(() => full) }, { type: 'scatter', mode: 'lines', name: 'B', x: [0, 1], y: [0, 1] }], { xaxis: { range: [-0.02, 1.02] }, yaxis: { range: [-0.02, 1.02] } }); await wait(200);
      o.out = [legendClash(box), box.layout.legend.x > 1, !!box.layout.legend._auto];
      return o;
    });
    is('모든 탭 범례: 자료 · 글을 가리는 것 0 (범례 있는 그래프 수 > 5, 그래프 안 범례 > 0)', [r.clash, r.legends > 5, r.inside > 0], [[], true, true]);
    is('지점 이름표 (시간 · 이착륙 시간 · 바람 그래프): 서로 겹침 0', r.overlap.filter(s => !/\/0$/.test(s)), []);
    is('지점 이름표를 실제로 셈 (시간 그래프 · 바람 그래프)', [r.overlap.some(s => /^tsPlot:/.test(s)), r.overlap.some(s => /^evtWind:/.test(s))], [true, true]);
    is('비행 성능: 연료 없음 → 순항 그래프 대신 안내 · 상승 그래프 표준일 = 테이프라인 한 벌', r.perf, [true, true, 1, false]);
    is('오른쪽 위가 찬 그래프: 범례가 빈 자리로 옮겨 가림 0 (그래프 안 그대로)', r.moved, [0, true, true]);
    is('모든 자리가 찬 그래프: 범례 오른쪽 밖 (그림 내보내기는 아래로 _auto)', r.out, [0, true, true]);
    is('0.77.2 고정 색: 개요 고도 · 속도 = 시간 그래프 = 표 (해발 남색 · RALT 초록 · EAS 갈색 · GS 장밋빛 빨강)', [r.ovc, r.tsc], [r.want.slice(0, 4), r.want.slice(0, 4)]);
    is('0.77.2 고정 색: 이착륙 시간 그래프 GS · 피치, 바람 그래프 정풍 (MATLAB fta_style.json 과 같은 표)', [r.evc, r.wind], [[r.want[3], r.want[4]], r.want[5]]);
    is('0.77.2 같은 색 신호 둘 (해발 고도 · 피치): 한 칸이면 앞 것 고정 색 · 뒤 것 다른 색, 다른 칸이면 둘 다 고정 색', r.clash2, [true, true, true]);
    is('0.77.4 선 모양: 같은 칸 2번째 선은 점선 (왼쪽 · 오른쪽 축이 달라도) · 다른 칸이면 둘 다 실선', r.dash, [['solid', 'dot'], ['solid', 'solid']]);
    is('0.77.5 조종방식 구간 색: 그래프 선 8색과 겹치는 색 0 · 구간마다 다른 색', r.modec, [true, 0, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
