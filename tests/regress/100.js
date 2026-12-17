'use strict';
/* 회귀 사례 100 (0.94.0): 명령 오차 칸(응답 − 명령) + 허용 띠 · 조종방식 전환 과도응답 표. 실행기: tests/run.js */
module.exports = {
  id: '100', title: '100 명령 오차 칸 · 허용 띠 (설정으로 폭 바꿈) · 조종방식 전환 과도응답 표 · 줄 누르면 시간 그래프',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, wait = ms => new Promise(res => setTimeout(res, ms));
      $('#btnSample').click(); for (let i = 0; i < 200 && S.files.length < 2; i++) await wait(50);
      const p2 = n => String(n).padStart(2, '0'), L = ['TIME_UTC,ALT_CMD_m,PITCH_REF_deg,HDG_SEL_deg'];
      for (let s = 0; s < 600; s++) L.push(`02:${p2(15 + Math.floor(s / 60))}:${p2(s % 60)}.00,${s < 100 ? 150 : 300},${s % 50 < 25 ? 5 : 0},${s < 300 ? 359 : 1}`);
      await addFile('uplink_cmd.csv', new Blob([L.join('\n') + '\n'])); resetMapping(); filesChanged();
      await runAnalysis(); await wait(200);
      const g = S.grid, v = g.v, idx = []; for (let i = 0; i < g.N && idx.length < 3; i += 97) if (isFinite(v.alt_msl[i]) && isFinite(v.cmd_alt[i])) idx.push(i);
      o.sig = [S.sig['e:alt'] && S.sig['e:alt'].label, S.sig['e:alt'] && S.sig['e:alt'].unit, !!S.sig['e:hdg'], !!S.sig['e:pitch']];
      o.val = idx.length === 3 && idx.every(i => Math.abs(v['e:alt'][i] - (v.alt_msl[i] - v.cmd_alt[i])) < 1e-9);
      o.wrap = Array.from(v['e:hdg']).every(x => !isFinite(x) || (x >= -180 && x <= 180));
      showTab('ts'); await wait(300); applyTsTemplate('명령 · 응답'); await wait(500);
      const band = () => { const P = $('#tsPlot'), d = P.data || [], tr = d.find(x => x.name === S.sig['e:alt'].label), ya = tr && tr.yaxis;
        const sh = (P.layout.shapes || []).find(s => s.name === 'crit' && s.yref === ya), an = (P.layout.annotations || []).find(a => a.name === 'crit' && a.yref === ya);
        const dom = a => (P.layout[a.replace('y', 'yaxis')] || {}).domain, yAlt = (d.find(x => x.name === S.sig.alt_msl.label) || {}).yaxis;
        const rg = ya && P.layout[ya.replace('y', 'yaxis')].range;
        return { has: !!tr, y: sh ? [sh.y0, sh.y1] : null, lab: an && an.text, below: !!(ya && yAlt && dom(ya)[1] < dom(yAlt)[0]), inRange: !!(sh && rg && rg[0] <= sh.y0 && rg[1] >= sh.y1) }; };
      o.b1 = band();
      showTab('cfg'); await wait(200);
      const inp = $('[data-cfg="cmdTolAlt"]'); inp.value = '20'; inp.dispatchEvent(new Event('change', { bubbles: true })); await wait(100);
      o.cfg = [S.cfg.cmdTolAlt, !!$('#cmdBox'), $('#cmdBox').closest('.cfgGrp').dataset.grp];
      showTab('ts'); await wait(500); o.b2 = band();
      o.pair = trackPairs().filter(x => x.cmd === 'cmd_alt').map(x => x.band);
      o.mt = [!!CMDR.mt, CMDR.mt ? CMDR.mt.rows.length : -1, S.modes ? S.modes.segs.length : -1];
      TOOL.sub = 'mtr'; showTab('tool'); await wait(300);
      const rows = [...document.querySelectorAll('#mtTbl tr[data-mtr]')];
      o.tbl = [rows.length, /조종방식 전환 과도응답/.test($('#tool-mtr').textContent), /→/.test(rows[0] ? rows[0].textContent : ''), $('#tool-mtr').style.display];
      const t0 = CMDR.mt.rows[0].t0; rows[0].click(); await wait(400);
      const xr = ($('#tsPlot').layout.xaxis || {}).range || [];
      o.go = [curTab, String(xr[0]) === String(tx(t0 - 5)), String(xr[1]) === String(tx(t0 + 30)), S.tsSel.includes('mode')];
      showTab('cfg'); await wait(100);
      const w = $('[data-cfg="mtWin"]'); w.value = '10'; w.dispatchEvent(new Event('change', { bubbles: true })); await wait(200);
      o.win = [S.cfg.mtWin, CMDR.mt.win, CMDR.mt.rows.every(x => x.dur <= 10.2)];
      return o;
    });
    is('오차 신호: 고도 오차 (응답 − 명령) [m] · 방위 · 피치 오차도 있음', r.sig, ['고도 오차 (응답 − 명령)', 'm', true, true]);
    is('고도 오차 = 고도 − 고도 명령 (공통 시간축 칸 3곳)', r.val, true);
    is('방위 오차는 ±180° 안 (359° 명령도)', r.wrap, true);
    is("보기 '명령 · 응답': 고도 오차 선 · 고도 칸 바로 아래 칸 · 허용 띠 ±15 · 이름표 · 띠가 세로 범위 안", [r.b1.has, r.b1.below, r.b1.y, r.b1.lab, r.b1.inRange], [true, true, [-15, 15], '허용 ±15 m', true]);
    is('분석 설정 "명령 추종 · 조종방식 전환" (자료 처리 · 계산 무리) 에서 고도 허용 20 → 띠 ±20 · 명령 추종 성능 띠도 20', [r.cfg, r.b2.y, r.b2.lab, r.pair], [[20, true, '자료 처리 · 계산'], [-20, 20], '허용 ±20 m', [20]]);
    is('조종방식 전환 계산 · 표본 자료의 조종방식 구간 수 − 1 이하', [r.mt[0], r.mt[1] > 0, r.mt[1] <= r.mt[2] - 1], [true, true, true]);
    is('도구 탭 "조종방식 전환": 표 줄 수 = 전환 수 · 제목 · 전환 이름(→) · 보임', r.tbl, [r.mt[1], true, true, '']);
    is('표 줄 누르면 시간 그래프 (전환 5 s 앞 ~ 30 s 뒤, 조종방식 신호 더함)', r.go, ['ts', true, true, true]);
    is('살펴볼 시간 10 s 로 바꾸면 표를 다시 계산', r.win, [10, 10, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
