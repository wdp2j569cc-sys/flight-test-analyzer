'use strict';
/* 회귀 사례 90 (0.90.2, 접근성 · 극단 자료 점검 — docs/reviews/2026-12-a11y.md)
 *  확인: 사건 이름 색 대비 4.5:1 · 그래프 이름(role · aria-label) · 품질 '그래프' 단추 이름 구별,
 *        사건 20개 몰림 · 같은 값 선 4개 · 긴 신호 이름 · 좁은 화면(390 px)에서 글자 겹침 · 잘림 없음. */
module.exports = {
  id: '90', title: '90 접근성 · 극단 자료',
  async run(T) {
    const { URL, is, browser } = T;
    const open = async W => {
      const pg = await browser.newPage({ viewport: { width: W, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss());
      await pg.route('https://server.arcgisonline.com/**', r => r.abort()); await pg.goto(URL);
      await pg.evaluate(() => { localStorage.clear(); VAULT._testClear(); $('#btnSample').click(); });
      await pg.waitForFunction(() => S.files.length === 2 && S.files.every(F => F.headers && F.headers.length), null, { timeout: 60000 });
      await pg.evaluate(() => runAnalysis()); return { pg, pe };
    };
    // 자료 경계(stackPlot 입력)로 극단 자료를 넣는 도움 함수 — 페이지 안에 정의
    const HELP = () => {
      window.__w = ms => new Promise(r => setTimeout(r, ms));
      window.__mk = W => { const d = document.createElement('div'); d.style.width = W + 'px'; document.body.appendChild(d); return d; };
      window.__ser = (key, name, k, extra = {}) => { const T = Float64Array.from({ length: 600 }, (_, i) => S.t0 + i);
        return Object.assign({ key, name, unit: 'm', T, Y: Float64Array.from(T, (t, i) => Math.sin(i / 50 + k) * 10 + k * 3), panel: 1, axis: 'L1' }, extra); };
      window.__box = (d, nm) => [...d.querySelectorAll('g.annotation')].map(g => { const a = d.layout.annotations[+g.getAttribute('data-index')];
        return a && (a.name === nm || String(a.name).startsWith(nm + ':')) ? g.getBoundingClientRect() : null; }).filter(Boolean);
      window.__ov = B => { let n = 0; for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], c = B[j];
        if (Math.min(a.right, c.right) - Math.max(a.left, c.left) > 1 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 1) n++; } return n; };
    };
    { const { pg, pe } = await open(1400); await pg.evaluate(HELP);
      const a = await pg.evaluate(async () => {
        const L = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
        document.documentElement.dataset.theme = 'light'; const C = EVC(), cr = Object.fromEntries(Object.entries(C).map(([k, h]) => [k, +((1.05) / (L(h) + 0.05)).toFixed(2)]));
        showTab('ts'); renderTs(); await __w(800); showTab('evt'); renderEvt(); await __w(800); showTab('ov'); await __w(800);
        const aria = ['tsPlot', 'evtTs', 'ovAlt'].map(id => { const d = $('#' + id); return [d.getAttribute('role'), (d.getAttribute('aria-label') || '').length > 5]; });
        showTab('info'); renderQuality(); return { cr, aria };
      });
      is('사건 이름 색(라이트) 모두 흰 바탕 대비 4.5:1 이상', Object.entries(a.cr).filter(([, v]) => v < 4.5), []);
      is('그래프 3개(시간 · 이착륙 · 개요 고도)에 role=figure · 이름(aria-label)', a.aria, [['figure', true], ['figure', true], ['figure', true]]);
      const q = await pg.evaluate(() => { const t = document.createElement('div'); document.body.appendChild(t);
        S.quality.rows.push({ item: 'GNSS', sig: '나쁜 구간 A', value: '', status: '주의', note: '', go: { t0: S.t0 + 10, t1: S.t0 + 20, keys: [] } },
          { item: 'GNSS', sig: '나쁜 구간 B', value: '', status: '주의', note: '', go: { t0: S.t0 + 50, t1: S.t0 + 60, keys: [] } });
        renderQuality(); const B = [...$$('#qualityBox [data-tsgo]')].map(b => b.getAttribute('aria-label') || ''); S.quality.rows.splice(-2); renderQuality(); return B; });
      is('품질 그래프 단추 이름(aria-label)이 구간마다 다름', [q.length >= 2, new Set(q).size === q.length, q.every(s => /그래프/.test(s))], [true, true, true]);
      const b = await pg.evaluate(async () => {
        const o = {}; let d = __mk(900);
        const EV = Array.from({ length: 20 }, (_, k) => ({ t: S.t0 + 100 + k * 3, label: k % 3 ? `시험점 ${k + 1}` : `정상상태 시험점 ${k + 1} (고도 3,000 m)`, color: '#0a64d6' }));
        stackPlot(d, [__ser('a', 'A', 0), __ser('b', 'B', 1)], { events: EV }); await __w(700);
        o.ev = [__ov(__box(d, 'evLab')), d.layout.annotations.filter(x => x.name === 'evMore').length, __box(d, 'evLab').length];
        await Plotly.relayout(d, { 'xaxis.range': [tx(S.t0 + 95), tx(S.t0 + 125)] }); await __w(900);
        o.evZoom = [__ov(__box(d, 'evLab')), __box(d, 'evLab').length];
        d = __mk(900); const Z = new Float64Array(600); stackPlot(d, ['w1', 'w2', 'w3', 'w4'].map((k, i) => __ser(k, 'WOW ' + i, i, { Y: Z })), { events: [] }); await __w(600);
        o.same = __ov(__box(d, 'endLab'));
        d = __mk(900); const long = '좌측 엔진 1번 고압 압축기 출구 온도 (T3, 계통 B 필터 적용 후, 0.5 s 이동평균, 보정 계수 2026년 12월 판)';
        stackPlot(d, [__ser('l1', long, 0), __ser('l2', 'ENG1_N1_PCT_FILTERED_SMOOTHED', 1)], { events: [] }); await __w(600);
        o.long = (d.layout.annotations.find(x => x.name === 'endLab:l1') || {}).hovertext === long;
        return o;
      });
      is('사건 20개(3 s 간격): 이름표 겹침 0 · 못 넣은 이름은 "생략" 안내 하나', [b.ev[0], b.ev[1]], [0, 1]);
      is('확대(30 s)하면 이름표가 더 나옴 · 겹침 0', [b.evZoom[0], b.evZoom[1] > b.ev[2]], [0, true]);
      is('값이 같은 선 4개의 선 끝 이름 겹침 0', b.same, 0);
      is('잘린 긴 신호 이름은 마우스를 올리면 전체 이름', b.long, true);
      is('페이지 오류 없음', pe, []);
      await pg.close(); }
    { const { pg, pe } = await open(390); await pg.evaluate(HELP);
      const n = await pg.evaluate(async () => {
        const d = __mk(370), long = '좌측 엔진 1번 고압 압축기 출구 온도 (T3, 계통 B 필터 적용 후)';
        stackPlot(d, [__ser('a', long, 0), __ser('b', 'ENG1_N1_PCT', 1)], { events: [], marks: [{ t: S.t0 + 300, key: 'a', st: 'bad', text: '✖ 접지 강하율: 측정 3.12 m/s · 기준 주의 > 1.83 · 부적합 > 2.13 · 부적합' }] }); await __w(700);
        const r = d.getBoundingClientRect(), M = __box(d, 'vdMark');
        return [d._fullLayout._size.w / r.width >= 0.45, M.length, M.every(x => x.left >= r.left - 1 && x.right <= r.right + 1)];
      });
      is('좁은 화면(370 px 그래프): 그림 폭 45% 이상 · 판정 지점 이름표가 그래프 안', n, [true, 1, true]);
      is('페이지 오류 없음 (좁은 화면)', pe, []);
      await pg.close(); }
  }
};
