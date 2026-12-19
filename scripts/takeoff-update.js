'use strict';
/* 이륙거리 판정(TakeoffLearn) 새 묶음 갈아 끼우기 (0.95.2).
 *   node scripts/takeoff-update.js <새 묶음 폴더 또는 .zip> [--dry]
 * 하는 일 (CLAUDE.md '이륙거리 판정' 규칙 그대로):
 *   1. 지금 vendor/takeoff/TakeoffLearn_web.html 에서 분석기 받기 코드('fta-tko-add' 덩어리)를 떼어 둠
 *   2. vendor/takeoff 를 새 묶음으로 통째로 바꿈 (엔진 · 검증 파일은 받은 그대로, 고치지 않음)
 *   3. 새 TakeoffLearn_web.html 의 시작 줄(S = load(); ... render();) 바로 뒤에 받기 코드를 다시 넣음
 *   4. tests/takeoff.js 의 ENGINE_SHA 를 새 엔진 값으로 바꾸고 node tests/takeoff.js 를 돌림
 * --dry 이면 확인만 하고 아무것도 바꾸지 않음. 실패하면 vendor/takeoff 를 원래대로 되돌림. */
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { execFileSync } = require('child_process');
const ROOT = path.resolve(__dirname, '..'), DEST = path.join(ROOT, 'vendor', 'takeoff'), TEST = path.join(ROOT, 'tests', 'takeoff.js');
const HTML = 'TakeoffLearn_web.html', ENGINE = path.join('web', 'takeoff_engine.js');
const ANCHOR = /^[ \t]*S = load\(\); rebuild\(\); applyFont\(\); render\(\);[ \t]*\r?\n/m;
const die = m => { console.error('멈춤: ' + m); process.exit(1); };

/** 지금 HTML 에서 받기 코드 덩어리: 시작 줄 다음 줄부터 message 처리기 끝(  });)까지 */
function patchOf(html) {
  const a = html.match(ANCHOR); if (!a) die(`지금 ${HTML} 에 시작 줄이 없습니다`);
  const s = a.index + a[0].length, i = html.indexOf("window.addEventListener('message'", s);
  if (i < 0 || !/fta-tko-add/.test(html.slice(i, i + 2000))) die(`지금 ${HTML} 에 받기 코드가 없습니다`);
  const e = html.indexOf('\n  });\n', i); if (e < 0) die('받기 코드 끝을 못 찾음');
  return html.slice(s, e + 6);
}
/** 묶음 폴더 안에서 TakeoffLearn_web.html 이 있는 폴더 (zip 이 한 겹 폴더로 싸여 있어도 찾음) */
function kitRoot(dir) {
  if (fs.existsSync(path.join(dir, HTML))) return dir;
  const subs = fs.readdirSync(dir, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => path.join(dir, d.name));
  for (const d of subs) if (fs.existsSync(path.join(d, HTML))) return d;
  return die(`${dir} 에 ${HTML} 이 없습니다`);
}

function main() {
  const args = process.argv.slice(2), dry = args.includes('--dry'), src = args.find(a => !a.startsWith('--'));
  if (!src) die('사용법: node scripts/takeoff-update.js <새 묶음 폴더 또는 .zip> [--dry]');
  let dir = path.resolve(src), tmp = '';
  if (/\.zip$/i.test(dir)) { tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tko-')); execFileSync('unzip', ['-q', dir, '-d', tmp]); dir = tmp; }
  const kit = kitRoot(dir);
  if (!fs.existsSync(path.join(kit, ENGINE))) die(`묶음에 ${ENGINE} 이 없습니다`);
  const oldHtml = fs.readFileSync(path.join(DEST, HTML), 'utf8'), patch = patchOf(oldHtml);
  const newHtml = fs.readFileSync(path.join(kit, HTML), 'utf8'), eng = fs.readFileSync(path.join(kit, ENGINE), 'utf8');
  if (/fta-tko-add/.test(newHtml)) die('새 묶음에 이미 받기 코드가 들어 있습니다 (분석기에서 꺼낸 html 이 아닌지 확인하세요)');
  if (!ANCHOR.test(newHtml)) die(`새 ${HTML} 에 시작 줄(S = load(); rebuild(); applyFont(); render();)이 없습니다. 받기 코드를 손으로 넣으세요`);
  if (!newHtml.includes(eng.trim())) die(`새 ${HTML} 안의 엔진이 ${ENGINE} 와 다릅니다 (묶음을 다시 받으세요)`);
  const sha = crypto.createHash('sha256').update(eng).digest('hex'), ver = (eng.match(/VERSION = '([^']+)'/) || [])[1] || '?';
  const merged = newHtml.replace(ANCHOR, m => m + patch);
  console.log(`새 묶음: ${kit}\n  엔진 ${ver}\n  SHA-256 ${sha}\n  받기 코드 ${patch.split('\n').length - 1}줄 다시 넣음`);
  if (dry) { console.log(`--dry: 바꾸지 않음 (넣은 결과가 지금 ${HTML} 과 ${merged === oldHtml ? '같음' : '다름'})`); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); return; }

  const bak = fs.mkdtempSync(path.join(os.tmpdir(), 'tko-bak-'));
  fs.cpSync(DEST, bak, { recursive: true });
  const restore = () => { fs.rmSync(DEST, { recursive: true, force: true }); fs.cpSync(bak, DEST, { recursive: true }); };
  const testSrc = fs.readFileSync(TEST, 'utf8');
  try {
    fs.rmSync(DEST, { recursive: true, force: true });
    fs.cpSync(kit, DEST, { recursive: true });
    fs.writeFileSync(path.join(DEST, HTML), merged);
    fs.writeFileSync(TEST, testSrc.replace(/const ENGINE_SHA = '[0-9a-f]{64}';[^\n]*/, `const ENGINE_SHA = '${sha}';      // ${ver.replace(/ \(.*$/, '')} 묶음의 엔진`));
    execFileSync(process.execPath, [TEST], { stdio: 'inherit' });
  } catch (e) {
    restore(); fs.writeFileSync(TEST, testSrc);
    die('묶음 확인 실패: vendor/takeoff 와 tests/takeoff.js 를 원래대로 되돌렸습니다');
  } finally { fs.rmSync(bak, { recursive: true, force: true }); if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log('끝: npm run check -- --accept-html 로 전체 시험을 돌린 뒤 커밋하세요 (단일 HTML 은 node scripts/single-html.js)');
}
main();
