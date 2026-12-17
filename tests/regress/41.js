'use strict';
/* 회귀 사례 41 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '41', title: "41 검토 결함 조치: 설정 이전 한 번만 · 예전 프로파일 활주로 · 표시용 설정은 재현 차이 아님 · GS 끊긴 착륙활주 끝 · 지상 RA 0 아님 · 큰 군집 활주로 추정 · 동시 읽기 = 한 번에 읽기",
  async run(T) {
    const { makeFlight, clock, URL, is, browser, base } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      await pg.evaluate(() => { (localStorage.clear(), VAULT._testClear()); localStorage.setItem('fta.cfg', JSON.stringify({ cfgVer: 5, modeTable: '0x20 노브\n0x52 자동이륙' })); });
      await pg.reload();
      const base = makeFlight(), lines = base.rows.map(([, r]) => r);
      // GS·위치가 접지 1 초 뒤 끊기고, 지상에 10 분 더 있음
      const cut = lines.map((r, j) => { const c = r.split(','), t = base.rows[j][0]; if (t > 401) { c[2] = c[3] = c[4] = ''; } return c.join(','); });
      const last = lines[lines.length - 1].split(',');
      for (let t = 431; t <= 1030; t++) { const c = last.slice(); c[0] = c[1] = clock(9 * 3600 + t); c[2] = c[3] = c[4] = ''; cut.push(c.join(',')); }
      const csvGap = base.head + '\n' + cut.join('\n') + '\n';
      // 레이더고도 지상 0.8 m, WOW 없음
      const ra = makeFlight({ noWow: true }), csvRa = ra.head + '\n' + ra.rows.map(([, r]) => { const c = r.split(','); if (c[7] !== '') c[7] = (+c[7] + 0.8).toFixed(3); return c.join(','); }).join('\n') + '\n';
      const r = await pg.evaluate(async ([csvGap, csvRa, csvMain]) => {
        const o = {};
        o.keep = [S.cfg.modeTable, S.cfg.cfgVer === DEF_CFG.cfgVer];
        await applyProfile({ cfg: { rwy1Lat: '37.5', rwy1Lon: '127', rwy2Lat: '37.52', rwy2Lon: '127', gridHz: 10, tReverse: false } });
        o.prof = [S.cfg.runways.length, S.cfg.gridHz, S.cfg.tReverse];
        (localStorage.clear(), VAULT._testClear()); S.cfg = cleanCfg(migrateCfg({})); S.cfg.runways = []; cfgToUI();
        await loadFiles([new File([csvMain], 'm.csv')]); cfgToUI(); renderMapping(); await runAnalysis();
        { const F = flightSummary()[0]; showTab('ov'); await sleep(300);
          o.fs = [flightSummary().length, Math.abs(F.toRoll - 400) < 2, Math.abs(F.ldRoll - 382.64) < 3, F.up > 0 && F.dn > 0, F.hAgl > 100, !!$('#ovFlTable'), $('#ovFlTable').rows.length];
          showTab('map'); o.ready = $$('#mapReady span').map(x => x.className); o.hidT = !$('#mapTable').classList.contains('tcols') === !FIELDS.some(fd => S.map[fd.key] && S.tmap[fd.key]);
          $('#mapShowTime').checked = true; mapView(); o.showT = $('#mapTable').classList.contains('tcols');
          o.optHid = $$('#mapTable tr.opt').every(tr => tr.classList.contains('hide')) && $$('#mapTable tr.opt').length > 0;
          $('#mapShowAll').checked = true; mapView(); o.optShow = $$('#mapTable tr.opt.hide').length; $('#mapShowAll').checked = $('#mapShowTime').checked = false; mapView(); }
        const rec = analysisRecord(); S.cfg.timeDisp = 'hms'; S.cfg.mapOpacity = 0.5; const cmp = compareRecord(rec); o.cmp = [cmp.ok, cmp.rows.filter(x => !x[4]).length];
        delete rec.profile.cfg.rwyWidth; o.cmpOld = compareRecord(rec).ok;
        S.cfg.timeDisp = 'clock'; S.cfg.mapOpacity = DEF_CFG.mapOpacity;
        S.files = []; resetMapping(); await loadFiles([new File([csvGap], 'g.csv')]); renderMapping(); await runAnalysis();
        const L = S.ev.LD[0]; o.gap = L ? [+(L.pts.E.t - L.pts.D.t).toFixed(1), !!L.rollTrunc] : null;
        S.files = []; resetMapping(); await loadFiles([new File([csvRa], 'r.csv')]); renderMapping(); await runAnalysis();
        o.ra = [S.ev.TO.length, S.ev.LD.length, /지상 0\.8m/.test(S.ev.wowSrc || '')];
        // 큰 군집: 같은 활주로를 200 번 오감 (점 16만 개 이상)
        { const g = S.grid; let ok = true; try { const keep = S.ev.TO; S.ev.TO = Array.from({ length: 200 }, () => keep[0]); S.cfg.rwyAuto = true; estRunwaysDrop(); estRunways(); S.ev.TO = keep; } catch (e) { ok = e.message; } o.big = ok; }
        return o; }, [csvGap, csvRa, base.head + '\n' + lines.join('\n') + '\n']);
      is('개요 비행별 요약: 1회 · 이륙 400 m · 착륙 382.64 m · 상승/강하율 · 최대 고도 · 표', r.fs, [1, true, true, true, true, true, 2]);
      is('열 지정 준비 표시: 6개 모두 찾음 (✓)', r.ready, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
      is('항목별 시간 열은 접어 두고(전용 시간 열을 쓰는 항목이 있으면 펼침) 체크하면 보임 · 못 찾은 추가 항목은 숨기고 체크하면 보임', [r.hidT, r.showT, r.optHid, r.optShow], [true, true, true, 0]);
      is('저장된 새 설정(cfgVer 6 → 최신)은 다시 열어도 이름표 그대로', r.keep, ['0x20 노브\n0x52 자동이륙', true]);
      is('예전 프로파일(cfgVer 없음): 활주로 옮김 · gridHz 10→자동 · tReverse 켬', r.prof, [1, 0, true]);
      is('표시용 설정(시간 표시·지도 투명도)만 바꾸면 재현 확인 일치', r.cmp, [true, 0]);
      is('예전 기록에 없던 설정이 기본값이면 같음', r.cmpOld, true);
      is('GS 가 끊기면 착륙활주 끝 = 마지막 GS (10 분 지상 전체가 아님) · 끝 못 봄 표시', r.gap && [r.gap[0] < 3, r.gap[1]], [true, true]);
      is('WOW 없고 지상 RA 0.8 m: 이착륙 찾음 · 지상 값 표시', r.ra, [1, 1, true]);
      is('큰 군집 활주로 추정 오류 없음', r.big, true);
      is('JS 오류 없음', pe, []); await pg.close();
    }
    {
      // 동시 읽기(Worker) 와 한 번에 읽기 결과가 같음: 8 MB 넘는 파일, 자정 넘김, 문자 코드
      const n = 330000, L = ['TIME,ALT_MSL,FCS_MODE,TXT'];
      for (let k = 0; k < n; k++) { const t = 23 * 3600 + 59 * 60 + k * 0.01; L.push(`${clock(t % 86400)},${(100 + Math.sin(k / 500) * 50).toFixed(4)},${1 + (k >> 15)},${['AA', 'BB', 'CC'][(k >> 14) % 3]}`); }
      const big = L.join('\n') + '\n';
      const pg = await browser.newPage(); const pe = []; pg.on('pageerror', e => pe.push(e.message)); await pg.goto(URL);
      const r = await pg.evaluate(async big => {
        (localStorage.clear(), VAULT._testClear()); const run = async nw => { S.noWorkers = nw; S.files = []; resetMapping(); await loadFiles([new File([big], 'big.csv')]); renderMapping();
          S.map.alt_msl = ref(0, 'ALT_MSL'); S.map.mode = ref(0, 'TXT'); renderMapping(); await runAnalysis();
          const s = S.sig.alt_msl;
          return { mode: S.readMode, n: s.n, t0: s.t[0], t1: s.t[s.n - 1], sum: Array.from(s.v).reduce((a, b) => a + b, 0), m: Array.from(S.sig.mode.v.slice(-3)).join() + '/' + S.sig.mode.v[0], txt: S.modes.values.map(v => modeName(v)).join(), sha: S.files[0].sha256, size: big.length }; };
        const a = await run(false), b = await run(true); S.noWorkers = false; return [a, b]; }, big);
      const [a, b] = r;
      is('큰 파일은 동시 읽기 / 끄면 한 번에 읽기', [/동시 읽기/.test(a.mode), b.mode], [true, '한 번에 읽기']);
      is('동시 읽기 = 한 번에 읽기 (개수·자정 넘김 시간·값 합·문자 코드·SHA-256)', [a.n, a.t0, a.t1, a.sum.toFixed(6), a.m, a.txt, a.sha], [b.n, b.t0, b.t1, b.sum.toFixed(6), b.m, b.txt, b.sha]);
      is('자정 넘김: 마지막 시각 > 86400', a.t1 > 86400, true);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
