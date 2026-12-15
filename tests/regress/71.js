'use strict';
/* 회귀 사례 71 (v0.68 tests/run.js 에서 사례별로 떼어 냄 — 내용 · 기대값 그대로). 실행기: tests/run.js */
module.exports = {
  id: '71', title: "71 v0.61: 활주로 파일 가져오기 · 내보내기 (설정 > 활주로)",
  async run(T) {
    const { URL, is, browser } = T;
    let r;
    {
      const pg = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const pe = []; pg.on('pageerror', e => pe.push(e.message)); pg.on('dialog', d => d.dismiss()); await pg.goto(URL);
      const r = await pg.evaluate(async () => {
        (localStorage.clear(), VAULT._testClear()); const o = {};
        S.cfg.runways = [{ name: '기존', lat1: '35', lon1: '128', lat2: '35.01', lon2: '128', n1: '', n2: '' }]; renderRunwayUI();
        const put = async text => { const dt = new DataTransfer(); dt.items.add(new File([text], 'runways.csv')); const inp = $('#rwyFile'); inp.files = dt.files; inp.dispatchEvent(new Event('change')); await new Promise(res => setTimeout(res, 200)); };
        await put('# 시험 비행장\nname,lat1,lon1,lat2,lon2,n1,n2,elev\n시험장 A,37.0000,127.0000,37.0100,127.0000,36,18,\n시험장 B,36.0000,127.0000,36.0000,127.0120,09L,27R,30.5\n시험장 C,99,127,37,127,,,\n');
        o.list = S.cfg.runways.map(x => `${x.name} ${x.n1}/${x.n2}`); o.msg = /활주로 2개를 넣었습니다 \(새로 2 · 바꿈 0 · 좌표가 틀려 뺀 줄 1\)/.test($('#msg').textContent);
        o.ui = [$$('#rwyList .rwy').length, $('[data-rwy="2:lon2"]').value, $('[data-rwy="2:elev"]').value];
        o.saved = loadLS('fta.cfg', {}).runways.length;
        o.geo = runwaysOf(S.cfg).map(G => [Math.round(G.len), Math.round(G.hdg), G.label]);
        await put('name,lat1,lon1,lat2,lon2,n1,n2,elev\n시험장 A,37.0000,127.0000,37.0200,127.0000,36,18,\n');     // 같은 이름 · 방향 → 바꿈
        o.repl = [S.cfg.runways.length, Math.round(runwaysOf(S.cfg)[1].len), /바꿈 1/.test($('#msg').textContent)];
        await put('x,y\n1,2\n'); o.bad = [$('#msg').className, S.cfg.runways.length];
        { const n = RWY_PRESET.length, names = RWY_PRESET.map(r => rwyGeomOf(r).label);      // 0.84.2: 내장 개수 · 이름은 코드에서 읽음 (§34 안 3)
          $('#rwyPreset').click(); await new Promise(res => setTimeout(res, 100));
          o.pre = [S.cfg.runways.length === 3 + n, JSON.stringify(S.cfg.runways.slice(-n).map(x => `${x.name} ${x.n1}/${x.n2}`)) === JSON.stringify(names), new RegExp(`논산 · 포천 활주로 ${n}개를 넣었습니다 \\(새로 ${n} · 바꿈 0\\)`).test($('#msg').textContent)];
          $('#rwyPreset').click(); await new Promise(res => setTimeout(res, 100));
          o.pre.push(S.cfg.runways.length === 3 + n, new RegExp(`바꿈 ${n}`).test($('#msg').textContent), loadLS('fta.cfg', {}).runways.length === 3 + n); }
        S.cfg.runways = S.cfg.runways.slice(0, 3); renderRunwayUI();
        let csv = ''; const keep = window.download; window.download = (n, t) => { csv = n + '\n' + t; }; $('#rwyExport').click(); window.download = keep;
        o.exp = [csv.split('\n')[0], csv.includes('name,lat1,lon1,lat2,lon2,n1,n2,elev'), runwaysFromText(csv.slice(csv.indexOf('\n') + 1)).list.length];
        return o;
      });
      is('CSV 가져오기: 기존 1 + 새로 2 (위도 99 줄은 뺌) · 알림 · 화면 칸 · 저장', [r.list, r.msg, r.ui, r.saved], [['기존 /', '시험장 A 36/18', '시험장 B 09L/27R'], true, [3, '127.0120', '30.5'], 3]);
      is('넣은 활주로 계산: A 북쪽 1113 m · B 동쪽 1081 m', r.geo, [[1113, 0, '기존 36/18'], [1113, 0, '시험장 A 36/18'], [1081, 90, '시험장 B 09L/27R']]);
      is('같은 이름 · 방향 이름 → 바꿈 (개수 그대로, 길이 2226 m)', r.repl, [3, 2226, true]);
      is('좌표 열 없는 파일 → 오류 알림 · 목록 그대로', r.bad, ['err', 3]);
      is('내장 활주로 단추: 내장 전부 더함 → 다시 누르면 바꿈 (개수 그대로) · 저장 (개수 · 이름은 RWY_PRESET 에서)', r.pre, [true, true, true, true, true, true]);
      is('내보내기 CSV: 파일 이름 · 머리줄 · 다시 읽으면 3개', r.exp, ['runways.csv', true, 3]);
      is('JS 오류 없음', pe, []); await pg.close();
    }

  },
};
