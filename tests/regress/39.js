'use strict';
/* 회귀 사례 39 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '39', title: "39 자동 맞춤: 단위 없는 북·동 속도 단위(위경도 이동 속도와 비교) · 브레이크 해제 값 반대(0/1) · 직접 고친 이름표에 0x10 점검",
  async run(T) {
    const { makeFlight, URL, near, is, browser, base } = T;
    let r;
    {
      const base = makeFlight(), H0 = base.H, gi = H0.indexOf('GPS_GS_KMH'), bi = H0.indexOf('BRAKE_REL');
      const mk = ({ k = 3.6, inv = false } = {}) => {     // k = km/h → 기록 단위 나눗수 (3.6 = m/s, 1.852 = kt, 1 = km/h)
        const H = H0.map((h, i) => i === gi ? 'VEL_N' : h); H.splice(gi + 1, 0, 'VEL_E');
        return H.join(',') + '\n' + base.rows.map(([, r]) => { const c = r.split(','), g = c[gi];
          c[gi] = g === '' ? '' : (+g * 0.8 / k).toFixed(4); c.splice(gi + 1, 0, g === '' ? '' : (+g * 0.6 / k).toFixed(4));
          const b = c[bi + 1]; if (inv && b !== '') c[bi + 1] = b === '1' ? '0' : '1'; return c.join(','); }).join('\n') + '\n';
      };
      const run = async (csv, pre) => { const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
        const r = await pg.evaluate(async ([csv, pre]) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping();
          if (pre) { $('[data-unit=gs_n]').value = pre; $('[data-unit=gs_e]').value = pre; }
          await runAnalysis(); const e = S.ev.TO[0];
          return { u: [S.umap.gs_n, S.umap.gs_e], roll: e && e.rollGS, used: e && e.rollUsed, rel: e && [e.brakeRel, e.brakeAuto], msg: $('#msg').textContent, ld: S.ev.LD[0] && S.ev.LD[0].rollGS,
            ev: $('#ovEvents').textContent }; }, [csv, pre]);
        await pg.close(); return [r, pe]; };
      for (const [name, k, exp] of [['kt 로 기록', 1.852, 'kt'], ['km/h 로 기록', 1, 'km/h'], ['mph 로 기록', 1.609344, 'mph']]) {
        const [r, pe] = await run(mk({ k }));
        is(`${name} (이름에 단위 없음): 단위 자동 → ${exp}`, r.u, [exp, exp]);
        is(`${name}: 분석 메시지에 알림`, r.msg.includes(`속도 단위 자동: VEL_N·VEL_E 열 이름에 단위가 없어 m/s 로 읽었더니`) && r.msg.includes(` ${exp} 로 바꿨습니다`), true);
        near(`${name}: 이륙 지상활주 m`, r.roll, 400, 2); near(`${name}: 착륙 지상활주 m`, r.ld, 382.64, 3);
        is(`${name}: JS 오류 없음`, pe, []);
      }
      { const [r, pe] = await run(mk());
        is('m/s 로 기록: 그대로 m/s, 알림 없음', [r.u, /속도 단위/.test(r.msg)], [['m/s', 'm/s'], false]); near('m/s: 이륙 지상활주 m', r.roll, 400, 2); is('m/s: JS 오류 없음', pe, []); }
      { const [r, pe] = await run(mk(), 'kt');
        is('사용자가 단위를 직접 고르면 자동으로 바꾸지 않음', r.u, ['kt', 'kt']); is('직접 고른 단위: JS 오류 없음', pe, []); }
      { const [r, pe] = await run(mk({ inv: true }));
        is('브레이크 0/1 반대 기록: 해제 값 0 자동, 브레이크 해제 기준', [r.rel, r.used], [[0, true], 'brake']);
        near('브레이크 반대: 이륙 지상활주 m', r.roll, 400, 2);
        is('브레이크 반대: 카드에 자동 표시, 경고 없음', /해제 값 0 자동/.test(r.ev) && !/⚠/.test(r.ev), true); is('브레이크 반대: JS 오류 없음', pe, []); }
      { const [r] = await run(mk());
        is('브레이크 정상 기록: 해제 값 1 (자동 아님)', r.rel, [1, false]); }
      const pg = await browser.newPage(); await pg.goto(URL);
      const c = await pg.evaluate(() => [cleanCfg(migrateCfg({ cfgVer: 4, modeTable: '0x20 내 이름' })).modeTable, cleanCfg(migrateCfg({ cfgVer: 5, modeTable: '0x20 내 이름' })).modeTable,
        cleanCfg(migrateCfg({ cfgVer: 4, modeTable: '0x10 내 점검\n0x20 노브' })).modeTable, (() => { localStorage.setItem('fta.cfg', JSON.stringify({ cfgVer: 4, modeTable: '0x20 A' })); return 1; })()]);
      await pg.reload(); const c2 = await pg.evaluate(() => [S.cfg.modeTable, S.cfg.cfgVer === DEF_CFG.cfgVer]); await pg.close();
      is('직접 고친 이름표(예전 설정)에 0x10 점검 추가 / 새 설정·이미 있으면 그대로', c.slice(0, 3), ['0x10 점검\n0x20 내 이름', '0x20 내 이름', '0x10 내 점검\n0x20 노브']);
      is('저장된 예전 설정을 열면 0x10 추가, 설정 버전 = 최신 (DEF_CFG.cfgVer)', c2, ['0x10 점검\n0x20 A', true]);
    }

  },
};
