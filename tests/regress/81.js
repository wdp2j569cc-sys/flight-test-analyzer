'use strict';
/* 회귀 사례 81 (v0.79.1, §29 안 8 · 0.92.7 분석 설정 따로 한 화면): 묶음을 관련 무리로 · 위 오른쪽 단추 · S 키 · 설정 찾기 칸. 실행기: tests/run.js */
module.exports = {
  id: '81', title: '81 분석 설정 화면 (무리 5개 · 단추 · S 키) · 설정 찾기 칸 (이름 · 키 · 설명으로 찾기, 비우면 찾기 전 펼침 상태)',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, wait = ms => new Promise(res => setTimeout(res, ms));
      showTab('ov'); await wait(50);
      const G = () => [...$$('#cfgBox .cfgGrp')], key = e => new KeyboardEvent('keydown', { key: e, bubbles: true });
      o.nav = [!!$('#tab-map #cfgBox'), $('#cfgBox').closest('section.tab').id, $('#tabs [data-tab=cfg]').disabled];
      $('#btnCfg').click(); await wait(50); o.btn = [curTab, $('#btnCfg').classList.contains('on'), $('#tab-cfg').classList.contains('on')];
      $('#btnCfg').click(); await wait(50); o.btn.push(curTab, $('#btnCfg').classList.contains('on'));
      document.body.dispatchEvent(key('s')); await wait(50); o.btn.push(curTab);
      const D = () => [...$$('#cfgBox details.fs')], names = () => D().map(d => d.dataset.fs);
      o.order = [G().map(g => g.dataset.grp), G().map(g => g.querySelectorAll('details.fs').length), names().slice(0, 4), D().length];
      const open0 = D().map(d => d.open), ls0 = JSON.stringify(loadLS('fta.fsOpen', {}));
      const find = async q => { const i = $('#cfgFind'); i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(80); };
      const shown = () => D().filter(d => !d.hidden);
      await find('강하율');
      o.sink = [shown().map(d => d.dataset.fs).includes('착륙 판정'), shown().every(d => d.open), shown().length < D().length, $$('#cfgBox .cfgHit').length > 0, G().filter(g => !g.hidden).length < G().length, $('#cfgFindN').textContent];
      await find('HDOP');            // 칸 이름 · 설정 키 (gnssMaxHdop)
      o.hdop = shown().map(d => d.dataset.fs);
      await find('fuelRho15');       // 설정 키로
      o.key = shown().map(d => d.dataset.fs);
      await find('없는설정zz');
      o.none = [shown().length, $('#cfgFindN').textContent];
      await find('');
      o.back = [shown().length === D().length, JSON.stringify(D().map(d => d.open)) === JSON.stringify(open0), G().some(g => g.hidden), $$('#cfgBox .cfgHit').length, $('#cfgFindN').textContent];
      await wait(100);
      o.ls = JSON.stringify(loadLS('fta.fsOpen', {})) === ls0 || Object.entries(loadLS('fta.fsOpen', {})).every(([k, v]) => v === open0[names().indexOf(k)]);
      return o;
    });
    is('분석 설정은 자료 탭 밖 따로 한 화면 (#tab-cfg), 파일 없어도 열림', r.nav, [false, 'tab-cfg', false]);
    is('위 오른쪽 [분석 설정] 단추: 열기(단추 눌림) → 다시 누르면 보던 탭(개요) → S 키로 다시 열기', r.btn, ['cfg', true, true, 'ov', false, 'cfg']);
    is('무리 5개 (관련 묶음끼리) · 무리별 묶음 수 · 첫 무리 = 기체 · 기준 세트 · 합격 기준, 모두 18', r.order,
      [['기체 · 판정 기준', '활주로 · 바람', '이착륙 판정', '자료 처리 · 계산', '화면 · 보안'], [3, 2, 4, 6, 3],
        ['기체 프로파일', '기준 세트 · 기체 제원', '합격 기준 (판정 요약)', '활주로'], 18]);
    is("'강하율' → 착륙 판정 포함 · 맞는 묶음만 펼쳐 보임 · 맞는 칸 칠함 · 맞는 것 없는 무리 숨김 · 묶음 수 글", r.sink.slice(0, 5), [true, true, true, true, true]);
    is("'HDOP' → 결과 불확도 묶음 (GNSS 품질 칸)", r.hdop, ['결과 불확도 (센서 정확도, 1σ)']);
    is("설정 키 'fuelRho15' → 연료 소모 묶음", r.key, ['연료 소모 (JP-8)']);
    is('맞는 것 없음 → 묶음 0 · 안내', r.none, [0, '맞는 설정 없음']);
    is('비우면 모두 보이고 찾기 전 펼침 상태 · 칠함 없음 · 무리 모두 보임', r.back, [true, true, false, 0, '']);
    is('찾는 동안 펼친 것은 펼침 기억(fta.fsOpen)에 남지 않음', r.ls, true);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
