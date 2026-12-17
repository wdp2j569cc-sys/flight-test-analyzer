'use strict';
/* 회귀 사례 101 (0.94.7): 샘플링 다른 CSV 4개 시각 맞춤 · 시간 열 자동 인식(SOD · DATETIME) · 시간대 차이(UTC 9시간) 알림과 '적용'. 실행기: tests/run.js */
module.exports = {
  id: '101', title: '101 시각 맞춤: 50 · 7(흔들림) · 1 · 13 Hz 파일 · 시간 열 자동 인식 · 9시간 어긋난 파일만 경고 · 시간대 적용 → 50 Hz 공통 시간축',
  async run(T) {
    const { URL, is, browser } = T;
    const hms = t => { const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`; };
    const OAT = t => 15 - 0.01 * (t - 36000);
    let A = 'TIME,EAS_KMH\n'; for (let i = 0; i <= 600 * 50; i++) { const t = 36000 + i / 50; A += `${hms(t)},${(200 + 30 * Math.sin(2 * Math.PI * (t - 36000) / 40)).toFixed(4)}\n`; }
    let B = 'SOD,ALT_MSL\n'; for (let i = 0; ; i++) { const t = 36003 + i / 7 + 0.008 * Math.sin(i * 1.7); if (t > 36590) break; B += `${t.toFixed(4)},${(1000 + 5 * (t - 36000)).toFixed(3)}\n`; }
    let C = 'DATETIME,FLAP_POS\n'; for (let t = 36010.5; t <= 36600; t += 1) C += `2026-12-17 ${hms(t)},${t < 36200 ? 0 : t < 36400 ? 15 : 30}\n`;
    let D = 'UTC,OAT_C\n'; for (let i = 0; ; i++) { const t = 36000 + i / 13; if (t > 36600) break; D += `${hms(t - 9 * 3600)},${OAT(t).toFixed(4)}\n`; }
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.goto(URL);
    const r = await pg.evaluate(async ({ A, B, C, D }) => {
      (localStorage.clear(), VAULT._testClear()); const o = {};
      for (const [n, x] of [['a.csv', A], ['b.csv', B], ['c.csv', C], ['d.csv', D]]) await addFile(n, new Blob([x]));
      filesChanged();
      o.tc = S.files.map(F => F.tcol);
      S.map = {}; S.extras = []; S.map.eas = '0::EAS_KMH'; S.map.alt_msl = '1::ALT_MSL'; S.extras = ['2::FLAP_POS', '3::OAT_C'];
      renderMapping(); await runAnalysis();
      const m = $('#msg').textContent;
      o.warn = [/겹치지 않는 파일: d\.csv\./.test(m), /a\.csv|b\.csv|c\.csv/.test(m.replace(/^[^⚠]*/, '')), /d\.csv \+9시간/.test(m)];
      o.hint = JSON.stringify(S.tzHint); o.hz0 = S.grid.hz;
      showTab('map'); const btn = $('[data-ftz]'); o.btn = btn && btn.textContent.trim();
      return o;
    }, { A, B, C, D });
    await pg.click('[data-ftz]'); await pg.waitForFunction(() => !S.busy && S.grid && S.grid.hz === 50, null, { timeout: 30000 }).catch(() => {});
    const a = await pg.evaluate(() => {
      let e = 0, n = 0; for (let j = 0; j < 40; j++) { const t = 36005 + j * 14.37, v = sigAt('x:3::OAT_C', t); if (isFinite(v)) { e = Math.max(e, Math.abs(v - (15 - 0.01 * (t - 36000)))); n++; } }
      let ea = 0; for (let j = 0; j < 40; j++) { const t = 36005 + j * 14.37, v = sigAt('alt_msl', t); if (isFinite(v)) ea = Math.max(ea, Math.abs(v - (1000 + 5 * (t - 36000)))); }
      return { toff: S.files.map(F => F.toff || 0), hz: S.grid.hz, N: S.grid.N, oat: [n, e < 1e-3], alt: ea < 0.05, hint: JSON.stringify(S.tzHint), warn: /겹치지 않는/.test($('#msg').textContent),
        rec: analysisRecord().files.map(x => [x.used, x.timeOffset, x.dayShift]), rng: S.files.map(F => !!fileAlign(F).range && !['range', 'cache', '_tc', '_st', 'dayShift', 'dayBase'].some(k => k in F)) };
    });
    is('시간 열 자동 인식: TIME · SOD · DATETIME · UTC', r.tc, ['TIME', 'SOD', 'DATETIME', 'UTC']);
    is('겹치지 않는 파일 경고는 d.csv 만 · 시간대 +9시간 제안', r.warn, [true, false, true]);
    is('시간대 힌트 {3: 9} · 자료 탭 단추 "+9시간 적용" · 적용 전 시간축은 50 Hz 아님', [r.hint, r.btn, r.hz0 < 50], ['{"3":9}', '+9시간 적용', true]);
    is('적용 뒤: d.csv 시각 보정 32400 s · 50 Hz × 30001 칸 · 경고 · 힌트 없음', [a.toff, a.hz, a.N, a.warn, a.hint], [[0, 0, 0, 32400], 50, 30001, false, '{}']);
    is('적용 뒤 값: OAT(13 Hz, UTC) 40곳 오차 < 1e-3 · 고도(7 Hz 흔들림) 오차 < 0.05', [a.oat, a.alt], [[40, true], true]);
    is('분석 기록 files: 4개 모두 쓰임 · d.csv 시각 보정 32400 · 날짜가 든 c.csv 만 하루 단위 맞춤 (0.94.11 파일별 값을 파일 객체 밖으로 옮긴 뒤에도 같음)', a.rec, [[true, 0, 0], [true, 0, 0], [true, 0, -1797465600], [true, 32400, 0]]);
    is('파일 객체에 범위 · 읽기 기억이 붙지 않음 (fileAlign · fileMem 에 있음)', a.rng, [true, true, true, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
