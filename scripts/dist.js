#!/usr/bin/env node
'use strict';
/* 배포 파일 만들기 (0.84.2, docs/architecture-review.md §34 안 4)
 *   npm run dist            → dist/flight-test-analyzer-<버전>.html (단일 HTML) + dist/fta-matlab-<버전>.zip (커밋된 matlab/)
 *                           + dist/fta-matlab-html-<버전>.zip (0.85.2: MATLAB 압축 + 단일 HTML 을 .txt 로, 회사 PC 용)
 *   npm run dist -- --prune → 위에 더해, 종류마다 최근 3개만 남기고 오래된 파일을 지움 (지울 목록을 먼저 보여 줌)
 * 커밋하지 않은 코드 · MATLAB 변경이 있으면 멈춤 (압축은 커밋된 내용으로 만들기 때문, 0.84.0 때 옛 파일이 들어갈 뻔함) */
const { execFileSync } = require('child_process'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), DIST = path.join(ROOT, 'dist'), KEEP = 3;
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
const dirty = git('status', '--porcelain').split('\n').filter(l => l.trim() && !/^\?\? dist\//.test(l) && !/^.. dist\//.test(l));
if (dirty.length) { console.error('커밋하지 않은 변경이 있어 멈춥니다. 먼저 커밋하세요:\n' + dirty.map(l => '  ' + l).join('\n')); process.exit(1); }
const ver = require(path.join(ROOT, 'package.json')).version;
fs.mkdirSync(DIST, { recursive: true });
execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'single-html.js')], { cwd: ROOT, stdio: 'inherit' });
const zip = path.join(DIST, `fta-matlab-${ver}.zip`);
if (fs.existsSync(zip)) fs.unlinkSync(zip);
git('archive', '--format=zip', `--prefix=fta-matlab-${ver}/`, '-o', zip, 'HEAD:matlab');
console.log(`MATLAB 압축: dist/${path.basename(zip)} (${(fs.statSync(zip).size / 1048576).toFixed(1)} MB, 커밋 ${git('rev-parse', '--short', 'HEAD').trim()})`);
// 0.85.2 (사용자: 회사에서 .html 파일을 넘길 수 없음): MATLAB 압축 + 단일 HTML 을 .txt 로 바꿔 같은 폴더에 넣은 압축
{
  const html = path.join(DIST, `flight-test-analyzer-${ver}.html`), tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'fta-dist-'));
  const txt = path.join(tmp, `flight-test-analyzer-${ver}.txt`), how = path.join(tmp, 'README_HTML.txt')      /* 영문 이름: git archive 가 한글 파일 이름을 깨뜨림 */, zh = path.join(DIST, `fta-matlab-html-${ver}.zip`);
  fs.copyFileSync(html, txt);
  fs.writeFileSync(how, [`비행시험 분석기 HTML (${ver})`, '', `flight-test-analyzer-${ver}.txt 는 HTML 파일입니다. 확장자를 .html 로 바꾼 뒤 브라우저(Edge · Chrome)로 여세요.`,
    `예: flight-test-analyzer-${ver}.txt -> flight-test-analyzer-${ver}.html`, '(Windows 탐색기에서 확장자가 보이지 않으면: 보기 > 파일 확장명 체크)', ''].join('\r\n'));
  if (fs.existsSync(zh)) fs.unlinkSync(zh);
  git('archive', '--format=zip', `--prefix=fta-matlab-${ver}/`, `--add-file=${txt}`, `--add-file=${how}`, '-o', zh, 'HEAD:matlab');
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`MATLAB + HTML(.txt) 압축: dist/${path.basename(zh)} (${(fs.statSync(zh).size / 1048576).toFixed(1)} MB, 회사 PC 용: 풀고 .txt 를 .html 로 바꿔 엶)`);
}
// 오래된 파일: 종류(단일 HTML · MATLAB 압축 · 잠금판 등 접두어)마다 버전 순으로 최근 KEEP 개 남김
const vkey = v => v.split('.').map(n => String(+n).padStart(4, '0')).join('.');
const groups = {};
for (const f of fs.readdirSync(DIST)) { const m = f.match(/^(.*?)-(\d+\.\d+\.\d+)(\.[a-z.]+)$/); if (m) (groups[m[1] + m[3]] = groups[m[1] + m[3]] || []).push({ f, k: vkey(m[2]) }); }
const old = Object.values(groups).flatMap(g => g.sort((a, b) => (a.k < b.k ? 1 : -1)).slice(KEEP).map(x => x.f));
if (!old.length) console.log(`오래된 파일 없음 (종류마다 최근 ${KEEP}개 이하)`);
else if (process.argv.includes('--prune')) { for (const f of old) fs.unlinkSync(path.join(DIST, f)); console.log(`지움 ${old.length}개: ${old.join(', ')}`); }
else console.log(`종류마다 최근 ${KEEP}개보다 오래된 파일 ${old.length}개: ${old.join(', ')}\n지우려면: npm run dist -- --prune`);
