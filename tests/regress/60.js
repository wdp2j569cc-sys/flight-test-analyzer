'use strict';
/* 회귀 사례 60 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '60', title: "60 v0.42: 이착륙 자세 · 크랩각 · 한계 초과 — 피치·롤·기수 · 궤적 · 활주로 · 자편각 · 판정 · 목록 해석 · 구간 · 기록",
  async run(T) {
    const { makeFlight, RUNWAYS, URL, is, browser, base } = T;
    let r;
    {
      // 북쪽으로 가는 비행 (궤적 0°). PITCH = 1, 76~84 s 1→9, 84~90 s 9, 그 뒤 5, 395 s 부터 4. ROLL = 390~400 s 3, 400~402 s 1.5, 그 밖 0. HDG = 5 (10 Hz)
      const base = makeFlight();
      const pAt = t => t < 76 ? 1 : t < 84 ? 1 + (t - 76) : t < 90 ? 9 : t < 395 ? 5 : 4, rAt = t => t >= 390 && t < 400 ? 3 : t >= 400 && t < 402 ? 1.5 : 0;
      const H = ['PITCH_DEG', 'ROLL_DEG', 'HDG_DEG'];
      const csv = H.join(',') + ',' + base.head + '\n' + base.rows.map(([t, row]) => Math.round(t * 50) % 5 ? ',,,' + row : [pAt(t).toFixed(3), rAt(t).toFixed(3), '5.000'].join(',') + ',' + row).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([A, RW]) => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        S.files = []; await loadFiles([new File([A], 'att.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
        const n = x => isFinite(x) ? +(+x).toFixed(2) : null, vr = re => verdictRows().filter(x => re.test(x.item)).map(x => [x.ev, x.val, x.lim, x.st]);
        const L = S.ev.LD[0], T = S.ev.TO[0], aL = evAttitude(L), aT = evAttitude(T);
        o.map = ['pitch', 'roll', 'hdg'].map(k => unref(S.map[k]) && unref(S.map[k]).h);
        o.to = [n(aT.pitch), n(aT.roll), n(aT.maxPitch.v), n(aT.trk), n(aT.crab)];
        o.ld = [n(aL.pitch), n(aL.roll), n(aL.hdg), n(aL.trk), n(aL.crab), n(aL.maxRoll.v), isFinite(aL.rwy), n(aL.hdgRwy - aL.trkRwy)];
        o.vd0 = [vr(/^이륙 순간|^접지 (피치|롤|크랩)/).map(x => x[3]), vr(/^한계/).length];
        cfgToUI(); S.cfg.loPitchMax = '10'; S.cfg.loRollMax = '5'; S.cfg.tdPitchMin = '5'; S.cfg.tdPitchMax = '12'; S.cfg.tdRollMax = '2'; S.cfg.tdCrabMax = '3';
        o.vd1 = vr(/^이륙 순간|^접지 (피치|롤|크랩)/);
        S.cfg.hdgVar = -3; o.var = [n(evAttitude(L).hdg), n(evAttitude(L).crab), vr(/크랩/)[0][3]];
        S.cfg.hdgVar = 0;
        S.cfg.excTable = '# 시험\n대기속도 EAS, , 140, 1, 공중\n해발, , 400\n고도, , 400\n피치각, 0, 8, 0, 전체, 주의\n없는항목, 1, 2\nnz, 0, 3\n롤각, -1, 1, 0, 지상\n롤각, 2, 1\n피치각, , 100, , 하늘';
        cfgToUI(); const R = excResult(); o.parse = R.map(x => [x.line, x.key, x.lo, x.hi, x.dur, x.ph, x.lv, x.err || '']);
        o.eps = R.map(x => (x.eps || []).map(y => [Math.round(y.t0 - S.t0), Math.round(y.t1 - S.t0), y.side, n(y.peak)]));
        o.vdx = vr(/./).filter(x => x[0] === '한계 초과').map(x => [x[1], x[3]]);
        o.over = verdictOverall(verdictCount());
        const rec = analysisRecord().results; o.rec = [Object.keys(rec.landings[0].attitude).length, n(rec.landings[0].attitude.crab), rec.exceedances.length, rec.exceedances[0].count, !!rec.exceedances[2].error];
        showTab('evt'); S.evSel = 'ld:0'; if (typeof renderEvt === 'function') renderEvt(); o.evt = /크랩각/.test($('#tab-evt').innerText) && /지면 궤적 방향/.test($('#tab-evt').innerText);
        o.cfg = [cleanCfg({ tdCrabMax: '3<b>', hdgVar: 999, excTable: 'x'.repeat(5000) }).tdCrabMax, cleanCfg({ hdgVar: 999 }).hdgVar, cleanCfg({ excTable: 'x'.repeat(5000) }).excTable.length];
        return o; }, [csv, RUNWAYS]);
      is('열 찾기: 피치 · 롤 · 기수 방위', r.map, ['PITCH_DEG', 'ROLL_DEG', 'HDG_DEG']);
      is('이륙 순간 (80 s): 피치 5 · 롤 0 · 이륙~이륙완료(83 s) 최대 피치 8 · 궤적 0° · 크랩 +5°', r.to, [5.02, 0, 8, 0, 5]);
      is('접지 (400 s): 피치 4 · 롤 1.5 · 기수 5 · 궤적 0 · 크랩 +5 · 접근 최대 롤 3 · 활주로 방향 있음 · (기수−활주로) − (궤적−활주로) = 크랩', r.ld, [4, 1.5, 5, 0, 5, 3, true, 5]);
      is('기준 비움 → 자세 줄 5개 모두 값만 (판정 없음) · 한계 초과 목록 없음 → 줄 없음', r.vd0, [['na', 'na', 'na', 'na', 'na'], 0]);
      is('기준: 이륙 피치 5 ≤ 10 적합 · 롤 0 ≤ 5 · 접지 피치 4 < 하한 5 부적합 · 롤 1.5 ≤ 2 · 크랩 5 > 3 부적합', r.vd1,
        [['이륙 #1', 5, '≤ 10°', 'ok'], ['이륙 #1', 0, '≤ 5°', 'ok'], ['착륙 #1', 4, '5 ~ 12°', 'bad'], ['착륙 #1', 1.5, '≤ 2°', 'ok'], ['착륙 #1', 5, '≤ 3°', 'bad']]);
      is('자편각 −3° → 기수 2° · 크랩 2° ≤ 3 적합', r.var, [2, 2, 'ok']);
      is('목록 해석: 이름·키 · 빈 최소 · 지속 · 구간 · 판정 / 여러 개와 맞는 "고도" · 모르는 항목 · 최소 > 최대 · 모르는 구간은 오류', r.parse.map(x => [x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7].replace(/ \(.*$/, '')]),
        [[2, 'eas', null, 140, 1, 'air', 'bad', ''], [3, 'alt_msl', null, 400, 0, 'all', 'bad', ''], [4, '', null, 400, 0, 'all', 'bad', '항목 "고도" 이 여러 개와 맞음'], [5, 'pitch', 0, 8, 0, 'all', 'warn', ''], [6, '', 1, 2, 0, 'all', 'bad', '항목 "없는항목" 을 모름'],
         [7, 'nz', 0, 3, 0, 'all', 'bad', ''], [8, 'roll', -1, 1, 0, 'ground', 'bad', ''], [9, 'roll', 2, 1, 0, 'all', 'bad', '최소 > 최대'], [10, 'pitch', null, 100, 0, 'all', 'bad', '구간 "하늘" 을 모름']]);
      is('초과 구간: EAS 144 > 140 공중 80~400 s · 해발 > 400 m (고도 > 250 m) 130~317 s · 피치 > 8 83~90 s · 지상 롤 1.5 > 1 400~402 s', r.eps,
        [[[80, 400, 'hi', 144]], [[130, 317, 'hi', 450]], [], [[83, 90, 'hi', 9]], [], [], [[400, 402, 'hi', 1.5]], [], []]);
      is('판정 요약 한계 초과 줄: 횟수·최대 · 판정(부적합/주의) · 오류 줄 판정 보류 · 열 없는 nz 는 판정 없음', r.vdx,
        [['1회 · 최대 144', 'bad'], ['1회 · 최대 450', 'bad'], [null, 'hold'], ['1회 · 최대 9', 'warn'], [null, 'hold'], [null, 'na'], ['1회 · 최대 1.5', 'bad'], [null, 'hold'], [null, 'hold']]);
      is('종합 판정 부적합', r.over, 'bad');
      is('분석 기록: 접지 자세 9항목 · 크랩 5 · 한계 초과 9줄 · EAS 1회 · 오류 표시', r.rec, [9, 5, 9, 1, true]);
      is('이착륙 상세에 자세 칸 (크랩각 · 지면 궤적 방향)', r.evt, true);
      is('설정 정리: 자세 기준은 숫자만 · 자편각은 늘 0 (진북, v0.44.3) · 목록 4000자', r.cfg, ['3', 0, 4000]);
      is('JS 오류 없음', pe, []); await pg.close();
    }



  },
};
