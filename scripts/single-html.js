'use strict';
/* 단일 HTML 만들기: node scripts/single-html.js [출력 파일]
 * 보안 프로그램이 .js 파일을 막는 PC 를 위해 index.html 이 읽는 스크립트(본체·vendor)를 모두 HTML 안에 넣어
 * 파일 하나(dist/flight-test-analyzer-<버전>.html)로 만든다. 동작은 폴더판과 같다.
 * 스크립트 안의 "<script" "</script" "<!--" 는 HTML 이 태그로 오해하지 않게 \x3C 로 바꾼다 (문자열·정규식 안에서 뜻이 같음). */
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const ver = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const out = path.resolve(process.argv[2] || path.join(ROOT, 'dist', `flight-test-analyzer-${ver}.html`));
const safe = s => s.replace(/<(\/?script|!--)/gi, '\\x3C$1');
let html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), n = 0;
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const p = path.join(ROOT, src);
  if (!p.startsWith(ROOT + path.sep) || !/\.js$/.test(p)) throw new Error('알 수 없는 스크립트: ' + src);
  n++; return `<script>/* ${src} */\n${safe(fs.readFileSync(p, 'utf8'))}\n</script>`;
});
let nCss = 0;
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {         // 스타일 파일도 안에 (v0.53: style.css)
  const p = path.join(ROOT, href);
  if (!p.startsWith(ROOT + path.sep) || !/\.css$/.test(p)) throw new Error('알 수 없는 스타일: ' + href);
  const css = fs.readFileSync(p, 'utf8'); if (/<\/style/i.test(css)) throw new Error('스타일 안에 </style: ' + href);
  nCss++; return `<style>/* ${href} */\n${css}\n</style>`;
});
if (/<script[^>]*\ssrc=/i.test(html)) throw new Error('남은 외부 스크립트가 있습니다');
if (/<link[^>]*rel="stylesheet"/i.test(html)) throw new Error('남은 외부 스타일이 있습니다');
const lic = fs.readdirSync(path.join(ROOT, 'vendor')).filter(f => /LICENSE/i.test(f)).sort()
  .map(f => `==== vendor/${f} ====\n` + fs.readFileSync(path.join(ROOT, 'vendor', f), 'utf8')).join('\n');
const end = html.lastIndexOf('</body>');                 // 마지막 </body> (스크립트 문자열 안의 </body> 말고)
if (end < 0) throw new Error('</body> 없음');
// 0.95.0: 이륙거리 판정 탭의 TakeoffLearn 화면 (한 파일) 을 base64 로 넣음 → tab-tko.js 가 iframe srcdoc 으로 씀. base64 라 태그로 오해될 글자가 없음
const tko = fs.readFileSync(path.join(ROOT, 'vendor', 'takeoff', 'TakeoffLearn_web.html')).toString('base64');
const tkoLic = '==== vendor/takeoff (TakeoffLearn 이륙거리 판정) ====\n엔진 vendor/takeoff/web/takeoff_engine.js 는 고치지 않음 (vendor/takeoff/먼저_읽기.txt)\n';
html = html.slice(0, end) + `<script type="text/plain" id="tkoDoc">${tko}</script>\n<script type="text/plain" id="third-party-licenses">\n${safe(lic + '\n' + tkoLic)}\n</script>\n` + html.slice(end);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`단일 HTML: ${path.relative(process.cwd(), out)} (스크립트 ${n}개 · 스타일 ${nCss}개 포함, ${(html.length / 1048576).toFixed(1)} MB)`);
