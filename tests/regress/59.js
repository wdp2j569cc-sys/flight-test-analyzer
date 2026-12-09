'use strict';
/* 회귀 사례 59 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '59', title: "59 v0.41: 유효 비트 · 값 고정 — 열 찾기 · 무효 빼기 → 이중 계통 #2 · SSM · 반대 설정 안전장치 · 표시만 · 값 고정 · 이착륙 중 · 기록",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      // ADS1 EAS (유효 비트 ADS1_EAS_VALID: 150~160 s · 405~407 s 0), ADS2 EAS = +3 (ADS2_SSM = 3), PITCH_DEG = 0.5 + 0.3 sin t, 200~210 s · 402~410 s 는 2.0 으로 멈춤 (10 Hz)
      const base = makeFlight();
      const mk = () => {
        const H = ['ADS1_EAS_KMH', 'ADS1_EAS_VALID', 'ADS2_EAS_KMH', 'ADS2_SSM', 'PITCH_DEG'];
        return H.join(',') + ',' + base.head + '\n' + base.rows.map(([t, row]) => {
          if (Math.round(t * 50) % 5) return H.map(() => '').join(',') + ',' + row;
          const v = (t <= 60 ? 0 : t <= 80 ? 2 * (t - 60) : t <= 400 ? 40 : Math.max(0, 40 - 2 * (t - 400))) * 3.6, nz = 0.01 * Math.sin(t * 7);
          const bad = (t > 150 && t < 160) || (t > 405 && t < 407), frz = (t >= 200 && t <= 210) || (t >= 402 && t <= 410);
          return [(v + nz).toFixed(3), bad ? 0 : 1, (v + 3 + nz).toFixed(3), 3, frz ? '2.000' : (0.5 + 0.3 * Math.sin(t)).toFixed(3)].join(',') + ',' + row; }).join('\n') + '\n';
      };
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([A, RW]) => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        const open = async () => { S.files = []; await loadFiles([new File([A], 'v.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis(); };
        const rel = t => +(t - S.t0).toFixed(1), q = (it, re) => S.quality.rows.filter(x => x.item === it && re.test(x.sig)).map(x => [x.value, x.status]);
        o.rest = ['ADS1_EAS_VALID', 'ADS1_VALID', 'ADS1_SSM', 'EAS 유효', 'EAS유효', 'IAS_STATUS[-]', 'STATIC_P', 'VALID', 'FLAP_POS'].map(h => vbRest(h));
        await open();
        o.map = [unref(S.map.eas).h, unref(S.map.pitch).h, Object.fromEntries(Object.entries(S.vbOf).map(([k, x]) => [k, x.h])), vbOkTxt('ADS2_SSM'), vbOkTxt('ADS1_EAS_VALID')];
        o.vb = [S.vb.eas.segs.map(g => [rel(g.t0), rel(g.t1)]), S.vb.eas.applied, S.vb.eas.dropped, S.vb['c2:eas'].segs.length, S.vb.eas.vals];
        o.red = [S.red.eas.segs.map(g => g.ch), +sigAt('eas', S.t0 + 155).toFixed(1), +sigAt('eas', S.t0 + 170).toFixed(1), +sigAt('eas', S.t0 + 406).toFixed(1)];
        o.frz = [Object.keys(S.frz), S.frz.pitch.runs.map(g => [rel(g.t0), rel(g.t1), g.v]), +sigAt('pitch', S.t0 + 205).toFixed(2), !S.frz.eas && !S.frz.gs];
        o.q = [q('유효 비트', /대기속도 EAS$/), q('이착륙 중 무효', /대기속도/), q('값 고정', /피치/), q('이착륙 중 값 고정', /피치/), q('이착륙 중 계통 전환', /대기속도/).length];
        o.ev = [S.ev.TO.length, S.ev.LD.length];
        const R = analysisRecord().results.dataValidity; o.rec = [Object.keys(R.valid).sort(), R.valid.eas.col, R.valid.eas.segments.length, R.valid['c2:eas'].ok, R.frozen.pitch.n, R.validAct, R.frozenSec];
        showTab('data'); o.ui = [$$('#vbBox [data-vb2]').length, $$('#vbBox [data-vbok]').map(x => x.value), !!$('#vbAddKey')];
        S.cfg.frzAct = 'drop'; cfgToUI(); await runAnalysis(); o.frzDrop = [S.frz.pitch.dropped > 150, isNaN(sigAt('pitch', S.t0 + 205)), +sigAt('pitch', S.t0 + 199.9).toFixed(2) !== 2];
        S.cfg.frzAct = 'mark'; S.cfg.frzSec = 0; cfgToUI(); await runAnalysis(); o.frzOff = Object.keys(S.frz).length;
        S.cfg.frzSec = 5; S.cfg.valAct = 'mark'; cfgToUI(); await runAnalysis(); o.mark = [S.vb.eas.applied, S.red.eas.segs.map(g => g.ch), +sigAt('eas', S.t0 + 155).toFixed(1), q('유효 비트', /대기속도 EAS$/)[0]];
        S.cfg.valAct = 'drop'; cfgToUI(); setVbOk('ADS1_EAS_VALID', '0'); await runAnalysis();
        o.flip = [S.vb.eas.flip, S.vb.eas.applied, S.red.eas.segs.map(g => g.ch), q('유효 비트', /대기속도 EAS$/)];
        setVbOk('ADS1_EAS_VALID', ''); const sel = $('#vbBox [data-vb2="eas"]'); sel.value = 'none'; sel.dispatchEvent(new Event('change', { bubbles: true })); await runAnalysis();
        o.none = [!S.vbOf.eas, !!S.vbOf['c2:eas'], loadLS('fta.mapping', {}).mapv.eas, S.red.eas.segs.map(g => g.ch)];
        o.cfg = [cleanCfg({ valAct: 'x', frzAct: 'y', valOk: 'z'.repeat(3000) }).valAct, cleanCfg({ frzAct: 'y' }).frzAct, cleanCfg({ valOk: 'z'.repeat(3000) }).valOk.length];
        return o; }, [mk(), RUNWAYS]);
      is('유효 비트 열 이름: 나머지 낱말 (ADS1_EAS · ADS1 · ADS1 · EAS · EAS · IAS) / STATIC_P · VALID 만 · FLAP_POS 는 아님', r.rest, [['ads1', 'eas'], ['ads1'], ['ads1'], ['eas'], ['eas'], ['ias'], null, null, null]);
      is('열 찾기: EAS = ADS1, #2 = ADS2 · 유효 비트 ADS1_EAS_VALID · ADS2_SSM (SSM 유효 값 3, 그 밖 1) · 피치는 없음', r.map, ['ADS1_EAS_KMH', 'PITCH_DEG', { eas: 'ADS1_EAS_VALID', 'c2:eas': 'ADS2_SSM' }, '3', '1']);
      is('#1 무효 150.1~160 s · 405.1~407 s (비트 샘플 기준 = 9.9 + 1.9 s), 계산에서 뺌, #2 는 모두 유효 · 비트 값 0·1', [r.vb[0], r.vb[1], r.vb[2] > 100, r.vb[3], r.vb[4]], [[[150.1, 160], [405.1, 407]], true, true, 0, [0, 1]]);
      is('이중 계통 자동: #1 무효 동안 #2 → 155 s 147 · 170 s 144 · 406 s #2', [r.red[0], r.red[1], r.red[2], Math.abs(r.red[3] - (40 - 2 * 6) * 3.6 - 3) < 0.2], [[1, 2, 1, 2, 1], 147, 144, true]);
      is('값 고정: 피치 200~210 s · 402~410 s (2.0) · 표시만이라 값 그대로 · 매끈한 EAS/GS 는 보지 않음', r.frz, [['pitch'], [[200, 210, 2], [402, 410, 2]], 2, true]);
      is('품질: 유효 비트 주의 · 착륙 중 무효 경고 · 값 고정 주의 · 착륙 중 값 고정 경고 · 착륙 중 계통 전환', r.q,
        [[['무효 11.8초 (2곳)', '주의']], [['착륙 #1', '경고']], [['2곳 · 18.0초', '주의']], [['착륙 #1', '경고']], 1]);
      is('이착륙 판정은 그대로 (이륙 1 · 착륙 1)', r.ev, [1, 1]);
      is('분석 기록 dataValidity: 항목 · 열 · 구간 · SSM 유효 값 · 값 고정 · 설정', r.rec, [['c2:eas', 'eas'], 'ADS1_EAS_VALID', 2, [3], 2, 'drop', 5]);
      is('자료 탭 칸: 유효 비트 줄 2 · 유효 값 1·3 · 다른 항목 지정 칸', r.ui, [2, ['1', '3'], true]);
      is('값 고정 "계산에서 뺌" → 첫 샘플 뒤를 빼 205 s 값 없음 · 앞은 그대로', r.frzDrop, [true, true, true]);
      is('값 고정 0 s → 끔', r.frzOff, 0);
      is('유효 비트 "표시만" → 빼지 않음 · #1 만 · 155 s 144 · 품질에는 무효 표시', r.mark, [false, [1], 144, ['무효 11.8초 (2곳)', '주의']]);
      is('유효 값을 0 으로 잘못 넣으면 (95 % 넘게 무효) → 적용 안 함 · 경고', r.flip, [true, false, [1], [['거의 모두 무효 — 적용 안 함', '경고']]]);
      is('"유효 비트 안 씀" → EAS #1 은 안 봄 (#2 비트는 그대로) · 열 지정과 같이 저장', r.none, [true, true, 'none', [1]]);
      is('설정 정리: 모르는 값 → 빼기 · 표시만, 유효 값 글 2000자까지', r.cfg, ['drop', 'mark', 2000]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
