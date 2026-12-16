'use strict';
/* 회귀 사례 51 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '51', title: "51 v0.31 화면: 타임라인 위 · 커서 값 줄 · 시간 그래프 시간 구간·조종방식 구간 · 교차 그래프 Z축(3D) · 탭 갔다 오면 다시 그림 · 모드 분석 탭 없음",
  async run(T) {
    const { path, makeFlight, FIX, b64, URL, is, browser, base, main } = T;
    let r;
    {
      const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'm.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const o = {}, g = S.grid;
        // ① 타임라인이 탭 내용(main) 위, 커서 값 줄이 타임라인 바로 아래
        const tl = $('#timeline'), mn = document.querySelector('main');
        o.tl = [!!(tl.compareDocumentPosition(mn) & Node.DOCUMENT_POSITION_FOLLOWING), $('#tlNow').parentNode === tl || tl.contains($('#tlNow'))];
        // v0.56 배치: 알림은 작업 순서 옆 한 줄(누르면 펼침) · 자료/ICD/품질 탭은 타임라인 숨김 · 시간 그래프 편집 · 시험 정보는 접는 칸
        { const vis = () => getComputedStyle($('#timeline')).display !== 'none', m = $('#msg');
          showTab('map'); await sleep(100); const a = vis(); showTab('info'); await sleep(100); const b = vis(); showTab('ts'); await sleep(300); const c = vis();
          const one = getComputedStyle(m).whiteSpace; m.click(); const two = getComputedStyle(m).whiteSpace; m.click();
          o.ui = [$('#msg').parentNode.classList.contains('flowbar'), a, b, c, one, two, $('#tsAxBox').contains($('#tsAxEd')), $('#tiBox').contains($('#testInfo')), /칸 · 신호 \d+개/.test($('#tsAxSum').textContent)]; }
        showTab('ts'); await sleep(500); setCursorTime(g.t[0] + 200); await sleep(200); o.now = [/시각/.test($('#tlNow').textContent) && !/마우스/.test($('#tlNow').textContent), /조종방식/.test($('#tlNow').textContent)];
        // ② 시간 구간: 경과 초 / +시:분:초 / 시각
        $('#tsT0').value = '100'; $('#tsT1').value = '+00:02:30'; $('#tsRangeGo').click(); await sleep(500);
        o.r1 = S.view && S.view.map(t => +(t - S.t0).toFixed(2));
        $('#tsT0').value = fmtT(S.t0 + 300); $('#tsT1').value = fmtT(S.t0 + 310); $('#tsRangeGo').click(); await sleep(500);
        o.r2 = S.view && S.view.map(t => +(t - S.t0).toFixed(2));
        o.xr = $('#tsPlot')._fullLayout.xaxis.range.map(fromTx).map(t => +(t - S.t0).toFixed(1));
        $('#tsT0').value = 'abc'; $('#tsRangeGo').click(); o.bad = /읽지 못했습니다/.test($('#tsRangeMsg').textContent);
        // ③ 조종방식 구간: 방식 4 (300~400 s) 전체 · 구간 하나 · 필터
        $('#tsSeg').value = 'm:4'; $('#tsSeg').dispatchEvent(new Event('change', { bubbles: true })); await sleep(500);
        o.m4 = [S.view.map(t => Math.round(t - S.t0)), S.tsModeSel.slice(), $$('[data-tsm]').filter(x => x.checked).map(x => +x.dataset.tsm)];
        // 0.90.5: 구간 목록은 고른 조합만 → 전체 선택 뒤 방식 3 구간 하나 (값 r:번호, data-m = 방식)
        $('#tsAll').click(); await sleep(500); const k3 = [...$('#tsSeg').options].find(x => /^r:/.test(x.value) && x.dataset.m === '3').value;
        $('#tsSeg').value = k3; $('#tsSeg').dispatchEvent(new Event('change', { bubbles: true })); await sleep(500);
        o.s3 = [Math.round(S.view[0] - S.t0) <= 80, Math.round(S.view[1] - S.t0) >= 300, S.tsModeSel.join()];
        $('#tsRangeAll').click(); await sleep(500);
        o.all = [S.view, S.tsModeSel.length === S.modes.values.length, $('#tsT0').value === fmtT(g.t[0])];
        // ④ 교차 그래프 Z축: 3D → 탭 떠나면 비움 → 돌아오면 다시 → 없음이면 2D
        showTab('xy'); await sleep(400);
        $('#xyZ').value = 'gs'; $('#xyZ').dispatchEvent(new Event('change', { bubbles: true })); await sleep(800);
        const d = $('#xyPlot'); o.z = [d._is3d, d.data[0].type, d.data.every(t => t.z && t.z.length === t.x.length), d._fullLayout.scene.zaxis.title.text.includes(S.sig.gs.label)];
        showTab('ts'); await sleep(300); o.zLeave = !!d.data;
        showTab('xy'); await sleep(800); o.zBack = [d._is3d, !!d.data && d.data.length > 0];
        $('#xyZ').value = ''; $('#xyZ').dispatchEvent(new Event('change', { bubbles: true })); await sleep(600);
        o.z2 = [d._is3d, d.data[0].type, !!d.querySelector('.main-svg')];
        // ⑤ 이착륙 탭: 그림을 지워 놓고 다른 탭 갔다 오면 다시 그림 (checkTab)
        showTab('evt'); await sleep(600); const w = $('#evtWind'); Plotly.purge(w);
        showTab('ts'); await sleep(200); showTab('evt'); await sleep(1500);
        o.evt = [!!w.querySelector('.main-svg'), !!w.data && w.data.length > 0];
        // ⑥ 모드 분석 탭 없음, 조종방식 이름표는 품질·분석 정보 탭에
        o.noMode = [!!$('#tab-mode'), !!$('#tabs [data-tab=mode]')];
        showTab('info'); await sleep(500); o.info = [$$('#modeTable [data-mname]').length, $$('#mtTable tr').length > 1, !!$('#modeGantt').data];
        return o; }, csv);
      is('타임라인 = 탭 위, 커서 값 줄은 타임라인 안', r.tl, [true, true]);
      is('커서 값 줄: 시각·조종방식', r.now, [true, true]);
      is('v0.56 배치: 알림 = 작업 순서 옆 한 줄(누르면 펼침) · 타임라인 숨김(자료 · 품질 탭) · 편집 칸 · 시험 정보 접힘', r.ui, [true, false, false, true, 'nowrap', 'normal', true, true, true]);
      is('시간 구간: 100 s ~ +00:02:30 → 100 ~ 150 s', r.r1, [100, 150]);
      is('시간 구간: 시각 꼴 300 ~ 310 s, 그래프 가로축도 그 구간', [r.r2, r.xr], [[300, 310], [300, 310]]);
      is('못 읽는 시간은 알림', r.bad, true);
      is('조종방식 4 모든 구간 → 300~400 s(±여유) · 필터 = 4 만', [Math.abs(r.m4[0][0] - 298) <= 2, Math.abs(r.m4[0][1] - 402) <= 2, r.m4[1], r.m4[2]], [true, true, [4], [4]]);
      is('구간 하나(방식 3: 80~300 s) → 그 구간 · 필터 = 3', r.s3, [true, true, '3']);
      is('전체 → 구간 풀림 · 필터 모두 · 입력 칸 = 처음', r.all, [null, true, true]);
      is('Z축 고르면 3D (scatter3d, z 값, z 축 이름)', r.z, [true, 'scatter3d', true, true]);
      is('3D 는 탭 떠나면 비우고 돌아오면 다시 그림', [r.zLeave, r.zBack], [false, [true, true]]);
      is('Z 없음 → 2D 로 돌아옴', r.z2, [false, 'scatter', true]);
      is('이착륙 바람 그림을 지워도 탭 갔다 오면 다시 그림', r.evt, [true, true]);
      is('모드 분석 탭 없음', r.noMode, [false, false]);
      is('품질·분석 정보 탭: 조종방식 이름표·시각표·시간 그림', [r.info[0] > 0, r.info[1], r.info[2]], [true, true, true]);
      // ICD 파일을 읽는 중에 또 넣으면 끝난 뒤 이어서 읽음 (예전엔 두 번째 파일을 말없이 무시 — CI E2E 에서 발견, v0.31.1)
      const XD = path.join(FIX, 'excel'), icdF = ['icd_tables.xlsx', 'icd_tables.xls'].map(n => b64(path.join(XD, n)));
      const q = await pg.evaluate(async F => { const mk = ([n, b]) => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n);
        const p1 = icdOpen([mk(F[0])]), p2 = icdOpen([mk(F[1])]); await Promise.all([p1, p2]);
        return [ICD.dict && ICD.dict.list.length, ICD.dict && ICD.dict.files[0].name, ICD.busy]; }, icdF);
      is('ICD 를 읽는 중에 다른 파일을 넣으면 이어서 읽음 (나중 파일이 사전)', q, [3012, 'icd_tables.xls', false]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
