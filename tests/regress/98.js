'use strict';
/* 회귀 사례 98 (0.92.3, 사용자: 파일 128개 · 573.5 MB · ICD 30,597개를 올리니 렉):
 *  열이 많으면(대표 파일 열 합계 > MAP_LITE) 열 지정 선택 상자에 모든 열을 넣지 않고 '열 찾기…' 로 검색 칸을 엶.
 *  파일 8개 × 241열 (+ f0 과 같은 열 구성 2개 → 묶음 하나로 이어 붙임). 묶음 계산은 파일 목록이 바뀔 때만 다시. */
module.exports = {
  id: '98', title: '98 열이 많은 자료: 열 찾기 칸 · 묶음 한 번 계산 · 추가 신호 목록 앞부분만',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, wait = ms => new Promise(res => setTimeout(res, ms));
      const mk = (f, t0, nm) => { const head = ['TIME_UTC', ...Array.from({ length: 240 }, (_, c) => `MSG${f}_PARAM_${c}_VAL`)], rows = [head.join(',')];
        for (let i = 0; i < 40; i++) { const t = t0 + i; rows.push([`10:${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`, ...head.slice(1).map((_, c) => (c + i) % 50)].join(',')); }
        return new File([rows.join('\n') + '\n'], nm || `f${f}.csv`); };
      const files = Array.from({ length: 8 }, (_, f) => mk(f, 0)).concat([mk(0, 40, 'f0b.csv'), mk(0, 80, 'f0c.csv')]);
      S.files = []; await loadFiles(files); renderMapping();
      const fi = n => S.files.findIndex(F => F.name === n), F0 = S.files[fi('f0.csv')];
      o.grp = [S.files.filter(isRep).length, members(F0).length, groupName(F0), members(S.files[fi('f0c.csv')])[0] === F0];
      const opts = [...document.querySelectorAll('#mapTable select[data-map]')].map(s => s.options.length);
      o.lite = [mapLite(), Math.max(...opts) <= 3, document.querySelectorAll('#mapTable option').length < 1000, /열 찾기 \(1,928개 중\)/.test($('#mapTable [data-map="eas"]').innerHTML)];
      // 열 지정: 열 찾기 → 검색 → 고르기
      const pick = (sel, v) => { sel.value = v; sel.dispatchEvent(new Event('change', { bubbles: true })); };
      const pv = sel => [...sel.options].find(x => x.value.startsWith('__pick')).value;
      let sel = $('#mapTable [data-map="eas"]'); const before = S.map.eas || '';
      pick(sel, pv(sel));
      const P = $('#colPick'), inp = P && P.querySelector('input');
      o.open = [!!P, document.activeElement === inp, (S.map.eas || '') === before, sel.value === before, /1,928개 중 앞 60개/.test(P.innerText)];
      inp.value = 'msg3 param_17_'; inp.dispatchEvent(new Event('input'));
      o.find = [P.querySelectorAll('button[data-i]').length, P.querySelector('button[data-i]').textContent.trim(), P.querySelector('[data-n]').textContent];
      P.querySelector('button[data-i]').click(); await wait(50);
      const want = ref(fi('f3.csv'), 'MSG3_PARAM_17_VAL');
      o.chose = [!$('#colPick'), S.map.eas === want, S.guess.eas && S.guess.eas.conf, $('#mapTable [data-map="eas"]').value === want];
      // Esc: 그대로
      sel = $('#mapTable [data-map="eas"]'); pick(sel, pv(sel));
      $('#colPick input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      o.esc = [!$('#colPick'), S.map.eas === want, sel.value === want];
      // 항목별 시간 열: 그 파일 열만 · Enter 로 첫 열
      sel = $('#mapTable [data-tmap="eas"]'); pick(sel, pv(sel));
      const P2 = $('#colPick'); o.tm = [/241개/.test(P2.innerText), [...P2.querySelectorAll('button[data-i]')].every(b => /^(MSG3_|TIME_UTC)/.test(b.textContent.trim()))];
      P2.querySelector('input').value = 'time_utc'; P2.querySelector('input').dispatchEvent(new Event('input'));
      P2.querySelector('input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await wait(50);
      readMapping(); o.tm.push(S.tmap.eas === ref(fi('f3.csv'), 'TIME_UTC'));
      // 파일 표 기본 시간 열 (값 = 열 이름)
      sel = $(`[data-ftime="${fi('f5.csv')}"]`); o.ft = [sel.options.length <= 3];
      pick(sel, pv(sel));
      const P3 = $('#colPick'); P3.querySelector('input').value = 'param_9_'; P3.querySelector('input').dispatchEvent(new Event('input'));
      P3.querySelector('button[data-i]').click(); await wait(50);
      o.ft.push(S.files[fi('f5.csv')].tcol);
      // 바깥 누르면 닫힘
      sel = $('#mapTable [data-map="aoa"]'); pick(sel, pv(sel));
      document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); o.out = !$('#colPick');
      // 추가 신호 목록: 앞 400개만, 찾기 칸으로 좁힘
      o.ex = [$$('#extraList label').length, /앞 400개만 보입니다\. 나머지 [\d,]+개/.test($('#extraList').innerText)];
      $('#extraFilter').value = 'msg6_param_2'; renderExtraList(); o.ex.push($$('#extraList label').length, /앞 400개/.test($('#extraList').innerText));
      // 파일 목록이 바뀌면 묶음 다시
      S.files = S.files.filter(F => F.name !== 'f0c.csv'); o.grp2 = [members(F0).length, isRep(F0)];
      return o;
    });
    is('묶음: 대표 8개, f0 + f0b + f0c 이어 붙임', r.grp, [8, 3, 'f0.csv 외 2개(이어 붙임)', true]);
    is('열이 많으면 선택 상자는 (없음) · 지금 열 · 열 찾기만', r.lite, [true, true, true, true]);
    is('열 찾기 칸 열림, 고르기 전 값 그대로', r.open, [true, true, true, true, true]);
    is('낱말 여러 개로 찾기', r.find, [1, 'f3.csv: MSG3_PARAM_17_VAL', '1개']);
    is('고르면 직접 지정으로 들어감', r.chose, [true, true, '직접', true]);
    is('Esc 는 바꾸지 않음', r.esc, [true, true, true]);
    is('시간 열은 그 파일 열만 · Enter 로 첫 열', r.tm, [true, true, true]);
    is('파일 표 기본 시간 열도 찾기', r.ft, [true, 'MSG5_PARAM_9_VAL']);
    is('바깥 누르면 닫힘', r.out, true);
    is('추가 신호 목록 앞 400개 · 찾기로 좁힘', r.ex, [400, true, 51, false]);
    is('파일을 빼면 묶음 다시 계산', r.grp2, [2, true]);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  }
};
