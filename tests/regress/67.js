'use strict';
/* 회귀 사례 67 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '67', title: "67 v0.50: 이착륙 — 경로 구간(이륙대기 ~ 반대 EOR + 216 m · 진입 EOR − 216 m ~ 정지) · AGL · RALT · 이륙 정보 · 바람 km/h(0.86.0) · ÷10 선 · 제한 빨간선 · ICD 자동 끔",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        o.icdDef = [DEF_CFG.resIcd, $('#btnResIcd').hidden];
        $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); }); await runAnalysis();
        const g = S.grid, V = g.v;
        // AGL: 활주로 중앙점 고도 입력 → 그 값, 비우면 자료 추정
        const est = rwyElev(S.ev.TO[0]);
        S.cfg.runways[0].elev = '170.5'; renderRunwayUI(); await runAnalysis();
        const e = S.ev.TO[0], inp = rwyElev(e);
        o.agl = [est.src, Math.abs(est.v - 175) < 1.5, inp.v, inp.src, e.rwy.elev];
        Object.assign(S.cfg, { wlCross: 8, wlHead: 15, wlTail: 5 });
        showTab('evt'); $('#evtSel').value = 'to:0'; renderEvt(); await sleep(700);
        const P = $('#evtProf')._prof, D = $('#evtProf').data, F = evtFrame(e, 0, g.N - 1);
        const ag = D.find(t => /^AGL/.test(t.name));
        o.to = [P.aName, P.bName, P.a === (atoSeg(e) || { a: e.pts.r_brake.i }).a, F.pos(P.b).along >= F.len + 216, F.pos(P.b - 1).along < F.len + 216, D.filter(t => t.yaxis === 'y2').map(t => t.name.split(' ')[0]).join('|'), /170\.5/.test(ag.name)];
        // AGL 값 = WGS84 − 170.5
        o.aglVal = Math.abs(ag.y[0] - (V.alt_wgs[P.a] - 170.5)) < 1e-6;
        // 이륙 정보
        const TI = toInfo(e), mains = ['wow_l', 'wow_r'].map(k => e.wh[k].t);
        o.info = [TI.aName, TI.main.t === Math.max(...mains), Math.abs(TI.main.gs - distGS(TI.a, TI.main.i)) < 1e-9, V.radalt[TI.r15.i] >= 15 && V.radalt[TI.r15.i - 1] < 15,
          Math.abs(TI.hold.along - rwyPos(e.rwy, V.lat[TI.a], V.lon[TI.a], e.dir).along) < 1e-9, /이륙 정보/.test($('#tab-evt').innerText), /기준점 \(자동이륙 시작\) ↔ 활주로 EOR/.test($('#tab-evt').innerText)];
        const R = analysisRecord().results.takeoffs[0];
        o.rec = [!!R.takeoffInfo.mainOff, !!R.takeoffInfo.ralt15, !!R.takeoffInfo.holdToEor, R.agl.elev, R.agl.src];
        // 바람 그래프: 0.92.2 정풍 · 측풍 m/s (0.86.0~0.92.1 km/h) · 대기속도 = 오른쪽 축 km/h 값 그대로 (두 칸, 범례 하나) · 제한 빨간 선 4개 · 보조선 1 s
        const W = $('#evtWind'), WL = W.layout, sc = W.data.filter(d => /^대기속도 \(/.test(d.name));
        const xr = W.data[0].x, nTick = WL.xaxis.tickvals.length + WL.xaxis._minorVals.length, span = (new Date(xr[xr.length - 1]) - new Date(xr[0])) / 1000;
        o.wind = [/m\/s/.test(WL.yaxis.title.text), /m\/s/.test(WL.yaxis2.title.text), sc.length, sc.filter(d => d.showlegend).length,
          WL.shapes.filter(s => s.line && s.line.color === '#ff3b30').map(s => +s.y0.toFixed(6)).sort((a, b) => a - b).join(','), W.data.some(d => /RALT/.test(d.name)),
          sc.map(d => d.yaxis).join(), [WL.yaxis3.side, WL.yaxis4.side].join(), /대기속도 km\/h/.test(WL.yaxis3.title.text), Math.max(...sc[0].y.filter(isFinite)) > 100,
          Math.abs(nTick - (Math.floor(span) + 1)) <= 1];
        // 착륙: 진입 EOR − 216 m ~ 착륙활주 끝(정지 없음) · RALT ÷ 10
        $('#evtSel').value = 'ld:0'; renderEvt(); await sleep(700);
        const l = S.ev.LD[0], Q = $('#evtProf')._prof, F2 = evtFrame(l, 0, g.N - 1), W2 = $('#evtWind');
        o.ld = [Q.aName, F2.pos(Q.a).along >= -216, F2.pos(Q.a - 1).along < -216, Q.b === (l.stop ? l.stop.i : l.E),
          W2.data.filter(d => /^RALT/.test(d.name)).length, W2.data.filter(d => /^대기속도 \(/.test(d.name)).length];
        const rd = W2.data.find(d => /^RALT/.test(d.name));
        o.raScale = [rd.yaxis, W2.layout.yaxis4.title.text, Math.max(...rd.y.filter(isFinite)) > 20];
        // ICD 자동 조회: 기본 끔 → 줄 단추 없음, 켜면 단추 보임
        showTab('map'); o.icd = [S.cfg.resIcd, $$('[data-resicd]').length, $('#btnResIcd').hidden];
        $('#resIcdOn').checked = true; $('#resIcdOn').dispatchEvent(new Event('change')); o.icdOn = [S.cfg.resIcd, $('#btnResIcd').hidden];
        o.clean = [cleanCfg({ wlCross: -3 }).wlCross, cleanCfg({ wlHead: 500 }).wlHead, cleanCfg({ runways: [{ lat1: 1, lon1: 2, lat2: 1.01, lon2: 2, elev: '12.5<' }] }).runways[0].elev];
        return o; });
      is('ICD 분해능 자동 조회: 기본 끔 · 불러오기 단추 숨김', r.icdDef, [false, true]);
      is('AGL 기준: 비우면 자료 추정(약 175 m) · 활주로 설정 170.5 입력하면 그 값', r.agl, ['자료 추정 (지상 활주 WGS84 − RALT)', true, 170.5, '활주로 설정', 170.5]);
      is('이륙 경로: 자동이륙 시작 (v0.63, 예전 이륙대기) → 반대쪽 EOR + 216 m 처음 넘는 점 · 높이 칸 RALT · AGL · 이름에 중앙 고도', r.to, ['자동이륙 시작', '반대쪽 EOR + 216 m', true, true, true, 'RALT|AGL', true]);
      is('AGL = WGS84 고도 − 활주로 중앙 170.5 m', r.aglVal, true);
      is('이륙 정보: 기준점 (v0.64 자동이륙 시작, 예전 브레이크 해제) · 주륜 좌·우 모두 떨어진 시각 · GS 적분 거리 · RALT 15 m 첫 점 · 기준점 ↔ EOR 거리 · 화면 표시', r.info, ['자동이륙 시작', true, true, true, true, true, true]);
      is('분석 기록: 이륙 정보 · AGL 기준', r.rec, [true, true, true, 170.5, '활주로 설정']);
      is('바람 그래프: 정풍 · 측풍 m/s · 대기속도 오른쪽 축 km/h 두 칸(범례 1, 값 그대로) · 빨간 선 −8,−5,8,15 km/h 설정 → m/s · 이륙은 RALT 없음 · 보조선 1 s', r.wind, [true, true, 2, 1, '-2.222222,-1.388889,2.222222,4.166667', false, 'y3,y4', 'right,right', true, true, true]);
      is('착륙: 진입 EOR − 216 m 넘는 점부터 · 정지(없으면 활주 끝)까지 · RALT 는 아래 칸 오른쪽 축 · 대기속도는 위 칸 오른쪽 축', r.ld, ['진입 EOR − 216 m', true, true, true, 1, 1]);
      is('RALT 는 m 값 그대로 (÷ 10 없음, 아래 칸 오른쪽 축 RALT m)', r.raScale, ['y4', 'RALT m', true]);
      is('열 지정 표: ICD 줄 단추 없음 · 켜면 불러오기 단추 보임', [r.icd, r.icdOn], [[false, 0, true], [true, false]]);
      is('설정 정리: 제한치 음수 → 0 · 360 km/h 넘으면 360 · 활주로 고도 숫자만', r.clean, [0, 360, '12.5']);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
