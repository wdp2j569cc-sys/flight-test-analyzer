'use strict';
/* 회귀 사례 35 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '35', title: "35 GPS_WEEK·GPS_TIME·EGI_MODE·TIME 이 섞인 자료 (시간 열 기준이 서로 다름)",
  async run(T) {
    const { makeFlight, X, clock, URL, near, is, browser, base } = T;
    let r;
    {
      const DAY0 = Date.UTC(2026, 10, 29) / 1000, WEEK = Math.round((DAY0 - 315964800) / 604800), base = makeFlight(), H = base.H, ix = n => H.indexOf(n);
      const tod = t => 9 * 3600 + t, tow = t => 2 * 86400 + tod(t) + 18;          // 화요일, GPS 시각 = UTC + 18 s
      const TF = { clock: (t, c) => c[0], iso: t => new Date((DAY0 + 2 * 86400 + tod(t)) * 1000).toISOString().replace('T', ' ').replace('Z', ''), unix: t => (DAY0 + 2 * 86400 + tod(t)).toFixed(2),
        gpsabs: t => (WEEK * 604800 + tow(t)).toFixed(2), boot: t => (1234.5 + t).toFixed(2) };
      const GF = { tow: t => tow(t).toFixed(2), towms: t => (tow(t) * 1000).toFixed(0), clock: (t, c) => c[1] };
      const one = (tf, gf) => ['GPS_WEEK,GPS_TIME,EGI_MODE,TIME,' + H.slice(2).join(','), ...base.rows.map(([t, r]) => { const c = r.split(','), g = c[1] !== ''; return [g ? WEEK : '', g ? GF[gf](t, c) : '', g ? 3 : '', TF[tf](t, c), ...c.slice(2)].join(','); })].join('\n') + '\n';
      const FC = ['TIME', 'ALT_MSL', 'EAS_KMH', 'RAD_ALT', 'WOW_NLG', 'WOW_LMG', 'WOW_RMG', 'BRAKE_REL', 'FCS_MODE'];
      const fcc = FC.join(',') + '\n' + base.rows.map(([, r]) => r.split(',')).map(c => FC.map(n => c[ix(n)]).join(',')).join('\n') + '\n';
      const gps = 'GPS_WEEK,GPS_TIME,EGI_MODE,GPS_LAT,GPS_LON,GPS_GS_KMH\n' + base.rows.filter(([, r]) => r.split(',')[1] !== '').map(([t, r]) => { const c = r.split(','); return [WEEK, tow(t).toFixed(2), 3, c[2], c[3], c[4]].join(','); }).join('\n') + '\n';
      const fccUnix = fcc.replace(/^(\d\d):(\d\d):([\d.]+)/gm, (m, h, mi, s) => (DAY0 + 2 * 86400 + h * 3600 + mi * 60 + +s).toFixed(2));
      const cases = [['clock', 'tow'], ['iso', 'tow'], ['unix', 'tow'], ['gpsabs', 'tow'], ['boot', 'tow'], ['clock', 'towms'], ['unix', 'clock']].map(([a, b]) => [`한 파일 TIME=${a} · GPS_TIME=${b}`, [['egi.csv', one(a, b)]], a === 'gpsabs' ? 18 : 0])
        .concat([['파일 분리: FCC 시각 + GPS 주 초(−18 s)', [['fcc.csv', fcc], ['gps.csv', gps]], 0], ['파일 분리: GPS 주 초(−18 s) + FCC 유닉스 초', [['gps.csv', gps], ['fcc.csv', fccUnix]], 0]]);
      for (const [name, files, t0] of cases) {
        const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
        const r = await pg.evaluate(async (files) => { (localStorage.clear(), VAULT._testClear()); await loadFiles(files.map(([n, t]) => new File([t], n)));
          Object.assign(S.cfg, { atoMode: '2', rollRef: 'brake' }); cfgToUI(); for (const F of S.files) if (F.name === 'gps.csv') F.toff = -18; renderMapping(); await runAnalysis();
          return { ok: !!S.ev, tcol: S.files.find(F => F.name !== 'gps.csv').tcol, msg: $('#msg').textContent, to: S.ev && S.ev.TO[0] && S.ev.TO[0].rollGS, ld: S.ev && S.ev.LD[0] && S.ev.LD[0].rollGS, t0: S.ev && ((S.t0 % 86400) + 86400) % 86400 }; }, files);
        is(`${name}: 분석됨 · 기본 시간 열 TIME`, [r.ok, r.tcol], [true, 'TIME']);
        if (!r.ok) { console.log('   ', r.msg.slice(0, 200)); await pg.close(); continue; }
        near(`${name}: 이륙 지상활주 m`, r.to, X.rollDist, X.rollDist * 0.01);
        near(`${name}: 착륙 지상활주 m`, r.ld, X.ldRollDist, X.ldRollDist * 0.01);
        near(`${name}: 자료 시작 시각`, r.t0, (name.includes('boot') ? 1234.5 : 9 * 3600) + t0, 0.05);
        is(`${name}: JS 오류 없음`, pe, []); await pg.close();
      }
      // 그래도 자료 길이가 3일을 넘으면 오류 메시지가 시간 열별 첫 값을 알려 줌
      const pg = await browser.newPage(); await pg.goto(URL);
      const m = await pg.evaluate(() => { S.sig = { a: { n: 2, t: [100, 101], tcol: 'TIME' }, b: { n: 2, t: [5e5, 5e5 + 1], tcol: 'GPS_TIME' } };
        try { buildGrid(); return ''; } catch (e) { return e.message; } });
      is('3일 넘는 자료 → 시간 열별 첫 값 안내', /자료 길이가 139시간.*시간 열별 첫 값: TIME 00:01:40\.000, GPS_TIME 5일 18:53:20/.test(m), true);
      await pg.close();
    }

  },
};
