'use strict';
/* 회귀 사례 87 (0.89.0, 사용자: 샘플 자료를 더 길고 모든 자료가 들어가게): 긴 샘플 (약 76분 · 파일 3개).
 *  확인: 사전의 모든 항목(46개, 0.92.0 임무장비 1~4 더해 50개) 자동 인식 · 이륙 1 · 복행 1 · 접지 1 · 접지점 중심선 근처 · 조종방식 12종 · 체계모드 5종 이름표,
 *        연료(비행 전체 + 체계모드 5줄) · GNSS 나쁜 구간 1곳 · 품질 경고 0 (레이더 고도 상한 넘어 뺀 구간은 공백 아님),
 *        수직 속도 'ADC_VS_m/s' 를 m/s 로 읽음 · 보고서 시간대별 확대 2부분 · 같은 씨앗이라 두 번 만들어도 같은 자료. */
module.exports = {
  id: '87', title: '87 긴 샘플: 모든 열 자동 인식 · 이륙 · 복행 · 착륙 · 연료 · GNSS · 품질 · 보고서 시간대 분할',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1400, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
    await pg.evaluate(() => { localStorage.clear(); VAULT._testClear(); $('#btnSampleLong').click(); });
    await pg.waitForFunction(() => S.files.length === 3 && S.files.every(F => F.headers && F.headers.length), null, { timeout: 60000 });
    const r = await pg.evaluate(async () => {
      await runAnalysis();
      const o = {}, a = makeSampleLong(), b = makeSampleLong();
      o.same = a.fcc === b.fcc && a.eng === b.eng && a.gps === b.gps;
      o.files = S.files.map(F => [F.name, F.tcol, F.toff]);
      o.miss = PARAMS.filter(P => P.group !== 'cmd').map(P => P.key).filter(k => !S.sig[k]);      // 0.93.0: 명령 항목은 긴 샘플에 없음 (사례 99)
      o.vs = [S.sig.vs.col, S.sig.vs.unit];
            o.ev = [S.ev.TO.length, (S.ev.GA || []).length, S.ev.LD.length];
      { const v = verdictRows().find(x => /^접지점/.test(x.item || '')); o.td = v ? Math.abs(+String(v.val).split('/')[1]) < 3 : null; }      // 시단 거리 / 중심선 편차
      o.modes = [S.modes.values.length, modeName(LONG_MODES.ato), modeName(LONG_MODES.ga), sysModeStats().values.map(sysModeName).join()];
      o.fuel = [S.fuel.rows.length, S.fuel.rows.filter(x => x.kind === 'mode').length, S.fuel.rows[0].kg > 100 && S.fuel.rows[0].kg < 170];
      const Q = S.quality, rows = Q.rows || Q;
      o.q = [Q.summary.warn, rows.filter(x => /나쁜 구간 \d/.test(x.item)).length >= 0 && rows.some(x => /^GNSS$/.test(x.item) && /나쁜 구간 1곳/.test(x.note)),
        rows.some(x => x.sig === '레이더 고도계' && /측정 상한 넘어 뺀 구간/.test(x.note) && x.status !== '경고')];
      let doc = ''; const fake = { document: { write: s => { doc += s; }, open: () => { doc = ''; }, close() {}, body: {} } }; window.open = () => fake; await makeReport();
      o.rep = [/시간대별 확대 \(기록이 길어 2부분으로 나눔\)/.test(doc), /체계모드별 평균 연료 소모율: 대기/.test(doc)];
      return o;
    });
    is('같은 씨앗: 두 번 만들어도 같은 자료', r.same, true);
    is('파일 3개 · GNSS 만 GPS 시각 -18 s', r.files, [['long_fcc.csv', 'TIME_UTC', 0], ['long_eng.csv', 'TIME_UTC', 0], ['long_gps.csv', 'GPS_TIME', -18]]);
    is('사전의 모든 항목 자동 인식 (빠진 것 없음)', r.miss, []);
    is('수직 속도 열 이름의 m/s 를 수직 속도 단위로 읽음', r.vs, ['long_fcc.csv: ADC_VS_m/s', 'm/s']);
    is('이륙 1 · 복행 1 · 접지 1', r.ev, [1, 1, 1]);
    is('접지점 중심선 3 m 안 (측풍 크랩 보정)', r.td, true);
    is('조종방식 12종 · 자동이륙 · 복행 이름표 · 체계모드 5종 이름표', r.modes, [12, '자동이륙', '복행', '대기,지상,이륙,임무,착륙']);
    is('연료: 비행 전체 + 체계모드 5줄 · 소모 100~170 kg', r.fuel, [6, 5, true]);
    is('품질: 경고 0 · GNSS 나쁜 구간 1곳 · 레이더 고도 상한 구간은 공백 경고 아님', r.q, [0, true, true]);
    is('보고서: 시간대별 확대 2부분 · 체계모드별 평균 연료 소모율', r.rep, [true, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
