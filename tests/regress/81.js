'use strict';
/* 회귀 사례 81 (v0.79.1, §29 안 8): 분석 설정 묶음 순서 (자주 쓰는 것 위 · 고급 아래) · 설정 찾기 칸. 실행기: tests/run.js */
module.exports = {
  id: '81', title: '81 설정 묶음 순서 · 설정 찾기 칸 (이름 · 키 · 설명으로 찾기, 비우면 찾기 전 펼침 상태)',
  async run(T) {
    const { URL, is, browser } = T;
    const pg = await browser.newPage({ viewport: { width: 1500, height: 1000 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
    await pg.goto(URL);
    const r = await pg.evaluate(async () => {
      (localStorage.clear(), VAULT._testClear()); const o = {}, wait = ms => new Promise(res => setTimeout(res, ms));
      showTab('map'); await wait(100);
      const D = () => [...$$('#cfgBox details.fs')], names = () => D().map(d => d.dataset.fs);
      const head = $('#cfgAdvHead'), adv = D().filter(d => head.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING).map(d => d.dataset.fs);
      o.order = [names().slice(0, 4), adv[0], adv.includes('보안 · 잠금'), adv.includes('활주로'), D().length];
      const open0 = D().map(d => d.open), ls0 = JSON.stringify(loadLS('fta.fsOpen', {}));
      const find = async q => { const i = $('#cfgFind'); i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(80); };
      const shown = () => D().filter(d => !d.hidden);
      await find('강하율');
      o.sink = [shown().map(d => d.dataset.fs).includes('착륙 판정'), shown().every(d => d.open), shown().length < D().length, $$('#cfgBox .cfgHit').length > 0, head.hidden, $('#cfgFindN').textContent];
      await find('HDOP');            // 칸 이름 · 설정 키 (gnssMaxHdop)
      o.hdop = shown().map(d => d.dataset.fs);
      await find('fuelRho15');       // 설정 키로
      o.key = shown().map(d => d.dataset.fs);
      await find('없는설정zz');
      o.none = [shown().length, $('#cfgFindN').textContent];
      await find('');
      o.back = [shown().length === D().length, JSON.stringify(D().map(d => d.open)) === JSON.stringify(open0), head.hidden, $$('#cfgBox .cfgHit').length, $('#cfgFindN').textContent];
      await wait(100);
      o.ls = JSON.stringify(loadLS('fta.fsOpen', {})) === ls0 || Object.entries(loadLS('fta.fsOpen', {})).every(([k, v]) => v === open0[names().indexOf(k)]);
      return o;
    });
    is('묶음 순서: 기체 프로파일 · 활주로 · 이륙 판정 · 착륙 판정 먼저, 고급 머리 뒤 = 이륙 포기 · 복행 … 보안 · 잠금, 모두 17', r.order,
      [['기체 프로파일', '활주로', '이륙 판정', '착륙 판정'], '이륙 포기 · 복행', true, false, 17]);
    is("'강하율' → 착륙 판정 포함 · 맞는 묶음만 펼쳐 보임 · 맞는 칸 칠함 · 고급 머리 숨김 · 묶음 수 글", r.sink.slice(0, 5), [true, true, true, true, true]);
    is("'HDOP' → 결과 불확도 묶음 (GNSS 품질 칸)", r.hdop, ['결과 불확도 (센서 정확도, 1σ)']);
    is("설정 키 'fuelRho15' → 연료 소모 묶음", r.key, ['연료 소모 (JP-8)']);
    is('맞는 것 없음 → 묶음 0 · 안내', r.none, [0, '맞는 설정 없음']);
    is('비우면 모두 보이고 찾기 전 펼침 상태 · 칠함 없음 · 고급 머리 보임', r.back, [true, true, false, 0, '']);
    is('찾는 동안 펼친 것은 펼침 기억(fta.fsOpen)에 남지 않음', r.ls, true);
    is('페이지 오류 없음', pe, []);
    await pg.close();
  },
};
