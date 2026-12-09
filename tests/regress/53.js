'use strict';
/* 회귀 사례 53 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '53', title: "53 v0.33: 값 표시 화살표 자동 배치 · 시험 판정 요약(합격 기준·불확도 판정 규칙) · 시험 정보·서명란 · 보고서·발표 자료",
  async run(T) {
    const { makeFlight, b64, URL, is, browser, base } = T;
    let r;
    {
      const base = makeFlight({ extra: true }), csv = base.head + '\n' + base.rows.map(([, r]) => r).join('\n') + '\n';
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async (csv) => { (localStorage.clear(), VAULT._testClear()); await loadFiles([new File([csv], 'v.csv')]); S.cfg.runways = []; cfgToUI(); renderMapping(); await runAnalysis();
        const o = {};
        // ① 화살표: 그림 네 모서리 지점 → 이름표가 칸 안으로
        const div = document.createElement('div'); div.style.cssText = 'width:600px;height:400px;position:fixed;left:0;top:0'; document.body.appendChild(div);
        const x = Array.from({ length: 101 }, (_, i) => i), y = x.map(v => Math.sin(v / 10) * 10);
        await Plotly.newPlot(div, [{ x, y, mode: 'lines' }], { margin: { l: 50, r: 20, t: 20, b: 40 }, xaxis: { range: [0, 100] }, yaxis: { range: [-12, 12] } });
        const xa = div._fullLayout.xaxis, ya = div._fullLayout.yaxis, T = 'TEST 12.34 kt';
        const inside = a => { const b = lblBox(div, a); return !!b && b[0] >= -1 && b[2] <= xa._length + 1 && b[1] >= -1 && b[3] <= ya._length + 1; };
        o.lbl = [[100, 11.5], [0, -11.5], [100, -11.5], [0, 11.5]].map(([px, py]) => { const a = { x: px, y: py, xref: 'x', yref: 'y', text: T, showarrow: true }; Object.assign(a, placeLabel(div, a, [])); return inside(a); });
        { const a1 = { x: 50, y: 0, xref: 'x', yref: 'y', text: 'A 1.00', showarrow: true }; Object.assign(a1, placeLabel(div, a1, []));
          const a2 = { x: 51, y: 0, xref: 'x', yref: 'y', text: 'B 2.00', showarrow: true }; Object.assign(a2, placeLabel(div, a2, [a1]));
          const b1 = lblBox(div, a1), b2 = lblBox(div, a2); o.ov = !(b1[0] < b2[2] && b2[0] < b1[2] && b1[1] < b2[3] && b2[1] < b1[3]); }
        Plotly.purge(div); document.body.removeChild(div);
        // ② 판정: 기준 없음 → 넉넉 → 빡빡 → 불확도 걸침 → 측정값만 비교
        const e = S.ev.TO[0], U = eventUnc(e).rollU, v = e.rollGS, st = () => verdictRows().find(q => q.ev === '이륙 #1' && /지상활주 거리/.test(q.item)).st;
        const set = (k, val) => { const el = document.querySelector(`[data-cfg="${k}"]`); el.value = val; el.dispatchEvent(new Event('change', { bubbles: true })); };
        o.vd = [st()]; set('accToRoll', Math.ceil(v * 2)); o.vd.push(st()); set('accToRoll', Math.floor(v / 2)); o.vd.push(st());
        const mid = +(v + U / 2).toFixed(1); set('accToRoll', mid); o.vd.push(st()); set('accRule', 'simple'); o.vd.push(st()); set('accRule', 'guard');
        o.saved = loadLS('fta.cfg', {}).accToRoll === mid;
        set('accToRoll', Math.floor(v / 2)); await sleep(200);
        o.card = [!!$('#ovVerdictCard'), /부적합/.test($('#ovVerdict').innerText), $$('#vdTable [data-vdgo]').length > 0];
        // ③ 시험 정보 저장 · 분석 기록 · 표 복사
        const ti = document.querySelector('[data-ti="no"]'); ti.value = 'FT-053'; ti.dispatchEvent(new Event('input', { bubbles: true })); await sleep(100);
        o.ti = testInfo().no; const rec = analysisRecord(); o.rec = [rec.testInfo.no, rec.verdict.length > 0];
        const tsv = verdictTsv(verdictRows()); o.tsv = /부적합/.test(tsv) && tsv.split('\n').length > 3;
        // ④ 항목 누름 → 이착륙 탭 그 사건
        showTab('ov'); await sleep(300); $('#vdTable [data-vdgo^="ld"]').click(); await sleep(400);
        o.go = [curTab, $('#evtSel').value];
        showTab('ov'); return o; }, csv);
      is('화살표 자동 배치: 그림 네 모서리 지점의 이름표가 칸 안', r.lbl, [true, true, true, true]);
      is('화살표 자동 배치: 가까운 두 이름표가 겹치지 않음', r.ov, true);
      is('판정: 기준 없음 → 넉넉 → 빡빡 → 불확도 걸침(판정 보류) → 측정값만 비교(적합)', r.vd, ['na', 'ok', 'bad', 'hold', 'ok']);
      is('합격 기준은 바로 저장', r.saved, true);
      is('개요 판정 카드: 종합 부적합 · 항목 링크', r.card, [true, true, true]);
      is('시험 정보 저장 · 분석 기록에 시험 정보·판정 · 표 복사', [r.ti, r.rec, r.tsv], ['FT-053', ['FT-053', true], true]);
      is('판정 항목 누름 → 이착륙 탭 그 착륙', r.go, ['evt', 'ld:0']);
      const [rp] = await Promise.all([pg.context().waitForEvent('page'), pg.evaluate(() => { makeReport(); })]);
      await rp.waitForFunction(() => document.querySelector('h1'), null, { timeout: 60000 });
      const rh = await rp.evaluate(() => { const t = document.body.innerText, h2 = [...document.querySelectorAll('h2')].map(q => q.textContent);
        return [/FT-053/.test(t), !!document.querySelector('.sign'), /승인/.test(t), /부적합/.test(t), h2.findIndex(q => /판정/.test(q)) < h2.findIndex(q => /비행시간/.test(q))]; });
      is('보고서: 시험 정보 · 서명란 · 판정 요약이 앞에', rh, [true, true, true, true, true]); await rp.close();
      is('발표 자료 항목에 판정 요약', await pg.evaluate(() => DECK_ITEMS.some(([k]) => k === 'verdict')), true);
      // v0.33.1: MATLAB 연동 — 분석 기록의 공통 시간축 열 이름표 = CSV 머리줄, 지점 행 번호 = 공통 시간축 번호
      const gx = await pg.evaluate(async () => { const rec = analysisRecord(), G = rec.results.grid; let head = null; const keep = saveBlob;
        window.saveBlob = async (n, b) => { head = (await b.text()).split('\n')[0].replace(/^\uFEFF/, ''); }; exportGrid(); await sleep(300); window.saveBlob = keep;
        return [G.dt === S.grid.dt, Object.keys(G.columns).length === Object.keys(S.grid.v).length && Object.values(G.columns).every(h => head.includes(h)),
          rec.results.takeoffs[0].rollStart.i === S.ev.TO[0].R && rec.results.takeoffs[0].liftoff.i === S.ev.TO[0].L, rec.results.landings[0].touchdown.i === S.ev.LD[0].D && rec.results.landings[0].rollEnd.i === S.ev.LD[0].E]; });
      is('분석 기록: 공통 시간축 dt · 열 이름표 = CSV 머리줄 · 이륙·착륙 지점 행 번호', gx, [true, true, true, true]);
      // v0.34: MATLAB 으로 파일 없이 보내기 — FTA1 자료 꼴, 127.0.0.1 전송(가짜 MATLAB 수신기), 클립보드 글자
      {
        const http = require('http'), zlib = require('zlib');
        const parse = buf => { const hl = buf.readUInt32LE(4), H = JSON.parse(buf.subarray(8, 8 + hl).toString('utf8')), off = Math.ceil((8 + hl) / 8) * 8; return { magic: buf.subarray(0, 4).toString(), H, off, data: buf.subarray(off) }; };
        let got = null, opt = 0;
        const srv = http.createServer((q, s) => { const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Allow-Headers': 'Content-Type', 'Connection': 'close' };
          if (q.method === 'OPTIONS') { opt++; s.writeHead(204, cors); return s.end(); }
          const parts = []; q.on('data', c => parts.push(c)); q.on('end', () => { got = Buffer.concat(parts); s.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); s.end(JSON.stringify({ ok: true, takeoffs: 1, landings: 1 })); }); });
        await new Promise(res => srv.listen(0, '127.0.0.1', res));
        const port = srv.address().port;
        const m = await pg.evaluate(async port => { saveLS('fta.mlPort', port); const pl = mlPayload();
          let s = ''; for (let i = 0; i < pl.length; i += 32768) s += String.fromCharCode.apply(null, pl.subarray(i, i + 32768));
          const ok = await mlSend(), msgOk = [$('#msg').className, /파일은 만들지 않았습니다/.test($('#msg').textContent)];
          const clip = await mlClipText();
          const cols = Object.keys(S.grid.v), gs = Array.from(S.grid.v.gs.subarray(0, 5)), lat = Array.from(S.grid.v.lat.subarray(0, 3));
          return { b64: btoa(s), ok, msgOk, clip, N: S.grid.N, cols, gs, lat, t0: S.grid.t[0], ph: Array.from(S.ev.ph.subarray(0, 3)), nTO: S.ev.TO.length, btn: [$('#btnMlSend').disabled, $('#btnMlCopy').disabled] }; }, port);
        const P = parse(Buffer.from(m.b64, 'base64')), G = P.H.grid;
        const sz = G.columns.reduce((a, c) => a + G.N * (c.dtype === 'f8' ? 8 : 4), 0);
        const col = k => { let o = 0; for (const c of G.columns) { const w = c.dtype === 'f8' ? 8 : 4; if (c.key === k) return [...Array(Math.min(G.N, 5)).keys()].map(i => w === 8 ? P.data.readDoubleLE(o + i * 8) : P.data.readFloatLE(o + i * 4)); o += G.N * w; } };
        is('MATLAB 자료 꼴: FTA1 · 종류 · 행 수 · 열(시각·구간·신호 전부) · 크기 · 8바이트 맞춤 · 기록 포함', [P.magic, P.H.type, G.N === m.N, G.columns.map(c => c.key).join() === ['time_abs_s', 'phase', ...m.cols].join(), P.data.length === sz, P.off % 8, P.H.record.type, P.H.record.results.takeoffs.length === m.nTO],
          ['FTA1', 'fta-matlab', true, true, true, 0, 'flight-test-analysis-record', true]);
        is('MATLAB 자료 값: 시각 f8 · 구간 번호 · GS f4 · 위도 f8 그대로', [col('time_abs_s')[0] === m.t0, col('phase').slice(0, 3).join() === m.ph.join(), col('gs').every((v, i) => Math.abs(v - m.gs[i]) <= Math.abs(m.gs[i]) * 1e-6 + 1e-9), col('lat').slice(0, 3).join() === m.lat.join(), G.columns.find(c => c.key === 'lat').dtype],
          [true, true, true, true, 'f8']);
        is('MATLAB 으로 바로 보내기: 127.0.0.1 로 같은 자료 도착 · 성공 안내 · 버튼 켜짐', [m.ok, got && got.length === Buffer.from(m.b64, 'base64').length && parse(got).data.equals(P.data), m.msgOk, m.btn], [true, true, ['ok', true], [false, false]]);
        const zt = m.clip.match(/^FTA1Z:(\d+):/), zb = zlib.inflateSync(Buffer.from(m.clip.slice(zt[0].length), 'base64'));
        is('MATLAB 용 복사: FTA1Z:크기: + base64(zlib) → 같은 자료', [!!zt, +zt[1] === zb.length, parse(zb).data.equals(P.data)], [true, true, true]);
        await new Promise(res => srv.close(res));
        const off = await pg.evaluate(async () => [await mlSend(), $('#msg').className, /받을 준비가 되어 있지 않습니다/.test($('#msg').textContent)]);
        is('MATLAB 이 기다리지 않을 때: 실패 · 무엇을 먼저 할지 안내', off, [false, 'err', true]);
        await pg.evaluate(() => LS.removeItem('fta.mlPort'));
      }
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
