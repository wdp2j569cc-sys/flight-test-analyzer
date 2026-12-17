'use strict';
/* 회귀 사례 99 (0.93.0): 명령(지상 → 비행체) 열 지정 · 응답과 같은 칸에 그리기 · 보기 '명령 · 응답'. 실행기: tests/run.js */
module.exports = {
  id: '99', title: '99 명령 열: 자동 지정 (ALT_CMD · PITCH_REF · HDG_SEL · Commanded_Vertical_Speed) · 응답과 같은 칸 · 보기 명령 · 응답',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, wait = ms => new Promise(res => setTimeout(res, ms));
      $('#btnSample').click(); for (let i = 0; i < 200 && S.files.length < 2; i++) await wait(50);
      // 명령 파일: 표본 자료와 같은 시각 (02:15:00 부터 1 s), 고도 명령 300 m · 피치 명령 · 선택 방위 · 수직 속도 명령
      const p2 = n => String(n).padStart(2, '0'), L = ['TIME_UTC,ALT_CMD_m,PITCH_REF_deg,HDG_SEL_deg,Commanded_Vertical_Speed_m/s,AP_MODE_CMD,ALT_CMD_TYPE'];
      for (let s = 0; s < 600; s++) L.push(`02:${p2(15 + Math.floor(s / 60))}:${p2(s % 60)}.00,${s < 100 ? 150 : 300},${s % 50 < 25 ? 5 : 0},31,${s < 100 ? 0 : 5},${s < 300 ? 1 : 2},1`);
      await addFile('uplink_cmd.csv', new Blob([L.join('\n') + '\n'])); resetMapping(); filesChanged();
      const h = k => (unref(S.map[k]) || {}).h || '';
      o.map = ['cmd_alt', 'cmd_pitch', 'cmd_hdg', 'cmd_vs', 'cmd_mode', 'alt_msl', 'pitch', 'vs'].map(h);
      o.typeCol = FIELDS.filter(fd => h(fd.key) === 'ALT_CMD_TYPE').map(fd => fd.key);
      o.row = /명령 \(지상 → 비행체\)/.test($('#mapTable').textContent);
      o.panel = [panelOf('cmd_alt') === panelOf('alt_msl'), panelOf('cmd_pitch') === panelOf('pitch'), panelOf('cmd_hdg') === panelOf('hdg'), panelOf('cmd_vs') === panelOf('vs')];
      await runAnalysis(); await wait(200);
      o.sig = [!!S.sig.cmd_alt, S.sig.cmd_alt && S.sig.cmd_alt.n > 0];
      o.pairs = trackPairs().map(x => x.cmd + '>' + x.act + ':' + x.band);
      showTab('ts'); await wait(300); applyTsTemplate('명령 · 응답'); await wait(500);
      const d = $('#tsPlot').data || [], ax = nm => (d.find(x => x.name === nm) || {}).yaxis, dom = a => a && ($('#tsPlot').layout[a.replace('y', 'yaxis')] || {}).domain;
      const nm = k => S.sig[k] && S.sig[k].label;
      o.tpl = [!!ax(nm('cmd_alt')), JSON.stringify(dom(ax(nm('cmd_alt')))) === JSON.stringify(dom(ax(nm('alt_msl')))), JSON.stringify(dom(ax(nm('cmd_pitch')))) === JSON.stringify(dom(ax(nm('pitch'))))];
      return o;
    });
    is('명령 열 자동 지정: 고도 · 피치(REF) · 방위(SEL) · 수직 속도(Commanded) · 방식, 응답 항목은 표본 자료 열 그대로', r.map,
      ['ALT_CMD_m', 'PITCH_REF_deg', 'HDG_SEL_deg', 'Commanded_Vertical_Speed_m/s', 'AP_MODE_CMD', 'ADC_ALT_MSL_m', 'AHRS_PITCH_deg', '']);
    is('명령 형식 열(ALT_CMD_TYPE)은 어느 항목에도 지정하지 않음', r.typeCol, []);
    is('열 지정 표에 명령 무리 머리줄', r.row, true);
    is('그래프 기본 배치: 명령 = 응답과 같은 칸 (고도 · 피치 · 방위 · 수직 속도)', r.panel, [true, true, true, true]);
    is('분석 뒤 명령 신호 있음', r.sig, [true, true]);
    is("보기 '명령 · 응답': 고도 명령 선 있음 · 고도와 같은 칸 · 피치 명령과 피치 같은 칸", r.tpl, [true, true, true]);
    is('명령 추종 성능 자동 짝: 고도 명령 → 고도 (±15) · 방위 명령 → 방위 (±3) · 피치 명령 → 피치 (±1), 짝 없는 수직 속도 명령은 뺌', r.pairs, ['cmd_alt>alt_msl:15', 'cmd_hdg>hdg:3', 'cmd_pitch>pitch:1']);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
