'use strict';
/* 회귀 사례 65 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '65', title: "65 v0.46: 운용성 — 작업 순서 표시줄 · 판정 거르기 · 사이드바 상태 표시 · 시험 판정 카드",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        const flow = () => $$('#flow .fstep').map(b => (b.classList.contains('ok') ? 'ok' : b.classList.contains('cur') ? 'cur' : '-') + (b.getAttribute('aria-disabled') ? 'x' : ''));
        o.f0 = flow();
        $('#btnSample').click(); await new Promise(res => { const w = () => S.files.length === 2 && !S.busy ? res() : setTimeout(w, 50); w(); });
        o.f1 = flow();
        // 3단계 '분석' 누르면 분석
        $('#flow [data-flow="run"]').click(); await new Promise(res => { const w = () => S.ev && !S.busy ? res() : setTimeout(w, 50); w(); }); await sleep(300);
        o.f2 = [flow(), curTab, /확인 필요 \d/.test($('#flow [data-flow="res"]').textContent)];
        const n = verdictCount(verdictRows()), k = n.bad + n.hold + n.warn;
        o.badge = [$('#tabs [data-tab="ov"] .nb').textContent, $('#tabs [data-tab="ov"] .nb').className, String(k), 'nb nb-' + verdictOverall(n)];
        o.kpi = [$('#ovKpis > div').querySelector('span').textContent, $('#ovKpis > div b').textContent === VD_ST[verdictOverall(n)][0]];
        const vis = () => $$('#vdTable tr.vdr').filter(tr => getComputedStyle(tr).display !== 'none').map(tr => tr.dataset.st);
        const all = vis().length;
        // v0.76: 거른 뒤에도 구분(이륙 #1 …)마다 보이는 첫 줄에 이름 하나씩
        const labs = () => { const V = $$('#vdTable tr.vdr').filter(tr => getComputedStyle(tr).display !== 'none'); const shown = V.map(tr => tr.querySelector('.vdev')).filter(e => e && getComputedStyle(e).display !== 'none').map(e => e.textContent); return [shown.length, new Set(V.map(tr => tr.querySelector('.vdev').textContent)).size, shown.length === new Set(shown).size]; };
        o.labs = labs();
        $('#ovVerdict [data-vdf="issue"]').click(); const iss = vis();
        $('#ovVerdict [data-vdf="ok"]').click(); const ok = vis();
        $('#ovVerdict [data-vdf="ok"]').click(); const back = vis().length;          // 같은 단추 다시 = 전체
        $('#ovVerdict [data-vdf="all"]').click(); const every = vis().length;
        $('#ovVerdict [data-vdf="issue"]').click(); renderVerdict(); const kept = [$('#vdTable').dataset.f, $('#ovVerdict [data-vdf="issue"]').classList.contains('on')];
        const J = n.ok + n.warn + n.bad + n.hold;      // v0.76: 처음 = 판정 있음 (기준 없음이 섞여 있으면)
        o.filt = [all === (n.na && J ? J : J + n.na) && every === J + n.na, iss.length === k && iss.every(s => ['bad', 'hold', 'warn'].includes(s)), ok.length === n.ok && ok.every(s => s === 'ok'), back === all, kept];
        // 보고서용 판정 표는 거르지 않음 (단추 없음)
        o.rep = [/data-vdf/.test(verdictHtml(verdictRows(), { report: true })), /data-f=/.test(verdictHtml(verdictRows(), { report: true }))];
        // 시험 판정 카드 → 판정 요약 / 5단계 보고서
        showTab('ts'); $('#ovKpis .vk') && showTab('ov'); $('#ovKpis .vk').click(); o.card = curTab; o.cardF = [$('#vdTable').dataset.f, k ? 'issue' : $('#vdTable').dataset.def];
        window.open = () => null;   // 팝업 막힘 → 알림만
        $('#flow [data-flow="rep"]').click(); await sleep(100); o.f3 = flow();
        return o; });
      is('작업 순서: 처음 = 1단계만 할 수 있음', r.f0, ['cur', '-x', '-x', '-x', '-x']);
      is('파일 연 뒤: 열기 ✓ · 열 지정 자동 ✓ · 다음 = 분석', r.f1, ['ok', 'ok', 'cur', '-x', '-x']);
      is('분석 단계 누르면 분석 → 개요 · 결과 확인 ✓ · 다음 = 보고서 · 확인 필요 개수', r.f2, [['ok', 'ok', 'ok', 'ok', 'cur'], 'ov', true]);
      is('사이드바 개요 표시 = 확인 필요 개수 · 색 = 종합 판정', [r.badge[0], r.badge[1]], [r.badge[2] === '0' ? '✓' : r.badge[2], r.badge[3]]);
      is('개요 첫 카드 = 시험 판정', r.kpi, ['시험 판정', true]);
      is('판정 거르기: 처음 = 판정 있음 · 확인 필요만 · 적합만 · 다시 누르면 처음 · 전체 · 다시 그려도 유지', r.filt, [true, true, true, true, ['issue', true]]);
      is('보고서 판정 표에는 거르기 단추 없음', r.rep, [false, false]);
      is('판정 거른 뒤 구분마다 보이는 첫 줄에 이름 하나', [r.labs[0] === r.labs[1], r.labs[2]], [true, true]);
      is('시험 판정 카드 → 개요 판정', r.card, 'ov');
      is('시험 판정 카드 → 판정 표는 확인할 줄만 (없으면 처음 보기)', r.cardF[0], r.cardF[1]);
      is('보고서 만들면 5단계 ✓', r.f3, ['ok', 'ok', 'ok', 'ok', 'ok']);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
