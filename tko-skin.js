'use strict';
/* 이륙거리 판정(TakeoffLearn) 화면을 분석기 모양으로 (0.98.2, 사용자 요청: 글씨 · 크기 · 배치가 분석기와 달라 보임).
 *   TakeoffLearn 묶음 파일과 엔진은 고치지 않고, 이 글자 모양(CSS)을 화면 위에 덮어씀:
 *   - 단일 HTML (srcdoc): 문서를 열기 전에 <head> 끝에 넣음 (처음 열 때 깜빡임 없음)
 *   - 언제나: 받기 코드 'fta-tko-skin' 메시지로 보냄 (개발판 파일 열기 · 다크/라이트 바꿀 때)
 *   크기 기준 = style.css: 바탕 글씨 13px, 표 · 입력 · 안내 12px, 카드 제목 13px 굵게, 단추 5px 12px · 모서리 7px, 카드 모서리 12px.
 *   TakeoffLearn 왼쪽 메뉴는 분석 도구 탭처럼 위쪽 띠(seg)로. TakeoffLearn 자체 글씨 크기 설정(작게 · 보통 · 크게)은 그대로 비율로 적용됨. */
const TKO_SKIN = [
  // 색: 분석기 style.css 의 라이트 · 다크 값 (TakeoffLearn 변수 이름에 맞춤)
  ':root{--bg:#f5f5f7;--side:#f5f5f7;--card:#fff;--line:rgba(0,0,0,.14);--line1:rgba(0,0,0,.08);--tile:#f5f5f7;--track:rgba(118,118,128,.12);--text:#1d1d1f;--sub:#5f5f64;',
  '--blue:#0066cc;--accent:#0066cc;--bluetx:#0055b3;--green:#1a6e2f;--greenbg:#1e8038;--red:#d70015;--redbg:#ffd6d6;--orange:#b25000;--amberbg:#fff4d6;--ambertx:#7a4a00;',
  '--field:#fff;--sel:rgba(0,122,255,.14);--btn:linear-gradient(#ffffff,#f6f6f6);--segon:#fff;--shadow:0 1px 2px rgba(0,0,0,.05),0 1px 8px rgba(0,0,0,.04)}',
  'html.fta-dark{color-scheme:dark;--bg:#1c1c1e;--side:#1c1c1e;--card:#262628;--line:rgba(255,255,255,.16);--line1:rgba(255,255,255,.08);--tile:#2c2c2e;--track:rgba(118,118,128,.24);',
  '--text:#e8e8ed;--sub:#98989f;--blue:#0a84ff;--accent:#0b6bcb;--bluetx:#409cff;--green:#30d158;--greenbg:#1e7a37;--red:#ff5c52;--redbg:#4a2020;--orange:#ff9f0a;',
  '--amberbg:#3f3415;--ambertx:#fdd663;--field:#1f1f21;--sel:rgba(10,132,255,.24);--btn:linear-gradient(#3a3a3c,#323234);--segon:#636366;--shadow:0 1px 2px rgba(0,0,0,.4)}',
  // 바탕 글씨 · 배치: 왼쪽 메뉴 → 위쪽 띠
  'body{font:13px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Apple SD Gothic Neo","Malgun Gothic","Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}',
  '.app{flex-direction:column}main{padding:0 0 24px}',
  'nav{width:auto;align-self:flex-start;display:flex;flex-wrap:wrap;align-items:center;gap:2px;background:var(--track);border-radius:7px;padding:2px;margin:0 0 14px}',
  'nav h1{display:none}nav .ver{margin:0 8px;font-size:11px;white-space:nowrap}',
  'nav button,.seg button{width:auto;display:inline-block;margin:0;font-size:12px;padding:3px 9px;min-height:0;border-radius:7px;color:var(--text)}',
  'nav button.on,.seg button.on{background:var(--segon);color:var(--text);font-weight:500;box-shadow:0 1px 3px rgba(0,0,0,.12),0 0 0 .5px rgba(0,0,0,.04)}',
  '.seg{background:var(--track);border-radius:7px;padding:2px;gap:2px}',
  // 제목 · 카드
  '.head{margin-bottom:10px;gap:8px}.head h2{font-size:16px;font-weight:700}.head p{font-size:12px}',
  '.card{border:1px solid var(--line1);border-radius:12px;padding:14px 16px;box-shadow:var(--shadow)}',
  '.card h3{font-size:13px;font-weight:700;color:var(--text);margin:0 0 10px}',
  '.grid2{grid-template-columns:minmax(280px,340px) 1fr}.grid2r{grid-template-columns:minmax(0,1fr) minmax(300px,440px)}',
  // 입력 · 단추
  '.row{padding:4px 0;gap:8px;border-bottom-color:var(--line1)}.row .u{width:40px;font-size:12px}',
  '.row input[type=text],.row input:not([type]),input.num,select.sel{font-size:12px;padding:4px 8px;min-height:0;border:1px solid var(--line);border-radius:7px;background:var(--field);color:var(--text)}',
  '.row input[type=text],.row input:not([type]){width:96px}input.num{width:90px}.row input.wide{width:260px}.row input.mid{width:160px}',
  'input:focus,select.sel:focus{outline:none;border-color:var(--blue);box-shadow:0 0 0 3px rgba(0,122,255,.25)}',
  '.btn{font-size:13px;padding:5px 12px;min-height:0;border-radius:7px;border:1px solid transparent;box-shadow:0 1px 1px rgba(0,0,0,.12)}',
  '.btn.primary{background:var(--accent);font-weight:normal}.btn.plain,.btn.danger{background:var(--btn);border-color:var(--line)}',
  '.switch{font-size:12px;padding:3px 10px;min-width:48px;min-height:0;border-radius:12px}',
  '.toolbar{gap:6px}',
  // 결과 · 안내
  '.band{font-size:16px;padding:6px 12px;border-radius:7px;margin-bottom:10px}',
  '.big{gap:14px}.big div{min-width:120px}.big b{font-size:21px;font-weight:650;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.big span{font-size:12px}',
  '.bar{height:14px;border-radius:4px;margin:10px 0 4px;border-color:var(--line1)}',
  '.kv{grid-template-columns:110px 1fr;gap:4px 12px;font-size:13px}',
  '.hint,.err,.small{font-size:12px}.msg,pre.sum,.toast{font-size:12px}',
  '.warn,.notice{font-size:12px;border-radius:7px;padding:6px 10px}',
  // 표
  '.tblwrap{border-color:var(--line);border-radius:7px;background:var(--card)}',
  'table.t{font-size:12px;font-variant-numeric:tabular-nums}',
  'table.t th{font-size:12px;font-weight:600;color:var(--sub);background:var(--tile);padding:5px 6px;border-bottom-color:var(--line)}',
  'table.t td{border-bottom-color:var(--line1)}table.t input{padding:4px 6px;width:70px;color:var(--text)}table.t input.w{width:96px}',
  'table.t td.note{font-size:12px}table.t input:focus{background:var(--field)}table.t tr.sel td{background:var(--sel)}',
  'textarea{font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;background:var(--field);color:var(--text);border:1px solid var(--line);border-radius:7px}',
  // 그림 (SVG 안에 적힌 색 → 테마 색)
  'svg text{fill:var(--text)}svg text[fill="#636366"]{fill:var(--sub)}svg line[stroke="#e5e5ea"]{stroke:var(--line1)}',
  'svg rect[fill="#fff"]{fill:var(--card)}svg circle[stroke="#fff"]{stroke:var(--card)}',
  // 기온 그래프 (viewBox 640): 넓은 카드에서 글씨가 15 px 넘게 커지지 않게 (분석기 그래프 글씨 12~13 px)
  '#plot{display:block;max-width:700px}'
].join('\n');
/** 이륙거리 판정 화면에 모양 · 테마 보내기 (받기 코드 'fta-tko-skin') */
function tkoSkinSend(f) {
  try { f.contentWindow.postMessage({ type: 'fta-tko-skin', css: TKO_SKIN, dark: isDark() }, '*'); } catch (e) { console.warn('이륙거리 판정 모양', e); }
}
/** srcdoc 문서에 미리 넣기 (처음 열 때 깜빡임 없음) */
function tkoSkinInto(html) {
  const st = `<style id="fta-skin">${TKO_SKIN}</style>`;
  return html.replace(/<\/head>/i, st + '</head>').replace(/<html\b/i, isDark() ? '<html class="fta-dark"' : '<html');
}
