'use strict';
/* 회귀 사례 36 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '36', title: "36 비행조종방식(0x16진)·체계모드(2진) 이름표 + 내보내는 그림 글자 크기 하나로",
  async run(T) {
    const { makeFlight, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight(), H = base.H, mi = H.indexOf('FCS_MODE');
      const HEX = { 1: '0x60', 2: '0x52', 3: '0x55', 4: '0x53', 5: '0x50' }, SYS = { 1: '001', 2: '010', 3: '011', 4: '100', 5: '001' };
      let cur5 = 1;
      const mk = (fm, sm) => ['EGI_MODE,SYS_MODE,' + H.join(','), ...base.rows.map(([, r]) => { const c = r.split(','); if (c[mi] !== '') cur5 = +c[mi]; const m = c[mi] === '' ? '' : fm(+c[mi]); c[mi] = m; return ['3', sm(cur5), ...c].join(','); })].join('\n') + '\n';
      const variants = [['0x16진 · 2진 글자', mk(v => HEX[v], v => SYS[v])], ['10진(82) · 10진(2)', mk(v => parseInt(HEX[v], 16), v => parseInt(SYS[v], 2))], ['16진 숫자만(52) · 2진 글자', mk(v => HEX[v].slice(2), v => SYS[v])]];
      for (const [name, csv] of variants) {
        const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
        const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]);
          S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
          const segs = S.modes.values.map(v => modeName(v)), sys = [...new Set(Array.from(S.sig.sysmode.v))].map(sysModeName);
          return { map: [S.map.mode, S.map.sysmode], segs, sys, nTO: S.ev.TO.length, cur: (() => { S.tsSel = ['alt_msl', 'mode', 'sysmode']; showTab('ts'); return null; })() }; }, csv);
        is(`${name}: 열 판단 (EGI_MODE 는 조종방식 아님)`, r.map, ['0::FCS_MODE', '0::SYS_MODE']);
        is(`${name}: 비행조종방식 이름`, r.segs.sort(), ['자동이륙', '자동임무', '자동착륙', '지상대기', '활주이동']);
        is(`${name}: 체계모드 이름`, r.sys.sort(), ['이륙', '임무', '지상', '착륙']);
        await pg.waitForTimeout(400);
        const ax = await pg.evaluate(() => { const L = $('#tsPlot').layout; return Object.values(L).filter(a => a && a.ticktext).map(a => a.ticktext.join('/')); });
        is(`${name}: 시간 그래프 눈금에 이름`, ax.some(t => /자동이륙/.test(t)) && ax.some(t => /임무/.test(t) && /착륙/.test(t) && !/자동/.test(t)), true);
        is(`${name}: JS 오류 없음`, pe, []); await pg.close();
      }
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]); S.cfg.runways = [];
        $('[data-cfg=atoMode]').value = '0x52'; $('[data-cfg=rollRef]').value = 'mode'; $('[data-cfg=figPt]').value = '12'; await runAnalysis(); S.cfg = cleanCfg(S.cfg);
        const out = { ato: S.cfg.atoMode, roll: S.ev.TO[0].rollGS, rollRef: S.ev.TO[0].rollUsed };
        showTab('ts'); await sleep(400);
        const sizes = (lay) => { const s = new Set(); const walk = (o, inF) => { if (!o || typeof o !== 'object') return; for (const [k, v] of Object.entries(o)) { if (k === 'size' && inF && typeof v === 'number') s.add(v); else if (v && typeof v === 'object') walk(v, /font$/i.test(k)); } }; walk(lay, false); return [...s]; };
        for (const [id, w, h, opt] of [['#tsPlot', 1600, 840, {}], ['#tsPlot', 800, 820, { slot: 'half' }], ['#tsPlot', 1000, 600, { placeIn: 1000 / 96, keepTitle: true }], ['#tsPlot', 1000, 500, { placeIn: REPORT_IN, keepTitle: true }]]) {
          const { lay, px } = figLayout($(id), w, h, { placeIn: opt.placeIn ?? slotIn(w, h, opt.slot), keepTitle: !!opt.keepTitle });
          const inch = opt.placeIn ?? slotIn(w, h, opt.slot);
          (out.fig = out.fig || []).push({ n: sizes(lay).length, pt: +(px / (w / inch) * 72).toFixed(2), screen: sizes($(id).layout).length });
        }
        out.png = (await presImage($('#tsPlot'), 1600, 840) || '').slice(0, 22); out.svg = (await presImage($('#tsPlot'), 800, 400, { format: 'svg', placeIn: 800 / 96 }) || '').slice(0, 18);
        return out; }, variants[0][1]);
      is('자동이륙 방식 0x52 입력 → 82', r.ato, '82');
      is('자동이륙 방식 진입 기준으로 지상활주 시작', r.rollRef, 'mode');
      is('내보낸 그림: 글자 크기 한 가지 (화면은 여러 가지)', r.fig.map(x => [x.n, x.screen > 1]), r.fig.map(() => [1, true]));
      is('내보낸 그림: 놓일 크기에서 12 pt (±0.05)', r.fig.map(x => Math.abs(x.pt - 12) <= 0.05), [true, true, true, true]);
      is('PNG·SVG 만들어짐', [r.png, r.svg], ['data:image/png;base64,', 'data:image/svg+xml']);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
