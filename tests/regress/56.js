'use strict';
/* 회귀 사례 56 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '56', title: "56 v0.38: 기준 세트 Part 2 (USAR) — 기체 제원 · 51(a)(b) VR·V15m · 73 VREF · 75(a) 접근 속도 · 233(a)(b) · 473(d) 강하율 · Python 재계산",
  async run(T) {
    const { path, fs, makeFlight, RUNWAYS, URL, is, contractMissing, browser, base } = T;
    let r;
    {
      // 가상 비행: 2 m/s² 가속, 80 s 이륙(40 m/s = 144 km/h), 83 s 15 m, 395 s 접근 15 m, 400 s 접지(강하율 3 m/s). 피치: 78 s 부터 2 °/s → +1° = 78.5 s (37 m/s = 133.2 km/h)
      const base = makeFlight({ extra: true, wind: 0 }), P = t => (t < 78 ? 0 : Math.min(10, 2 * (t - 78))) * (t < 300 ? 1 : 0);
      const csv = 'PITCH_DEG,' + base.head + '\n' + base.rows.map(([t, r]) => P(t).toFixed(3) + ',' + r).join('\n') + '\n';
      const csvNoP = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async ([csv, csvNoP, RW]) => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        await loadFiles([new File([csv], 'usar.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
        const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
        const V = () => verdictRows(), row = (ev, re) => V().find(q => q.ev === ev && re.test(q.item)), st = (ev, re) => { const q = row(ev, re); return q ? [q.val, q.st] : null; };
        o.map = [S.sig.pitch ? S.sig.pitch.col : null, asSrc(), S.cfg.critSet, usarOn()];
        o.empty = [st('기체 제원', /VREF/), row('이륙 #1', /VR/).lim, row('이륙 #1', /V15m/).st];         // 제원 없음 → 기준 없음
        o.sink = [st('착륙 #1', /강하율/)[1], /USAR 473\(d\)/.test(row('착륙 #1', /강하율/).basis), sinkLim()];
        // 단발 VS1 110, VS0 100, VREF 135 (km/h)
        set('acVs1', 110); set('acVs0', 100); set('acVref', 135);
        const sp = evSpeeds(S.ev.TO[0]);
        o.sp = [+sp.vr.toFixed(2), +(sp.tR - S.t0).toFixed(2), +sp.vlof.toFixed(2), +sp.v15.toFixed(2)];
        o.single = [st('이륙 #1', /VR/), row('이륙 #1', /VR/).lim, st('이륙 #1', /V15m/), row('이륙 #1', /V15m/).lim, st('기체 제원', /VREF/), row('기체 제원', /VREF/).lim, st('착륙 #1', /접근 속도/)];
        set('acVs1', 122); o.v15bad = [st('이륙 #1', /V15m/), row('이륙 #1', /V15m/).lim];
        // 다발: VMC 128, VS1 110 → VR ≥ max(134.4, 121) = 134.4 (133.2 부적합), V15m ≥ max(140.8, 132) = 140.8 (144 적합), VREF ≥ max(128, 130) = 130
        set('acEng', 'multi'); set('acVs1', 110); set('acVmc', 128);
        o.multi = [st('이륙 #1', /VR/), row('이륙 #1', /VR/).lim, st('이륙 #1', /V15m/), row('이륙 #1', /V15m/).lim, row('기체 제원', /VREF/).lim];
        set('acVref', 125); o.vref70 = [st('기체 제원', /VREF/), st('착륙 #1', /접근 속도/)];
        set('acVref', 150); o.vref80 = [st('기체 제원', /VREF/), st('착륙 #1', /접근 속도/)];
        const dc = dirCtl(S.ev.LD[0]); o.dir = [st('착륙 #1', /방향 조종/), row('착륙 #1', /방향 조종/).lim, dc && dc.reached, dc && +(dc.t1 - S.t0).toFixed(1)];
        o.lims = [usarLims({ acEng: 'single', acVs0: 100 }).xw.v, usarLims({ acEng: 'multi', acVs1: 110 }).vr.need, usarLims({ acEng: 'single', acVs0: 100, acVmc: 150 }).vref.v];
        o.rec = (() => { const R = analysisRecord(); return [R.criteria.set, R.criteria.limits, R.criteria.aircraft.VMC, +R.results.takeoffs[0].speeds.vr.toFixed(2), +R.results.landings[0].speeds.vapp.toFixed(2), R.results.landings[0].speeds.dirCtl.reached]; })();
        o.recJson = JSON.stringify(analysisRecord());
        showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(300); const tt = $('#tab-evt').innerText;
        $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(300); const tl = $('#tab-evt').innerText;
        o.card = [/기수 들기 VR[^\n]*133\.2/.test(tt), /V15m[^\n]*144/.test(tt), /USAR 75 방식/.test(tl), /USAR 233\(b\)/.test(tl)];
        renderVerdict(); o.head = /표준감항인증기준 Part 2/.test($('#ovVerdict').innerText);
        set('windUnit', 'kmh');      // 0.92.6: 기본은 m/s, 이 사례는 km/h 로 먼저 보고 m/s 로 바꿔 봄
        { const keep = window.acWindOn; window.acWindOn = () => ({ cross: { mean: 30, gust: 35 } }); const x30 = row('착륙 #1', /측풍 실증/);   // 30 km/h ≥ 0.2×100 = 20
          window.acWindOn = () => ({ cross: { mean: -10, gust: 12 } }); const x10 = row('착륙 #1', /측풍 실증/); window.acWindOn = keep;
          o.xw = [x30 && [x30.val, x30.st, x30.lim], x10 && [x10.val, x10.st, /실증 자료로는 못 씀/.test(x10.basis)]];
          set('windUnit', 'ms'); window.acWindOn = () => ({ cross: { mean: 30, gust: 35 } }); const m30 = row('착륙 #1', /측풍 실증/); window.acWindOn = keep;
          o.xwMs = [m30 && [m30.val, m30.st, m30.lim], S.cfg.accXwind]; set('windUnit', 'kmh'); o.xwKmh = S.cfg.accXwind; }
        // FAA 로 바꾸면 USAR 줄 없음 · 강하율 근거 AC 25-7
        set('critSet', 'faa');
        o.faa = [!!row('이륙 #1', /VR/), !!row('기체 제원', /VREF/), /AC 25-7/.test(row('착륙 #1', /강하율/).basis), sinkLim(), analysisRecord().criteria.set];
        set('critSet', 'usar');
        o.saved = [loadLS('fta.cfg', {}).acVmc, loadLS('fta.cfg', {}).acEng];
        o.cfg = [cleanCfg({ critSet: 'x', acEng: 'y' }).critSet, cleanCfg({ critSet: 'x', acEng: 'y' }).acEng, cleanCfg({ acVs1: 'abc' }).acVs1, cleanCfg({}).sinkUsar];
        // 피치 열 없음 → VR 판정 보류 (VLOF 참고)
        S.files = []; await loadFiles([new File([csvNoP], 'nop.csv')]); S.cfg.runways = RW; cfgToUI(); renderMapping(); await runAnalysis();
        const q = V().find(x => x.ev === '이륙 #1' && /VR/.test(x.item)); o.nop = [q.st, /VLOF 144(\.\d)? km\/h/.test(q.basis)];
        return o; }, [csv, csvNoP, RUNWAYS]);
      is('피치 열 자동 지정 · 대기속도 EAS 사용 · 기본 기준 세트 Part 2', r.map, ['usar.csv: PITCH_DEG', 'eas', 'usar', true]);
      is('기체 제원 없음 → VREF 기준 없음 · VR "VS1 입력 필요" · V15m 기준 없음', r.empty, [[null, 'na'], 'VS1 입력 필요', 'na']);
      is('강하율 3 m/s > 7 ft/s(2.13) → 부적합, 근거 USAR 473(d)', r.sink, ['bad', true, 2.13]);
      is('VR = 피치 +1° 시점 78.5 s → 37 m/s = 133.2 km/h · VLOF = V15m = 40 m/s = 144 km/h', [Math.abs(r.sp[0] - 133.2) < 0.1, Math.abs(r.sp[1] - 78.5) < 0.03, Math.abs(r.sp[2] - 144) < 0.1, Math.abs(r.sp[3] - 144) < 0.1], [true, true, true, true]);
      is('단발 VS1 110 km/h: VR ≥ 110 적합 · V15m ≥ 132 적합 · VREF 135 ≥ 1.3×100 = 130 적합 · 접근 144 ≥ 135 적합', r.single,
        [[133.2, 'ok'], '≥ 110 (VS1)', [144, 'ok'], '≥ 132 (1.20 VS1)', [135, 'ok'], '≥ 130 (1.30 VS0)', [144, 'ok']]);
      is('단발 VS1 122: V15m ≥ 146.4 → 144 부적합', r.v15bad, [[144, 'bad'], '≥ 146.4 (1.20 VS1)']);
      is('다발 VMC 128 · VS1 110: VR ≥ 134.4 → 133.2 부적합 · V15m ≥ 140.8 적합 · VREF ≥ 130', r.multi,
        [[133.2, 'bad'], '≥ 134.4 (1.05 VMC, 1.10 VS1)', [144, 'ok'], '≥ 140.8 (1.10 VMC, 1.20 VS1)', '≥ 130 (VMC, 1.30 VS0)']);
      is('VREF 125 < 130 → USAR 73 부적합 (접근 144 ≥ 125 적합)', r.vref70, [[125, 'bad'], [144, 'ok']]);
      is('VREF 150 → 73 적합 · 접근 144 < 150 부적합', r.vref80, [[150, 'ok'], [144, 'bad']]);
      is('233(b): 접지 ~ GS 50 %(410 s) 중심선 편차 0 ≤ 활주로 폭 절반 22.5 m → 적합', r.dir, [[0, 'ok'], '≤ 22.5 m (활주로 폭 절반)', true, 410]);
      is('기준 속도: 233(a) 0.2×100 = 20 · 다발 VMC 없음 → 입력 필요 · 단발도 VMC 있으면 73 에 넣음(150)', r.lims, [20, 'VMC 입력 필요', 150]);
      is('분석 기록: 기준 세트 · 기준 속도 · 이착륙 속도', r.rec, ['USAR', { vr: 134.4, v15: 140.8, vref: 130, xw: 20 }, 128, 133.2, 144, true]);
      is('이착륙 상세: VR 133.2 · V15m 144 · USAR 75 방식 · 233(b)', r.card, [true, true, true, true]);
      is('판정 요약 머리에 기준 세트', r.head, true);
      is('233(a): 측풍 30 km/h ≥ 0.2 VS0 = 20 → 실증(적합) · 10 km/h → 기준 없음(실증 자료로 못 씀)', r.xw, [[30, 'ok', '≥ 20 (0.20 VS0)'], [10, 'na', true]]);
      is('풍속 단위 m/s: 측풍 30 km/h → 8.3 m/s ≥ 5.56 m/s (= 20 km/h) · 측풍 상한 0 은 그대로', [r.xwMs, r.xwKmh], [[[8.3, 'ok', '≥ 5.56 (0.20 VS0 = 20 km/h)'], 0], 0]);
      is('FAA 로 바꾸면 USAR 줄 없음 · 강하율 근거 AC 25-7 · 한계 3.05', r.faa, [false, false, true, 3.05, 'FAA']);
      is('기체 제원은 바로 저장 (fta.cfg)', r.saved, [128, 'multi']);
      is('설정 정리: 모르는 기준 세트·엔진 → 기본, 글자 → 0, 설계 제한 강하속도 기본 2.13', r.cfg, ['usar', 'single', 0, 2.13]);
      is('피치 열 없음 → VR 판정 보류, 이륙 순간 속도 VLOF 참고', r.nop, ['hold', true]);
      // Python 독립 구현으로 같은 판정인지
      const tmp = path.join(require('os').tmpdir(), 'fta_usar_rec.json'); fs.writeFileSync(tmp, r.recJson);
      let py = ''; try { py = require('child_process').execFileSync('python3', [path.join(__dirname, '..', '..', 'matlab', 'tests', 'usar_check.py'), tmp], { encoding: 'utf-8' }); } catch (x) { py = String(x.stdout || x.message); }
      is('Python(usar_check.py) 재계산과 판정이 모두 같음', /모두 같음/.test(py), true);
      is('MATLAB 이 읽는 Part 2 판정 항목 (fta_contract.json: VR · V15m · 접근 속도 · VREF) 모두 있음', contractMissing(JSON.parse(r.recJson), ['always', 'usar']), []);
      if (!/모두 같음/.test(py)) console.log(py);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
