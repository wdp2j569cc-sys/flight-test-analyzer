'use strict';
/* 회귀 사례 61 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '61', title: "61 v0.43: 단위 — 기체 제원 km/h (예전 kt 설정 ×1.852) · 풍속 km/h·m/s · 표시",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        const old = cleanCfg({ acVs0: 55, acVs1: 60, acVmc: 0, acVref: 75 }), neu = cleanCfg({ acVs0: 100, acSpdKmh: true }), again = cleanCfg(old);
        o.mig = [old.acVs0, old.acVs1, old.acVmc, old.acVref, old.acSpdKmh, neu.acVs0, again.acVs0];
        o.wu = [cleanCfg({}).windUnit, cleanCfg({ windUnit: 'x' }).windUnit, cleanCfg({ windUnit: 'kmh' }).windUnit];
        o.lbl = [...document.querySelectorAll('label')].filter(l => /VS0 착륙형상|VREF 기준/.test(l.textContent)).map(l => /km\/h CAS/.test(l.textContent));
        const sel = document.querySelector('[data-cfg="windUnit"]'), acc = document.querySelector('[data-cfg="accXwind"]');
        sel.value = 'kmh'; sel.dispatchEvent(new Event('change', { bubbles: true }));      // 0.92.6: 기본은 m/s, km/h 에서 시작
        acc.value = 36; acc.dispatchEvent(new Event('change', { bubbles: true }));
        sel.value = 'ms'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        o.ms = [S.cfg.windUnit, S.cfg.accXwind, [...document.querySelectorAll('.wu')].every(x => x.textContent === 'm/s'), windU().u, +wnd(36).toFixed(2)];
        sel.value = 'kmh'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        o.kmh = [S.cfg.accXwind, document.querySelector('.wu').textContent];
        return o; });
      is('예전(kt) 설정 → km/h ×1.852 (0 은 그대로) · 표시 붙음 · 이미 km/h 면 그대로 · 두 번 정리해도 한 번만', r.mig, [101.9, 111.1, 0, 138.9, true, 100, 101.9]);
      is('풍속 단위: 기본 m/s (0.92.6) · 모르는 값 → m/s · km/h 도 고를 수 있음', r.wu, ['ms', 'ms', 'kmh']);
      is('기체 제원 칸 이름 km/h CAS', r.lbl, [true, true]);
      is('m/s 로 바꾸면 측풍 상한 36 km/h → 10 m/s · 단위 글자 · 36 km/h = 10 m/s', r.ms, ['ms', 10, true, 'm/s', 10]);
      is('km/h 로 되돌리면 36 · 단위 글자 km/h', r.kmh, [36, 'km/h']);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
