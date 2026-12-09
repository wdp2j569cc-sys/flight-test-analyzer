'use strict';
/* 회귀 사례 34 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '34', title: "34 샘플 설정이 실제 자료에 남지 않음 (GPS_TIME −18 s · 샘플 활주로) + 기억된 시각 보정 표시",
  async run(T) {
    const { path, fs, makeFlight, X, FIX, URL, near, is, browser, base } = T;
    let r;
    {
      const XD = path.join(FIX, 'excel'), base = makeFlight(), H = base.H, ix = n => H.indexOf(n);
      const FCC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'BRAKE_REL', 'FCS_MODE'];
      const fcc = FCC.join(',') + '\n' + base.rows.map(([, row]) => row.split(',')).filter(c => FCC.slice(1).some(n => c[ix(n)] !== '')).map(c => FCC.map(n => c[ix(n)]).join(',')).join('\n') + '\n';
      const files = [['fcc.csv', fcc], ...['flight_gps.xlsx', 'flight_wow.xls'].map(f => [f, fs.readFileSync(path.join(XD, f)).toString('base64')])];
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const mk = `const mk = ([n, t]) => new File([n.endsWith('.csv') ? t : Uint8Array.from(atob(t), c => c.charCodeAt(0))], n);`;
      const run = async () => pg.evaluate(async () => { await runAnalysis(); const e = S.ev.TO[0], l = S.ev.LD[0];
        return { toff: S.files.map(F => F.toff), roll: e.rollGS, ld: l.rollGS, rwy: S.ev.rwys.map(G => G.label), ato: S.cfg.atoMode, msg: $('#msg').textContent }; });
      // ① 샘플 → 실제 자료 열기
      await pg.evaluate(async () => { (localStorage.clear(), VAULT._testClear()); $('#btnSample').click(); await new Promise(r => { const w = () => S.files.length === 2 ? r() : setTimeout(w, 30); w(); }); await runAnalysis(); });
      await pg.evaluate(new Function('files', mk + 'return loadFiles(files.map(mk));'), files);
      const r1 = await run();
      is('샘플 뒤 실제 자료: 시각 보정 0 (샘플 −18 s 안 남음)', r1.toff, [0, 0, 0]);
      near('샘플 뒤 실제 자료: 이륙 지상활주 m', r1.roll, X.rollDist, X.rollDist * 0.01);
      near('샘플 뒤 실제 자료: 착륙 지상활주 m', r1.ld, X.ldRollDist, X.ldRollDist * 0.01);
      is('샘플 활주로·자동이륙 방식 안 남음', [r1.rwy, r1.ato], [[], '']);
      // ② 샘플을 연 채 창을 닫았다가 다시 열기
      await pg.evaluate(async () => { $('#btnSample').click(); await new Promise(r => { const w = () => S.files.length === 2 ? r() : setTimeout(w, 30); w(); }); await runAnalysis(); });
      await pg.reload();
      is('샘플 연 채 닫고 다시 열면 샘플 전 설정', await pg.evaluate(() => [S.cfg.runways.length, S.cfg.atoMode, (loadLS('fta.mapping', {}).foff || {}).GPS_TIME ?? null, LS.getItem('fta.sampleSnap')]), [0, '', 0, null]);   // GPS_TIME 0 = ① 실제 자료가 남긴 값 (샘플의 −18 아님)
      // ③ 사용자가 넣은 보정은 기억되고, 다음 파일에는 "기억된 값" 으로 보임
      await pg.evaluate(new Function('files', mk + 'return loadFiles(files.map(mk));'), files);
      await pg.evaluate(() => { const el = $('[data-foff="1"]'); el.value = '1.5'; el.dispatchEvent(new Event('change', { bubbles: true })); });
      await run();
      await pg.evaluate(() => $('#btnClear').click());
      await pg.evaluate(new Function('files', mk + 'return loadFiles(files.map(mk));'), files);
      const r3 = await run();
      is('기억된 보정 적용 + 분석 메시지에 표시', [r3.toff, /flight_gps\.xlsx \+1\.5 s\(기억된 값\)/.test(r3.msg)], [[0, 1.5, 0], true]);
      is('파일 표에 "기억된 값"', await pg.evaluate(() => { showTab('map'); renderFiles(); return /기억된 값/.test($('#fileTable').textContent); }), true);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
