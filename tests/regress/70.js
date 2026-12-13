'use strict';
/* 회귀 사례 70 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '70', title: "70 v0.52: 이륙 포기(U1490(e) · U1492) · 복행(U1490(f) · USAR 77) · 착륙 퍼포이징 · 지상 루프(USAR 75(c)) · 대기속도 교정 완료 표시",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
        // 표본 비행: 이륙 포기 · 복행 없음 (오탐 없음), 착륙 동역학 계산됨, 기록에 rejectGoAround 없음
        const l0 = S.ev.LD[0], d0 = ldDyn(l0);
        o.sample = [S.ev.RTO.length, S.ev.GA.length, !!d0.porp, !!d0.gloop, 'rejectGoAround' in analysisRecord().results, !!analysisRecord().results.landings[0].dynamics];
        // 교정 완료 표시 (기본 켬) → 끄면 교정 전
        const vr = () => verdictRows().filter(x => /접근 속도/.test(x.item)).map(x => /교정 완료 \(USAR 1323\)/.test(x.basis) ? '완료' : /교정 전/.test(x.basis) ? '전' : '?')[0];
        o.cal = [DEF_CFG.asCal, vr()]; S.cfg.asCal = false; o.cal.push(vr()); S.cfg.asCal = true;
        const G = S.ev.TO[0].rwy, keep = { grid: S.grid, ev: S.ev }, cfg0 = Object.assign({}, S.cfg);
        const mk = (T, fn) => { const dt = 0.1, N = Math.round(T / dt) + 1, t = new Float64Array(N), v = {}; for (let i = 0; i < N; i++) t[i] = i * dt; fn(t, v, N); return { N, dt, hz: 10, t, v }; };
        const at = s => [G.la1 + (G.la2 - G.la1) * s / G.len, G.lo1 + (G.lo2 - G.lo1) * s / G.len];
        // ① 이륙 포기: 브레이크 해제 t=10 · 자동이륙(0x52) → 2 m/s² 가속 → t=30 이륙중지(0x58) · 4 m/s² 감속 → t=40 정지. 시작점 = 활주로 1번 끝 + 100 m
        //    그 뒤 t=60~ 고속활주(0x51, 최대 70 km/h)는 빼야 함
        S.grid = mk(100, (t, v, N) => { for (const k of ['gs', 'mode', 'brake', 'lat', 'lon']) v[k] = new Float64Array(N);
          for (let i = 0; i < N; i++) { const x = t[i]; let gs = 0, s = 0, m = 80;
            if (x >= 10 && x < 30) { gs = 2 * (x - 10); s = (x - 10) ** 2; m = 82; } else if (x >= 30 && x < 40) { gs = 40 - 4 * (x - 30); s = 400 + 40 * (x - 30) - 2 * (x - 30) ** 2; m = 88; } else if (x >= 40) { s = 600; m = 88; }
            if (x >= 60) { m = 81; const y = x - 60; gs = y < 10 ? 1.944 * y : y < 20 ? 19.44 - 1.944 * (y - 10) : 0; }
            v.gs[i] = gs * 3.6; v.mode[i] = m; v.brake[i] = x >= 10 ? 1 : 0; [v.lat[i], v.lon[i]] = at(100 + s); } });
        Object.assign(S.cfg, { atoMode: '82', rtoMode: '', rtoGs: 60, brakeRel: 1, rollGs: 30, stopGs: 30, fullStopGs: 5, accAsd: 0 });
        S.ev = { st: new Int8Array(S.grid.N).fill(1), TO: [], LD: [] }; extraEvents();
        const R1 = S.ev.RTO[0], g = S.grid, T = i => +g.t[i].toFixed(2);
        o.rto = [S.ev.RTO.length, R1.aBy, T(R1.a), R1.dBy, T(R1.d), R1.sName, T(R1.s), +R1.vDec.toFixed(1), +R1.vmax.toFixed(1), R1.est, R1.dir];
        o.rtoNum = [Math.abs(R1.asd - 600) < 1, Math.abs(R1.stopDist - 200) < 1, Math.abs(R1.decel - 4) < 0.05, Math.abs(R1.remain - (G.len - 700)) < 2, Math.abs(R1.maxCross) < 0.5];
        S.cfg.accAsd = 500; let V = verdictRows().filter(x => x.ev === '이륙 포기 #1');
        o.rtoRows = V.map(x => x.st).join(','); o.rtoBasis = V.every(x => /USAR U1490\(e\) · U1492/.test(x.basis));
        S.cfg.accAsd = 700; o.rtoAsdOk = verdictRows().find(x => x.ev === '이륙 포기 #1' && /가속-정지/.test(x.item)).st;
        // 방식 신호 없으면 추정 (고속활주도 이륙 포기로 잡힘: 70 km/h ≥ 60)
        delete S.grid.v.mode; extraEvents(); o.rtoNoMode = [S.ev.RTO.length, S.ev.RTO.every(x => x.est)];
        // ② 복행: RALT 150 m 에서 3 m/s 강하 → t=40 복행 방식(0x54) 30 m → t=45 최저 25 m → 4 m/s 상승 (GS 216 km/h)
        //    t=80 165 m → 3 m/s 강하 → t=125 최저 30 m (방식 신호 없음) → 2 m/s 상승
        const hf = x => x < 40 ? 150 - 3 * x : x < 45 ? 30 - (x - 40) : x < 80 ? 25 + 4 * (x - 45) : x < 125 ? 165 - 3 * (x - 80) : x < 180 ? 30 + 2 * (x - 125) : 140;
        S.grid = mk(200, (t, v, N) => { for (const k of ['gs', 'mode', 'radalt']) v[k] = new Float64Array(N);
          for (let i = 0; i < N; i++) { v.gs[i] = 216; v.radalt[i] = hf(t[i]); v.mode[i] = t[i] >= 40 && t[i] < 60 ? 84 : 85; } });
        Object.assign(S.cfg, { gaMode: '', gaMaxH: 60, gaClimb: 30, gaGrad: 3.3, gaMinH: 0, acDh: 20 });
        S.ev = { st: new Int8Array(S.grid.N).fill(0), TO: [], LD: [] }; extraEvents();
        const A = S.ev.GA, G2 = S.grid;
        o.ga = A.map(a => [a.by.slice(0, 5), a.ini >= 0 ? +G2.t[a.ini].toFixed(1) : null, +G2.t[a.m].toFixed(1), +a.hMin.toFixed(2), isFinite(a.loss) ? +a.loss.toFixed(2) : null, +G2.t[a.k2].toFixed(1), +a.dist.toFixed(1), +a.grad.toFixed(3)]);
        V = verdictRows(); o.gaRows = ['복행 #1', '복행 #2'].map(n => V.filter(x => x.ev === n).map(x => x.st).join(','));
        o.gaBasis = V.filter(x => /^복행/.test(x.ev)).every(x => /USAR U1490\(f\)|USAR 77/.test(x.basis));
        S.cfg.gaGrad = 4; o.gaGrad4 = verdictRows().filter(x => /상승 구배/.test(x.item)).map(x => x.st).join(',');
        S.cfg.gaMinH = 28; o.gaMinH = verdictRows().filter(x => /최저 높이/.test(x.item)).map(x => x.st).join(',');
        const rec = rtoGaRec(); o.gaRec = [rec.ga.length, rec.ga[0].gradient, rec.ga[1].hStart];
        // 땅에 닿으면(지상 구간) 복행 아님: 최저점 근처를 지상으로
        S.ev.st.fill(1, Math.round(124 / 0.1), Math.round(126 / 0.1)); extraEvents(); o.gaTouch = S.ev.GA.length;
        // ③ 퍼포이징 · 지상 루프: 표본 착륙 접지 T0 부터 피치 3·sin(2πt/4) 3주기 + 기수 6 °/s 로 30° 돌아감
        S.grid = keep.grid; S.ev = keep.ev; Object.assign(S.cfg, cfg0);
        const e = { type: 'ld', k: 9, pts: { D: { t: l0.pts.D.t } }, D: l0.D, E: lowerBound(S.grid.t, l0.pts.D.t + 20), stop: null, bounce: { n: 1 }, rwy: l0.rwy, dir: l0.dir };
        const T0 = e.pts.D.t, rh = e.dir > 0 ? e.rwy.hdg : (e.rwy.hdg + 180) % 360, n = 300, tt = new Float64Array(n), pv = new Float64Array(n), hv = new Float64Array(n);
        for (let i = 0; i < n; i++) { const x = i * 0.1; tt[i] = T0 + x; pv[i] = x <= 12 ? 3 * Math.sin(2 * Math.PI * x / 4) : 0; hv[i] = (rh + (x < 5 ? 0 : x < 10 ? 6 * (x - 5) : 30) + 360) % 360; }
        const sp = S.sig.pitch, sh = S.sig.hdg;
        S.sig.pitch = Object.assign({}, sp, { t: tt, v: pv, n }); S.sig.hdg = Object.assign({}, sh || {}, { t: tt, v: hv, n });
        const d = ldDyn(e);
        o.dyn = [d.porp.swings, d.porp.cycles, +d.porp.maxPP.toFixed(1), +d.gloop.rate.toFixed(2), +d.gloop.dev.toFixed(1)];
        const rows = []; ldDynRowsOn((ev, ee, item, val, U, unit, lim, st, basis) => rows.push([item.split(':')[0], st, /USAR 75\(c\)/.test(basis)]), '착륙 #9', e, verdictData());
        o.dynRows = rows;
        // 기수 내림 한 번(5° → 0°)은 퍼포이징 아님
        for (let i = 0; i < n; i++) pv[i] = Math.max(0, 5 - i * 0.1); pipeMemoDrop(e); o.derot = ldDyn(e).porp.swings;
        S.sig.pitch = sp; if (sh) S.sig.hdg = sh; else delete S.sig.hdg;
        // 설정 정리 · 화면
        o.clean = [cleanCfg({ rtoMode: '0x58' }).rtoMode, cleanCfg({ gaMode: '0X54' }).gaMode, cleanCfg({ porpAmp: -1 }).porpAmp, cleanCfg({ gaGrad: 'x' }).gaGrad];
        await runAnalysis(); showTab('evt'); $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(300);
        o.ui = [/퍼포이징/.test($('#tab-evt').innerText), /지상 루프/.test($('#tab-evt').innerText), !!$('[data-cfg="rtoMode"]'), !!$('[data-cfg="asCal"]') && $('[data-cfg="asCal"]').checked];
        return o; });
      is('표본 비행: 이륙 포기 0 · 복행 0 · 착륙 퍼포이징·지상 루프 계산 · 기록에 rejectGoAround 없음 · landings.dynamics 있음', r.sample, [0, 0, true, true, false, true]);
      is('대기속도 교정 완료(USAR 1323) 기본 켬 → 근거 "교정 완료", 끄면 "교정 전"', r.cal, [true, '완료', '전']);
      is('이륙 포기: 1건(고속활주 0x51 뺌) · 시작 브레이크 해제 10 s · 결심 이륙중지 방식 30 s · 정지 39.7 s · 결심 GS 144 · 방식 신호 있음 · 1→2 방향',
        r.rto, [1, '브레이크 해제', 10, '이륙중지 방식 진입', 30, '정지', 39.7, 144, 144, false, 1]);
      is('이륙 포기 손계산: 가속-정지 600 m · 정지 거리 200 m · 감속 4 m/s² · 남은 활주로 = 길이 − 700 m · 중심선 편차 0', r.rtoNum, [true, true, true, true, true]);
      is('이륙 포기 판정 줄: 결심속도 정보 · 가속-정지 600 > 500 부적합 · 남은 활주로 적합 · 중심선(폭 절반) 적합 · 근거 U1490(e) · U1492', [r.rtoRows, r.rtoBasis], ['na,bad,ok,ok', true]);
      is('가속-정지 상한 700 m → 적합', r.rtoAsdOk, 'ok');
      is('방식 신호 없으면 고속활주도 잡고 "추정" 표시', r.rtoNoMode, [2, true]);
      is('복행 2건: (1) 방식 40 s 30 m → 최저 45 s 25 m · 손실 5 m · +30 m 52.5 s · 450 m · 6.667 % (2) 높이로 125 s 30 m → 140 s · 900 m · 3.333 %',
        r.ga, [['복행 방식', 40, 45, 25, 5, 52.5, 450, 6.667], ['높이로 찾', null, 125, 30, null, 140, 900, 3.333]]);
      is('복행 판정 줄: #1 시작 높이 30 ≥ DH 20 적합 · 최저 적합 · 구배 적합 / #2 시작 높이 없음 · 최저 · 구배 3.333 ≥ 3.3', r.gaRows, ['ok,ok,ok', 'na,ok,ok']);
      is('복행 근거 U1490(f) · USAR 77', r.gaBasis, true);
      is('구배 하한 4 % → #1 적합 · #2 부적합', r.gaGrad4, 'ok,bad');
      is('최저 높이 하한 28 m → #1(25) 부적합 · #2(30) 적합', r.gaMinH, 'bad,ok');
      is('분석 기록 rejectGoAround.ga: 2건 · 구배 · 방식 없으면 시작 높이 null', r.gaRec, [2, 6.6667, null]);
      is('최저점에서 땅에 닿으면 복행 아님 (1건만)', r.gaTouch, 1);
      is('퍼포이징: 3·sin 3주기 → 확정 오르내림 5번 = 2주기 · 최대 6° · 지상 루프 6 °/s · 활주로 방향 차이 30°', r.dyn, [5, 2, 6, 6, 30]);
      is('75(c) 줄: 퍼포이징 2주기 ≥ 2 주의 · 변화율 6 ≤ 10 적합 · 방향 차이 30 > 15 주의 · 근거 USAR 75(c)', r.dynRows, [['퍼포이징', 'warn', true], ['지상 루프', 'ok', true], ['지상 루프', 'warn', true]]);
      is('접지 뒤 기수 내림 한 번은 퍼포이징 0번', r.derot, 0);
      is('설정 정리: 16진 방식 값 → 10진 · 음수 → 0 · 글자 → 기본', r.clean, ['88', '84', 0, 3.3]);
      is('화면: 착륙 상세에 퍼포이징 · 지상 루프 · 설정 칸 · 교정 완료 칸 켜짐', r.ui, [true, true, true, true]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
