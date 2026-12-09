'use strict';
/* 회귀 사례 25 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '25', title: "25 바람 추정 · 표준 조건 보정 (정풍 10 km/h, 기수 북쪽)",
  needs: ["21"],           // 앞 사례가 만든 자료를 씀 (사례만 돌릴 때 같이 돌림)
  async run(T) {
    const { near, is, analyze, browser } = T;
    const { toolFlight, toolMore } = T.shared;
    let r;
    r = await analyze(browser, toolFlight, { more: toolMore, cfg: { corr: { slopeTO: 1, wT: 1000, wS: 1100 } },
      post: `const R = [...S.ev.TO, ...S.ev.LD].map(correctEvent); const g = S.grid, i = lowerBound(g.t, S.t0 + 200);
        // AC 25-7D 9.5.2.3 독립 계산: 구간(이륙 브레이크 해제 → RA 50 ft, 착륙 RA 50 ft → 정지) · 10 m 보정 (10/(h+2))^(1/7) · 사다리꼴 적분 평균
        const ind = e => { const V = g.v, hd = acWind(e).hd, ra = V.radalt; let a, b;
          if (e.type === 'to') { a = e.R; b = e.L; while (!(ra[b] >= 15.24)) b++; } else { b = e.stop ? e.stop.i : e.E; a = e.D - 1; while (!(ra[a] >= 15.24)) a--; }
          const v = (i, k) => { const x = V['w:ws'][i] * Math.cos((V['w:wd'][i] - hd) * Math.PI / 180); return k ? x * Math.pow(10 / Math.max(1.524, Math.max(0, ra[i]) + 2), 1 / 7) : x; };
          const avg = k => { let s = 0, d = 0; for (let i = a; i < b; i++) { const p = v(i, k), q = v(i + 1, k); if (isFinite(p) && isFinite(q)) { s += (p + q) / 2; d++; } } return s / d; };
          return { a, b, c10: avg(true), raw: avg(false), win: acWin(e) }; };
        // 돌풍: 측정 열(풍속계 5 m)에 측풍 20 km/h + 구간 가운데 4 s 동안 +15 km/h → 평균 = (20 + 15·4/T)·k, 3 s 가운데 이동평균 최대 = 35·k, k = (10/5)^(1/7)
        const e = S.ev.TO[0], A0 = acWind(e), N = g.N, hd = A0.hd, ws = new Float64Array(N).fill(20), wd = new Float64Array(N).fill((hd + 90) % 360);
        const tm = (A0.ta + A0.tb) / 2; for (let j = 0; j < N; j++) if (Math.abs(g.t[j] - tm) < 2 - 1e-9) ws[j] = 35;
        g.v.wspd = ws; g.v.wdir = wd; S.cfg.windH = 5;
        const A1 = acWind(e), T = A1.tb - A1.ta, n35 = ws.filter((x, j) => x === 35 && j >= A1.W.a && j <= A1.W.b).length;
        const gust = { mean: A1.cross.mean, gust: A1.cross.gust, src: A1.crossSrc, k: Math.pow(2, 1 / 7), exp: (20 + 15 * n35 * g.dt / T), T, verdict: vdXwind(e) };
        S.cfg.gustSec = 5; gust.gust5 = acWind(e).cross.gust; S.cfg.gustSec = 3; S.cfg.windH = 10; delete g.v.wspd; delete g.v.wdir;
        return { gust, ws: g.v['w:ws'][i], wd: g.v['w:wd'][i], rows: R.map(x => ({ type: x.e.type, S0: x.S0, Vg: x.Vg, Vw: x.Vw, kWind: x.kWind, kSlope: x.kSlope, kRho: x.kRho, kWt: x.kWt, Sc: x.Sc, sigT: x.sigT, ind: ind(x.e) })) };` });
    const TO = r.post.rows.find(x => x.type === 'to'), LD = r.post.rows.find(x => x.type === 'ld');
    near('풍속 추정 km/h (순항)', r.post.ws, 10, 0.2);
    near('풍향 추정 ° (북에서)', ((r.post.wd + 180) % 360) - 180, 0, 1);
    is('이륙 바람 구간 = 브레이크 해제(이륙시작) ~ 레이더 고도 50 ft (AC 25-7D 9.5.2.3.5)', [TO.ind.win.a, TO.ind.win.b, TO.ind.win.ok], [TO.ind.a, TO.ind.b, true]);
    near('이륙 정풍 = AC 구간 사다리꼴 평균 · 10 m 보정 (독립 계산)', TO.Vw, TO.ind.c10, 0.01);
    near('보정 전 구간 평균 = 실제 정풍 10 km/h (바람 추정 확인)', TO.ind.raw, 10, 0.3);
    is('10 m 보정: 지면 근처 값이 커짐 (높이 2~17 m → ×1.0~1.26)', TO.Vw > TO.ind.raw && TO.Vw < TO.ind.raw * 1.26, true);
    near('×바람 = ((Vg+Vw)/Vg)^1.85', TO.kWind, Math.pow((TO.Vg + TO.Vw) / TO.Vg, 1.85), 1e-6);
    const aTO = (TO.Vg / 3.6) ** 2 / (2 * TO.S0);
    near('×경사 1% = a/(a+g·0.01)', TO.kSlope, aTO / (aTO + 9.80665 * 0.01), 1e-6);
    near('×중량 = (1100/1000)^2', TO.kWt, 1.21, 1e-9);
    near('밀도비 (150 m 표준대기)', TO.sigT, Math.pow(1 - 2.25577e-5 * 150, 5.25588) * 101325 / (287.05287 * (288.15 - 0.0065 * 150)) / 1.225, 1e-3);
    near('보정 거리 = 곱', TO.Sc, TO.S0 * TO.kWind * TO.kSlope * TO.kRho * TO.kWt, 1e-6);
    is('착륙 바람 구간 = 레이더 고도 50 ft ~ 완전 정지(또는 활주 끝)', [LD.ind.win.a, LD.ind.win.b, LD.ind.win.ok], [LD.ind.a, LD.ind.b, true]);
    near('착륙 정풍 = AC 구간 평균 · 10 m 보정 (독립 계산)', LD.Vw, LD.ind.c10, 0.01);
    near('착륙 보정 전 구간 평균 = 실제 정풍 10 km/h', LD.ind.raw, 10, 0.3);
    { const G = r.post.gust;
      is('측정 풍속·풍향 열이 있으면 측풍은 측정 열 사용', G.src, 'meas');
      near('측풍 평균 = ∫V dt / T (4 s 돌풍 포함) × (10/5)^(1/7)', G.mean, G.exp * G.k, 0.01);
      near('돌풍 = 3 s 가운데 이동평균 최대 = 35 × (10/5)^(1/7)', G.gust, 35 * G.k, 0.01);
      near('돌풍 5 s 이동평균 = (35·4 + 20·1)/5 × k (평균 시간이 길면 작아짐)', G.gust5, (35 * 4 + 20 * 1) / 5 * G.k, 0.2);
      near('판정 "최대 측풍" = 돌풍 포함 값', G.verdict, 35 * G.k, 0.01); }
    near('×바람 착륙 = ((Vg+Vw)/Vg)^2', LD.kWind, Math.pow((LD.Vg + LD.Vw) / LD.Vg, 2), 1e-6);

  },
};
