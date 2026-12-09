'use strict';
/* 회귀 사례 27 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '27', title: "27 검토 지적: 지저분한 실제 자료",
  async run(T) {
    const { makeFlight, toCsv, X, URL, near, is, analyze, browser } = T;
    let r;
    // ---- 독립 검토에서 나온 문제 (다시 생기지 않게) ----
    {
      const edit = (fn, F = makeFlight()) => { const H = F.H, ix = n => H.indexOf(n); return toCsv(F, F.rows.map(([t, row]) => { const a = row.split(','); fn(t, a, ix); return [t, a.join(',')]; })); };
      r = await analyze(browser, [['f.csv', toCsv(makeFlight())]], { more: { map: { lon: null } } });
      is('위도만 지정(경도 없음) → 멈추지 않음', [r.error || '', r.nTO, r.nLD], ['', 1, 1]);
      r = await analyze(browser, [['f.csv', toCsv(makeFlight({ delim: ';' })).replace(/(\d)\.(\d)/g, '$1,$2')]]);
      near('쉼표 소수점(; 구분) 이륙 활주 m', r.rollDist, X.rollDist, X.rollDist * 0.01);
      r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (t >= 397.5 && t < 397.7) { a[ix('WOW_LMG')] = 1; a[ix('WOW_RMG')] = 1; } })]]);
      near('접지 2.5 s 전 공중 깜박임(0.2 s) → 접지 시각 s', r.touchdown, X.touchdown, 0.03);
      let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (Math.abs(t - 400) < 0.6 && rnd() < 0.3) for (const n of ['WOW_LMG', 'WOW_RMG']) a[ix(n)] = 1 - +a[ix(n)]; })]]);
      near('접지 순간 WOW 떨림 → 착륙활주 m', r.ldRollDist, X.ldRollDist, 5);
      r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (t > 70 && t < 73) for (const n of ['GPS_LAT', 'GPS_LON', 'GPS_GS_KMH', 'GPS_TIME']) a[ix(n)] = ''; })]]);
      near('활주 중 GPS 3초 끊김 → 활주 거리 m', r.rollDist, X.rollDist, X.rollDist * 0.01);
      is('GS 보간 표시', r.qrows.some(x => /활주 중 GS 공백/.test(x)), true);
      r = await analyze(browser, [['f.csv', edit((t, a, ix) => { if (t > 59 && t < 81) a[ix('GPS_GS_KMH')] = ''; })]]);
      is('활주 내내 GS 없음 → 거리 없음 + 경고', [r.rollDist, r.qrows.some(x => /경고 이륙 #1 활주 중 GS 공백/.test(x))], [null, true]);
      r = await analyze(browser, [['f.csv', edit((t, a, ix) => { for (const n of ['WOW_NLG', 'WOW_LMG', 'WOW_RMG']) if (a[ix(n)] !== '') a[ix(n)] = a[ix(n)] === '1' ? 'GND' : 'AIR'; })]]);
      is('글자 WOW (GND/AIR)', [r.nTO, r.nLD], [1, 1]);
      const F1 = makeFlight(); r = await analyze(browser, [['f.csv', toCsv(F1, F1.rows.filter(([t]) => t <= 405))]]);
      is('착륙활주 중 자료 끝 → 표시', r.qrows.some(x => /착륙 #1 활주 끝/.test(x)), true);
      r = await analyze(browser, [['c.csv', toCsv(makeFlight())], ['d.csv', toCsv(makeFlight({ start: 9 * 3600 + 430 + 3600 }))]]);
      near('1시간 떨어진 두 파일: 조종방식 5 시간 s (30+30)', r.modes && r.modes[5], 60, 3);
      r = await analyze(browser, [['a_20h.csv', toCsv(makeFlight({ start: 20 * 3600 }))], ['b_09h.csv', toCsv(makeFlight({ start: 9 * 3600 }))]]);
      is('20:00 파일 다음 09:00 파일 → +1일', /b_09h\.csv \+1일/.test(r.msg), true);
      r = await analyze(browser, [['f.csv', toCsv(makeFlight())]], { cfg: { dedupe: true } });
      near('같은 값 반복 제외 → 착륙활주 m', r.ldRollDist, X.ldRollDist, X.ldRollDist * 0.01);
    }
    {
      const page = await browser.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
      await page.goto(URL);
      const g = await page.evaluate(async () => {
        const id = async (cols, rows) => { S.files = []; S.map = {}; S.guess = {}; await addFile('x.csv', new Blob([cols.join(',') + '\n' + rows.map(r => r.join(',')).join('\n') + '\n'])); filesChanged();
          return Object.fromEntries(['lat', 'lon', 'alt_msl', 'pitch'].map(k => [k, S.map[k] ? `${unref(S.map[k]).h}|${S.umap[k]}|${S.guess[k] && S.guess[k].conf}` : '-'])); };
        const o = {};
        o.uk = await id(['Time', 'Latitude', 'Longitude'], [['1', '51.5', '-1.75'], ['2', '51.5', '-1.74']]);
        o.alt = await id(['Time', 'Altitude'], [['1', '1000'], ['2', '10500']]);
        o.br = await id(['Time', 'Alt (MSL) [ft]'], [['1', '1000'], ['2', '1200']]);
        ICD.dict = { files: [], list: [{ n: 'PITCH', id: 'P1', d: 'Pitch attitude', u: 'deg', lo: -90, hi: 90 }] }; icdIndex();
        o.icd = await id(['Time', 'Pitch Rate', 'PITCH'], [['1', '0.1', '2.0'], ['2', '0.2', '2.5']]);
        o.num = ['0,5', '180/2^15', '0x10'].map(icdNum);
        o.dms = ['37d30m15s 127d05m10s', "37°75'00\"N 127°00'00\"E"].map(x => parseCoordLine(x) && parseCoordLine(x).map(v => +v.toFixed(4)));
        window.__x = 0; S.cfg.airspaces = [];
        addAirspaces(fromGeoJSON({ type: 'Feature', properties: { unit: '<img src=x onerror="window.__x=1">', color: 'red" x="' }, geometry: { type: 'Polygon', coordinates: [[[127, 37], [127.1, 37], [127.1, 37.1], [127, 37]]] } }));
        renderGeoUI(); TOOL.hist = [histClean({ name: 'h', quality: { warn: '<img src=x onerror="window.__x=2">' } })]; TOOL.sub = 'cmp'; renderTool();
        await new Promise(r => setTimeout(r, 300)); o.xss = window.__x;
        return o;
      });
      is('영국 경도 −1.75 → deg (rad 로 오판 안 함)', g.uk.lon.split('|')[1], 'deg');
      is('일반 CSV "Altitude"(단위 없음) → 신뢰도 보통', g.alt.alt_msl.split('|')[2], '보통');
      is('"Alt (MSL) [ft]" → ft', g.br.alt_msl.split('|')[1], 'ft');
      is('ICD: "Pitch Rate" 는 PITCH 가 아님', g.icd.pitch.split('|')[0], 'PITCH');
      is('ICD 숫자: 0,5 · 180/2^15 · 0x10', g.num, [0.5, 180 / 32768, 16]);
      is('도분초 s(초) · 분 75 거부', g.dms, [[37.5042, 127.0861], null]);
      is('가져온 공역·이력의 HTML 실행 안 됨', g.xss, 0);
      is('JS 오류 없음 (검토 항목)', errs, []);
      await page.close();
    }

  },
};
