'use strict';
/* 회귀 사례 74 (v0.70, docs/architecture-review.md §26 결정 2 · 3 · 5 · 9): 분석 기록 = 결과에 쓰인 설정 · 다시 분석 알림. 실행기: tests/run.js */
module.exports = {
  id: '74', title: '74 v0.70: 기록은 분석 때 설정 · 바로 적용 칸은 자기 칸만 · 다시 분석 알림',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, smp = makeSample(), wait = ms => new Promise(res => setTimeout(res, ms));
      const set = (sel, v) => { const el = $(sel); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      S.files = []; resetMapping(); await addFile('fcc.csv', new Blob([smp.fcc])); await addFile('gps.csv', new Blob([smp.gps]));
      S.files[1].tcol = 'GPS_TIME'; S.files[1].toff = -18;
      Object.assign(S.cfg, { runways: [{ name: '샘플', lat1: smp.rwy.rwy1Lat, lon1: smp.rwy.rwy1Lon, lat2: smp.rwy.rwy2Lat, lon2: smp.rwy.rwy2Lon, n1: '03', n2: '21', elev: '' }], atoMode: '2' });
      cfgToUI(); filesChanged(); await runAnalysis();
      o.p0 = [pendingChanges(), $('#pendNote').hidden];
      const fz = S.cfg.frzSec, mapEas = S.anaMap.map.eas;
      // 데이터 탭 칸 (값 고정 시간) 만 바꾸고 분석 안 함
      set('#tab-map [data-cfg=frzSec]', String(fz + 7)); await wait(300);
      const p1 = pendingChanges();
      o.p1 = [p1 && p1.keys.join(','), p1 && p1.map, S.cfg.frzSec === fz, $('#pendNote').hidden, /다시 분석/.test($('#pendNote').textContent), /값 고정|frzSec/.test($('#pendNote').textContent)];
      let rec = analysisRecord();
      o.rec1 = [rec.profile.cfg.frzSec === fz, rec.missing.length];
      o.prof = [currentProfile('x').cfg.frzSec === fz + 7, S.cfg.frzSec === fz];              // 프로파일 저장은 화면 값 · S 는 그대로
      // 바로 적용하는 이벤트 탭 칸: 자기 칸만 적용 (데이터 탭의 바뀐 값은 안 섞임)
      // 0.92.4: 바람 제한치 칸은 m/s 로 넣고 km/h 로 저장 (7.3 m/s = 26.28 km/h), 다시 그리면 7.3
      set('#tab-evt [data-cfg=wlCross]', '7.3'); await wait(100);
      rec = analysisRecord();
      o.live = [S.cfg.wlCross, S.cfg.frzSec === fz, rec.profile.cfg.wlCross, rec.profile.cfg.frzSec === fz, cfgReadUI('#tab-evt').wlCross, /m\/s/.test($('#tab-evt [data-cfg=wlCross]').parentNode.textContent)];
      // 열 지정 바꿈 (분석 안 함): 기록 열 지정은 분석 때, 알림에 '열 지정'
      const sel = $('[data-map=eas]'); set('[data-map=eas]', ''); await wait(300);
      const p2 = pendingChanges(); rec = analysisRecord();
      o.map = [!!sel, p2 && p2.map, rec.profile.mapping.map.eas === mapEas, mappingOf().map.eas, /열 지정/.test($('#pendNote').textContent)];
      // 기록 저장 뒤 알림에 덧붙임
      msg('기록 저장함'); pendingWarn(); o.warn = /기록 저장함 · ⚠ 기록은 마지막 분석 기준/.test($('#msg').textContent);
      // 다시 분석 → 알림 없어지고 기록에 새 값
      await runAnalysis(); rec = analysisRecord();
      o.after = [pendingChanges(), $('#pendNote').hidden, rec.profile.cfg.frzSec === fz + 7, rec.profile.mapping.map.eas];
      // v0.74.1 (§27 안 5): 바로 S.cfg 에 들어가는 '다시 분석' 칸 — 활주로 지우기 · 이중 계통 규칙 → 알림 (예전엔 화면 = S.cfg 라 안 잡힘)
      $('[data-rwydel="0"]').click(); await wait(100);
      const p3 = pendingChanges(); o.rwy = [p3 && p3.keys.join(','), $('#pendNote').hidden, /활주로 목록/.test($('#pendNote').textContent), (loadLS('fta.cfg', {}).runways || [9]).length];
      setRedRule('ADS', 'mode', '1'); await wait(100);
      const p4 = pendingChanges(); o.red = p4 && p4.keys.join(',');
      await runAnalysis(); o.after2 = [pendingChanges(), $('#pendNote').hidden];
      cfgToUI(); o.live.push($('#tab-evt [data-cfg=wlCross]').value);      // 저장 26.28 km/h → 칸 7.3 m/s
      return o;
    });
    is('분석 직후: 다시 분석 알림 없음', r.p0, [null, true]);
    is('데이터 탭 값 고정 시간만 바꿈: 알림 (frzSec · 열 지정 아님) · S.cfg 그대로 · 알림 줄 보임', r.p1, ['frzSec', false, true, false, true, true]);
    is('그때 기록 profile.cfg = 분석 때 값 · 계산 오류 없음', r.rec1, [true, 0]);
    is('프로파일 저장은 화면 값, 읽어도 S.cfg 안 바뀜', r.prof, [true, true]);
    is('이벤트 탭 바로 적용 칸(측풍 한계선): 바로 적용 · 데이터 탭 바뀐 값은 안 섞임 · 기록에도 같음 · 칸은 m/s, 저장 km/h', r.live, [26.28, true, 26.28, true, 26.28, true, '7.3']);
    is('열 지정 바꿈: 알림 열 지정 · 기록 열 지정은 분석 때 · 지금 열 지정은 빈칸', r.map, [true, true, true, '', true]);
    is('기록 저장 · MATLAB 보내기 뒤 알림에 "기록은 마지막 분석 기준" 덧붙임', r.warn, true);
    is('다시 분석: 알림 없어지고 기록에 새 값 · 새 열 지정', r.after, [null, true, true, '']);
    is('v0.74.1: 분석 뒤 활주로 지우기 → 알림 "활주로 목록" (cfgSet 이 저장 · 알림 줄 바로 갱신)', r.rwy, ['runways', false, true, 0]);
    is('v0.74.1: 이중 계통 규칙 바꿈 → 알림에 더해짐 · 다시 분석하면 없어짐', [r.red, ...r.after2], ['runways,redRule', null, true]);
    is('JS 오류 없음', pe, []);
    await pg.close();
  },
};
