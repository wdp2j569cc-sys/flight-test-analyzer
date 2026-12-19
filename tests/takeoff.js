'use strict';
/* 이륙거리 판정(TakeoffLearn) 묶음 확인 (0.95.0): vendor/takeoff 의 검증 4가지 + 엔진이 바뀌지 않았는지 + 분석기 받기 코드.
 *   node tests/takeoff.js   (npm test 에 들어 있음, 약 15 초)
 * 엔진(vendor/takeoff/web/takeoff_engine.js)은 고치지 않는다. 새 묶음을 받으면 ENGINE_SHA 를 그 엔진 값으로 바꾸고 이 시험을 돌린다. */
const fs = require('fs'), path = require('path'), crypto = require('crypto'), { execFileSync } = require('child_process');
const QUIET = process.env.FTA_QUIET === '1';
const DIR = path.resolve(__dirname, '..', 'vendor', 'takeoff');
const ENGINE_SHA = 'bfb62d03581a8fbf860973bcf9e593f26f936804daec810288867a4e07a5bafa';      // TakeoffLearn 1.5.0 묶음의 엔진
let pass = 0, fail = 0;
const is = (name, ok, got = '') => { ok ? pass++ : fail++; if (!ok || !QUIET) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${got ? ': ' + got : ''}`); };
const run = (...a) => { try { return execFileSync(process.execPath, a, { cwd: DIR, encoding: 'utf8', maxBuffer: 64 << 20 }); } catch (e) { return String(e.stdout || '') + String(e.message); } };
const last = s => s.trim().split('\n').pop();

const eng = fs.readFileSync(path.join(DIR, 'web', 'takeoff_engine.js'), 'utf8'), html = fs.readFileSync(path.join(DIR, 'TakeoffLearn_web.html'), 'utf8');
is('엔진 파일이 받은 그대로 (SHA-256)', crypto.createHash('sha256').update(eng).digest('hex') === ENGINE_SHA);
is('TakeoffLearn_web.html 안의 엔진 = web/takeoff_engine.js (글자 하나까지)', html.includes(eng.trim()));
is('분석기 받기 코드 (fta-tko-add → fta-tko-added, 부모 창에서 온 것만)', /type !== 'fta-tko-add'/.test(html) && /o\.type = 'fta-tko-added'/.test(html) && /ev\.source !== window\.parent/.test(html));
is('분석기 자료 요청 (fta-tko-get → fta-tko-data) · 무인기 지정 (m.ac) (0.98.0)', /'fta-tko-get'/.test(html) && /'fta-tko-data'/.test(html) && /m\.ac/.test(html));
is('분석기 모양 (fta-tko-skin → 글자 모양 한 개 · 다크 표시) (0.98.2)', /'fta-tko-skin'/.test(html) && /st\.id = 'fta-skin'/.test(html) && /classList\.toggle\('fta-dark'/.test(html));
is('바깥으로 통신하는 코드 없음 (fetch · XMLHttpRequest · WebSocket · sendBeacon)', !/\b(fetch|XMLHttpRequest|WebSocket|sendBeacon)\s*\(/.test(html + eng));
let o = last(run('tests/web_xc.js'));
is('파이썬판 대조 300사례', /300 사례.*숫자 다름 0, 글 다름 0/.test(o), o);
o = last(run('tests/web_xc.js', 'tests/web_xc_cases.json', 'tests/web_xc_matlab.json'));
is('MATLAB 판정 전체 300사례', /300 사례.*숫자 다름 0, 글 다름 0/.test(o), o);
o = last(run('tests/web_selftest_check.js'));
is('자체 점검 4사례', /4개 중 4개 통과/.test(o), o);
o = last(run('tests/web_hier_xc.js', 'tests/web_hier_matlab_full.json'));
is('계층 보정 · 방식 비교 · 예측 기록 · 기준자료 편집 · 판정표', /다름 0/.test(o), o);
console.log(`\n이륙거리 판정 묶음 합계: ${pass} 통과 / ${fail} 실패`);
process.exit(fail ? 1 : 0);
