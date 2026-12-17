'use strict';
/* MATLAB 화면 · 출력 글 공문서 표기 검사 (v0.81.2, HTML 회귀 사례 84 와 같은 규칙).
 * matlab/*.m · private/*.m 의 문자열('...' · "...")에서: 물결표 앞뒤 띄움 · 쌍점 앞 띄움 · 줄표(—) · ISO 날짜 · 오전/오후 · 명령형 '~할 것' · 맞춤법 목록.
 * 주석(%) 은 보지 않음. 날짜 · 시각은 private/ftdate.m 로 '2026. 12. 4.' · '13:05'. 시험 입력 값(자체 시험의 ISO 기록 글)은 ALLOW 로 뺌.
 * 실행: node matlab/tests/ofc_check.js  (실패 = 종료 코드 1) */
const fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..');
const RULES = [['물결표 띄움', /[ \t][~～]|[~～][ \t]/], ['쌍점 앞 띄움', /(^|\S)[ \t]+:(?=\s|$)/], ['줄표', /[—―]/], ['ISO 날짜', /\d{4}-\d{2}-\d{2}|yyyy-mm-dd/],
  ['12시각제', /오전|오후/], ['명령형 ~할 것', /[할볼쓸을] 것(?=\.|$|\\n|\))/], ['맞춤법', /몇 ?일|되요|[할일]께|바래요|생각치|됬/]];
const ALLOW = [/^(fta_selftest|private\/selftest_\w+)\.m:.*(ftdate\('2026-|"saved":"2026-)/];      // 날짜 바꾸기 시험의 입력 · 프로필 JSON 예
const STR = /(?<![\w)\]}.'])'((?:[^'\n]|'')*)'|"((?:[^"\n]|"")*)"/g;
const files = [...fs.readdirSync(DIR).filter(f => f.endsWith('.m')), ...fs.readdirSync(path.join(DIR, 'private')).filter(f => f.endsWith('.m')).map(f => 'private/' + f)];
const bad = []; let nStr = 0;
for (const f of files) {
  fs.readFileSync(path.join(DIR, f), 'utf8').split('\n').forEach((line, i) => {
    if (/^\s*%/.test(line)) return;
    let m; STR.lastIndex = 0;
    while ((m = STR.exec(line))) {
      if (line.slice(0, m.index).replace(new RegExp(STR.source, 'g'), '').includes('%')) break;      // 주석 뒤
      const s = m[1] ?? m[2]; if (!/[가-힣]|\d{4}-\d{2}|yyyy/.test(s)) continue; nStr++;
      const at = `${f}:${i + 1}`;
      for (const [k, re] of RULES) if (re.test(s) && !ALLOW.some(a => a.test(`${at}:${line}`))) bad.push(`${at} [${k}] «${s.slice(0, 80)}»`);
    }
  });
}
for (const b of bad) console.log('FAIL ' + b);
console.log(`MATLAB 글 공문서 표기: 파일 ${files.length}개 · 한글 글 ${nStr}개 검사, 어긋난 곳 ${bad.length}개`);
process.exit(bad.length ? 1 : 0);
