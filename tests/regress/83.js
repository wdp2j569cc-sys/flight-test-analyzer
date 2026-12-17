'use strict';
/* 회귀 사례 83 (v0.80.2): 구간 위치도 범례 안쪽 · 가장자리 이벤트 이름표 안쪽 · 10의 거듭제곱 눈금 · 판정 기준 띠 (바람 제한 · 착륙 강하율). 실행기: tests/run.js */
module.exports = {
  id: '83', title: '83 위치도 범례 안 · 가장자리 이름표 · 눈금 10ⁿ · 기준 띠 (바람 제한 · 강하율 주의/부적합)',
  async run(T) {
    const { makeFlight, URL, is, browser } = T;
    const F = makeFlight({ extra: true }), csv = F.head + '\n' + F.rows.map(([, r]) => r).join('\n') + '\n';
    const pg = await browser.newPage({ viewport: { width: 1440, height: 900 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.goto(URL);
    const r = await pg.evaluate(async (csv) => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, wait = ms => new Promise(res => setTimeout(res, ms));
      await loadFiles([new File([csv], 's.csv')]); renderMapping(); await runAnalysis();
      // ① 가장자리 이름표: 그림 왼쪽 끝 16 px 안 → 'left' (글이 그림 밖으로 안 나감), 가운데 → 'right'
      o.anchor = [0.1, 50, 100].map(t => evtLabelAnns([{ t, label: '이륙시작1', color: '#000' }], [0, 100], null).ann[0].xanchor);
      // ② 바람 제한 · 수직 속도(m/s) 넣고 착륙 선택
      S.cfg.wlCross = 2; S.cfg.wlHead = 10;
      { const a = S.sig.alt_msl, n = a.v.length, v = new Float64Array(n);
        for (let i = 0; i < n; i++) { const j = Math.min(n - 1, i + 10), k = Math.max(0, i - 10); v[i] = (a.v[j] - a.v[k]) / ((a.t[j] - a.t[k]) || 1); }
        S.sig.vs = Object.assign({}, a, { label: '수직 속도', unit: 'm/s', v }); S.evtLay = null; }
      showTab('evt'); const s = $('#evtSel'); const op = [...s.options].find(x => /착륙|ld/i.test(x.textContent + x.value));
      o.hasLd = !!op; if (op) { s.value = op.value; s.dispatchEvent(new Event('change')); }
      await wait(2000);
      const W = $('#evtWind'), TS = $('#evtTs'), M = $('#evtTrk');
      const crit = d => ((d && d.layout && d.layout.shapes) || []).filter(x => x.name === 'crit');
      // 바람: 정풍 +10 하나 · 측풍 ±2 둘 = 3 (배풍 0 → 없음), 띠는 제한선에서 바깥쪽
      o.wind = crit(W).map(x => [Math.sign(x.y0) === Math.sign(x.y1), +Math.min(Math.abs(x.y0), Math.abs(x.y1)).toFixed(6)].join()).sort();
      o.windLab = [((W.layout.annotations) || []).filter(a => /^평균 /.test(a.text || '')).length, W.data.filter(d => /^평균 \(정풍 [-\d.]+ · 측풍 [-\d.]+ m\/s\)$/.test(d.name || '')).length,
        W.data.some(d => d.name === 'AC 25-7D 평균 구간'), ((W.layout.annotations) || []).some(a => /AC 25-7D/.test(a.text || ''))];      // 0.88.0: 평균값 · 평균 구간은 범례에 (그림 안 글자 없음)
      // 착륙 수직 속도 칸: 주의 · 부적합 띠 2, 이름표 있음
      const cs = crit(TS), ca = ((TS.layout.annotations) || []).filter(a => a.name === 'crit');
      o.sink = [cs.length, ca.length, ca.some(a => /강하율 주의/.test(a.text)), ca.some(a => /부적합/.test(a.text)), cs.every(x => x.y1 <= 0 && x.y0 < x.y1)];
      // ③ 구간 위치도: 범례 그림 안 · 자료 안 가림 · 범위로 맞춤 (domain 아님)
      o.map = M && M.layout ? [!!(M.layout.legend && M.layout.legend._in), legendClash(M), M.layout.xaxis.constrain, M.layout.yaxis.constrain] : null;
      // ④ 눈금 표기: SI 접두(µ·n·k) 대신 10의 거듭제곱
      o.exp = [W, TS, M].filter(d => d && d._fullLayout).flatMap(d => Object.keys(d._fullLayout).filter(k => /^[xy]axis\d*$/.test(k)).filter(k => d._fullLayout[k].exponentformat !== 'power' && !(d._fullLayout[k].tickformat || d.layout[k].exponentformat === 'power')).map(k => d.id + '.' + k + '=' + d._fullLayout[k].exponentformat));
      return o;
    }, csv);
    is('가장자리 이벤트 이름표 = 양 끝은 안쪽, 가운데는 가운데 (0.90.0 가로)', r.anchor, ['left', 'center', 'right']);
    is('착륙 이벤트 있음', r.hasLd, true);
    is('바람 기준 띠: 정풍 10 · 측풍 ±2 km/h (그림 m/s 2.777778 · 0.555556) → 3개, 모두 제한선 바깥쪽', r.wind, ['true,2.777778', 'true,0.555556', 'true,0.555556'].sort());
    is('바람 평균값 · AC 25-7D 평균 구간 = 범례 (그림 안 글자 0, 평균 범례 1, 구간 범례 있음, 구간 설명 글 없음)', r.windLab, [0, 1, true, false]);
    is('착륙 강하율 띠: 주의 · 부적합 둘 · 이름표 둘 · 아래(−) 쪽', r.sink, [2, 2, true, true, true]);
    is('구간 위치도: 범례 그림 안 · 겹침 0 · constrain range', r.map, [true, 0, 'range', 'range']);
    is('눈금 표기 10ⁿ (exponentformat power) — 아닌 축 없음', r.exp, []);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
