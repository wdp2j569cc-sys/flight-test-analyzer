'use strict';
/* 회귀 사례 58 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '58', title: "58 v0.40: 이중 계통 #1·#2 — 짝 찾기 · 선택 신호 · #1 끊김 자동 · 고정 · 시각 지정 · 계통 간 차이 · 이착륙 중 전환 · 기록",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      // ADS1 = EAS, ADS2 = EAS + off (km/h, 10 Hz). 선택 신호 ADS_SEL: swAt 초부터 2. PITCH#1 = 0.5, PITCH#2 = 0.7 (°). RPM_1·RPM_2 = 엔진 두 대 (짝 아님)
      const base = makeFlight();
      const mk = ({ off = 3, swAt = 200, sel = true, hole = null }) => {
        const H = ['ADS1_EAS_KMH', 'ADS2_EAS_KMH', ...(sel ? ['ADS_SEL'] : []), 'PITCH#1', 'PITCH#2', 'RPM_1', 'RPM_2'];
        return H.join(',') + ',' + base.head + '\n' + base.rows.map(([t, row]) => {
          if (Math.round(t * 50) % 5) return H.map(() => '').join(',') + ',' + row;
          const v = (t <= 60 ? 0 : t <= 80 ? 2 * (t - 60) : t <= 400 ? 40 : Math.max(0, 40 - 2 * (t - 400))) * 3.6;
          const a = hole && t > hole[0] && t < hole[1] ? '' : v.toFixed(3);
          return [a, (v + off).toFixed(3), ...(sel ? [t < swAt ? 1 : 2] : []), '0.5', '0.7', '2000', '2100'].join(',') + ',' + row; }).join('\n') + '\n';
      };
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([A, B, C, D, RW]) => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        const open = async (txt, nm) => { S.files = []; await loadFiles([new File([txt], nm)]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis(); };
        const rel = t => +(t - S.t0).toFixed(2), segs = k => S.red[k] ? S.red[k].segs.map(g => g.ch) : null;
        o.chan = ['ADS1_IAS', 'ADS 2 IAS', 'EGI_2_LAT', 'IAS#2', 'IAS (#1)', 'GPS2Lat', '계통1 고도', 'RPM_1', 'ENG1_RPM', 'N1', 'WOW_LMG'].map(h => { const c = chanOf(h); return c ? `${c.fam}${c.no}` : null; });
        await open(A, 'a.csv');
        o.pairs = Object.fromEntries(Object.entries(S.redPairs).map(([k, P]) => [k, [unref(P.r1).h, unref(P.r2).h, P.fam]]));
        o.selA = [segs('eas'), S.red.eas && S.red.eas.sw.length, S.red.eas && rel(S.red.eas.sw[0].t), /선택 신호 ADS_SEL/.test(S.red.eas.src), +S.red.eas.sw[0].jump.toFixed(2)];
        o.valA = [+sigAt('eas', S.t0 + 150).toFixed(2), +sigAt('eas', S.t0 + 250).toFixed(2), +sigAt('c1:eas', S.t0 + 250).toFixed(2), +sigAt('c2:eas', S.t0 + 150).toFixed(2), S.sig['c1:eas'].label, S.sig['c2:eas'].label];
        o.pitch = [segs('pitch'), /자동 \(선택 신호 없음/.test(S.red.pitch.src), +sigAt('pitch', S.t0 + 100).toFixed(2)];
        o.diffA = [+Math.abs(S.red.eas.diff.max).toFixed(2), S.red.eas.diff.tol, S.quality.rows.filter(q => q.item === '계통 간 차이' && /대기속도/.test(q.sig)).map(q => q.status)[0],
          S.quality.rows.some(q => q.item === '이중 계통' && /전환 1회/.test(q.value)), S.quality.rows.some(q => q.item === '이착륙 중 계통 전환')];
        o.ev = [S.ev.TO.length, S.ev.LD.length];
        const R = analysisRecord(); o.rec = [Object.keys(R.results.redundancy).sort(), R.results.redundancy.eas.switches.length, R.results.redundancy.eas.segments.map(g => g.ch), !!R.results.grid.columns['c2:eas']];
        o.csv = Object.keys(S.grid.v).map(gridHead).includes('대기속도 EAS #2[km/h]');
        showTab('data'); o.ui = [$$('#redBox [data-red2]').length, $$('#redBox [data-redmode]').length, /ADS2_EAS_KMH/.test($('#redBox').innerText)];
        await open(B, 'b.csv'); o.evsw = S.quality.rows.filter(q => q.item === '이착륙 중 계통 전환').map(q => [q.value, q.status]);
        await open(C, 'c.csv'); o.auto = [segs('eas'), S.red.eas.sw.map(x => rel(x.t) > 149 && rel(x.t) < 161), +sigAt('eas', S.t0 + 155).toFixed(2), +sigAt('eas', S.t0 + 170).toFixed(2)];
        setRedRule('ADS', 'mode', '2'); await runAnalysis(); o.fix2 = [segs('eas'), +sigAt('eas', S.t0 + 100).toFixed(2), /#2 고정/.test(S.red.eas.src)];
        setRedRule('ADS', 'mode', 'sw'); setRedRule('ADS', 'sw', '2, 100=1, ' + fmtT(S.t0 + 300).replace(/\.\d+$/, '') + '=2'); await runAnalysis();
        o.sw = [segs('eas'), S.red.eas.sw.map(x => Math.round(rel(x.t))), +sigAt('eas', S.t0 + 50).toFixed(2), +sigAt('eas', S.t0 + 200).toFixed(2)];
        setRedRule('ADS', 'mode', 'auto');
        await open(D, 'd.csv'); o.diffD = S.quality.rows.filter(q => q.item === '계통 간 차이' && /대기속도/.test(q.sig)).map(q => q.status);
        const sel = $('#redBox [data-red2="eas"]'); sel.value = 'none'; sel.dispatchEvent(new Event('change', { bubbles: true })); await runAnalysis();
        o.none = [!!S.red.eas, !!S.sig['c2:eas'], loadLS('fta.mapping', {}).map2.eas];
        o.cfg = [cleanCfg({ redRule: 'x'.repeat(3000) }).redRule.length, redRule('ZZ').mode];
        return o; }, [mk({}), mk({ swAt: 70 }), mk({ sel: false, hole: [150, 160] }), mk({ off: 15 }), RUNWAYS]);
      is('계통 번호 읽기: ADS1·ADS2·EGI2·#2·#1·GPS2·계통1 / RPM_1·ENG1·N1·WOW 는 아님', r.chan, ['ADS1', 'ADS2', 'EGI2', '#2', '#1', 'GPS2', '계통1', null, null, null, null]);
      is('짝: 대기속도 ADS1↔ADS2 (ADS) · 피치 PITCH#1↔PITCH#2 (#) · 엔진 RPM 은 짝 아님', r.pairs, { eas: ['ADS1_EAS_KMH', 'ADS2_EAS_KMH', 'ADS'], pitch: ['PITCH#1', 'PITCH#2', '#'] });
      is('선택 신호 ADS_SEL: 200 s 에 #1 → #2, 전환 순간 값 차 +3', r.selA, [[1, 2], 1, 200, true, 3]);
      is('계산 신호 = 150 s #1(144) · 250 s #2(147), 원본 #1·#2 따로 (250 s #1 144 · 150 s #2 147)', r.valA, [144, 147, 144, 147, '대기속도 EAS #1', '대기속도 EAS #2']);
      is('피치: 선택 신호 없음 → 자동 #1 만 (0.5)', r.pitch, [[1], true, 0.5]);
      is('계통 간 차이 3 km/h < 허용 9.26 → 정상 · 품질에 전환 1회 · 이착륙 중 전환 없음', r.diffA, [3, 9.26, '정상', true, false]);
      is('이착륙 판정은 그대로 (이륙 1 · 착륙 1)', r.ev, [1, 1]);
      is('분석 기록: 이중 계통 (대기속도·피치) · 전환 · 구간 · 공통 시간축에 #2 열', r.rec, [['eas', 'pitch'], 1, [1, 2], true]);
      is('공통 시간축 CSV 에 "대기속도 EAS #2" 열', r.csv, true);
      is('자료 탭 이중 계통 칸: 항목 2줄 · 묶음 2개 · #2 열 이름', r.ui, [2, 2, true]);
      is('70 s(이륙 중) 전환 → 이착륙 중 계통 전환 주의', r.evsw, [['이륙 #1', '주의']]);
      is('선택 신호 없음 + #1 150~160 s 끊김 → 그동안 #2 (155 s 147), 뒤로 #1 (170 s 144)', r.auto, [[1, 2, 1], [true, true], 147, 144]);
      is('#2 고정 → 모두 #2 (100 s 147)', r.fix2, [[2], 147, true]);
      is('시각 지정 "2, 100=1, (300 s 시각)=2" → #2 · #1 · #2, 전환 100 · 300 s (50 s #2 = 0 + 3, 200 s #1 = 144)', r.sw, [[2, 1, 2], [100, 300], 3, 144]);
      is('두 계통 15 km/h 차이 → 계통 간 차이 주의', r.diffD, ['주의']);
      is('짝 바꾸기 "이중 계통 아님" → 합치지 않음 · 열 지정과 같이 저장', r.none, [false, false, 'none']);
      is('설정 정리: 계통 규칙 글 2000자까지 · 모르는 묶음은 자동', r.cfg, [2000, 'auto']);
      is('JS 오류 없음', pe, []); await pg.close();
    }
  },
};
