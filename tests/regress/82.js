'use strict';
/* 회귀 사례 82 (v0.79.2, §29 안 5 · 7): 시간 그래프 칸 오른쪽 바깥 범례 · 비행경로 탭 조종방식 범례 = 위 색 띠 하나. 실행기: tests/run.js */
module.exports = {
  id: '82', title: '82 시간 그래프 칸마다 오른쪽 바깥 범례 (축 제목 = 단위) · 비행경로 탭 조종방식 색 띠 하나 (그림 범례에서 뺌)',
  async run(T) {
    const { makeFlight, URL, is, browser } = T;
    const F = makeFlight({ extra: true }), csv = F.head + '\n' + F.rows.map(([, r]) => r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, wait = ms => new Promise(res => setTimeout(res, ms));
      await loadFiles([new File([csv], 's.csv')]); renderMapping(); await runAnalysis();
      // ① 시간 그래프: 한 칸에 셋(같은 단위 km/h) + 한 칸에 하나
      { const dv = document.createElement('div'); dv.style.width = '1100px'; document.body.appendChild(dv);
        const ser = [['gs', 1], ['eas', 1], ['tas', 1], ['alt_msl', 2]].map(([k, p]) => Object.assign(sigSeries(k, 'raw', null), { panel: p, axis: 'L1' }));
        stackPlot(dv, ser, {}); await wait(400);
        // 0.90.0: 2~4개는 오른쪽 범례 대신 선 끝 이름 (endLab:키) — 바깥 범례 없음
        const L = dv.layout, leg = L.annotations.filter(a => /^endLab:/.test(a.name || ''));
        o.leg = [L.annotations.filter(a => a.name === 'sigLeg').length, leg.every(a => a.xref === 'paper' && a.x === 1 && a.xanchor === 'left'), leg.length,
          ser.slice(0, 3).every(x => leg.some(a => a.text.includes(`color:${x.color}`))), L.margin.r > 18];
        o.ttl = [L.yaxis.title.text.replace(/<[^>]+>/g, '').endsWith('[km/h]'), (L.yaxis.title.text.match(/<span/g) || []).length, /<span/.test(L.yaxis2.title.text)];
        // 범례 글자는 그림 밖 (플롯 오른쪽 끝보다 오른쪽)
        const fl = dv._fullLayout; o.out = fl.margin.l + fl._size.w <= dv.querySelector('.annotation').getBoundingClientRect().left - dv.getBoundingClientRect().left + 1;
        // 개요처럼 legend: true 면 위 한 줄 범례 그대로 (바깥 범례 없음)
        stackPlot(dv, ser, { legend: true }); await wait(300);
        o.ovl = [dv.layout.annotations.filter(a => a.name === 'sigLeg').length, dv.layout.showlegend];
        // 칸마다 하나뿐이면 바깥 범례 없음 · 오른쪽 여백 그대로
        stackPlot(dv, ser.slice(2), {}); await wait(300);
        o.one = [dv.layout.annotations.filter(a => a.name === 'sigLeg').length, dv.layout.margin.r];
        Plotly.purge(dv); document.body.removeChild(dv); }
      // ② 시간 탭 실제 그래프도 오류 없이
      showTab('ts'); await wait(700); o.ts = !!$('#tsPlot').data;
      // ③ 비행경로 탭: 색 띠 하나 · 그림 범례에 조종방식 없음
      showTab('trk'); await wait(1200);
      const names = S.modes.values.map(modeName), key = $('#trkKey');
      o.key = [key.querySelector('b').textContent, [...key.querySelectorAll('.mk')].map(x => x.textContent).every(n => names.includes(n)), key.querySelectorAll('.mk').length >= 1];
      const inLeg = id => $(id).data.filter(t => t.showlegend !== false && names.includes(t.name)).length;
      o.noModeLeg = [inLeg('#trkPlot'), inLeg('#trkProf'), $('#trkPlot').layout.legend.title.text];
      o.lines = $('#trkPlot').data.filter(t => names.includes(t.name)).length > 0;
      document.querySelector('input[name=trkColor][value=phase]').click(); await wait(900);
      o.phase = [key.querySelector('b').textContent, key.querySelectorAll('.mk').length >= 2];
      document.querySelector('input[name=trkColor][value=alt]').click(); await wait(900);
      o.alt = key.querySelector('b').textContent;     // 평면 = 고도 색 막대, 3D · 프로필 = 조종방식
      return o;
    }, csv);
    is('시간 그래프: 셋 있는 칸은 선 끝 이름 3개 (0.90.0, 바깥 범례 없음) · 선 색 · 오른쪽 여백 늘림', r.leg, [0, true, 3, true, true]);
    is('축 제목 (0.90.5 사용자: 언제나 신호 이름): 셋(같은 단위) = 이름 3개(선 색 · 모양) + [km/h] / 하나 = 이름', [r.ttl[0], r.ttl[1], r.ttl[2]], [true, 3, false]);
    is('범례 글자는 그림 밖 (오른쪽)', r.out, true);
    is('개요처럼 위 한 줄 범례면 바깥 범례 없음', r.ovl, [0, true]);
    is('칸마다 하나면 바깥 범례 없음 · 여백 18', r.one, [0, 18]);
    is('비행경로 탭 색 띠: 제목 · 조종방식 이름', [r.ts, ...r.key], [true, '비행조종방식', true, true]);
    is('평면 경로 · 고도 프로필 범례에 조종방식 없음 (선은 그대로)', [...r.noModeLeg, r.lines], [0, 0, '지점 · 활주로', true]);
    is('색 구분 = 비행구간 → 색 띠도 비행구간 · 고도 → 조종방식 (3D · 프로필)', [...r.phase, r.alt], ['비행구간', true, '비행조종방식']);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
