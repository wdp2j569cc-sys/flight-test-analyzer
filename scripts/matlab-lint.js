#!/usr/bin/env node
'use strict';
// MATLAB 에서 안 되는 Octave 전용 문법 찾기 (0.94.12, 사용자 MATLAB R2025a 에서 fta_segments 구문 오류).
// CI 는 Octave 로만 돌기 때문에, Octave 는 받아 주지만 MATLAB 은 거부하는 꼴을 글자로 미리 잡는다.
// 쓰는 법: node scripts/matlab-lint.js  (문제 있으면 줄마다 적고 끝 코드 1)
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', 'matlab');
const RULES = [
  [{ test: literalIndex }, '[..](..) · {..}(..) 바로 색인: MATLAB 은 식 결과를 바로 색인하지 못함 (변수에 담은 뒤 색인)', null],
  [/(^|[^.\w@])[A-Za-z_]\w*\s*\((?:[^()]|\([^()]*\))*\)\s*\(/, 'f(..)(..) · a(1)(2) 바로 색인: MATLAB 은 결과를 바로 색인하지 못함 (변수에 담은 뒤 색인)', null],
  [/(\+\+|--)\s*;|[+\-*/]=(?!=)/, '++ · += 꼴: MATLAB 에 없음', null],
  [/!=|![^=]/, '! · != : MATLAB 은 ~ · ~=', null],
  [/^\s*#|[^']#(?![^']*')/, '# 주석: MATLAB 은 %', null],
  [/\bend(if|for|while|function|switch|_try_catch|_unwind_protect)\b/, 'Octave 전용 end 꼴: MATLAB 은 end', null],
  [/\bprintf\s*\(|\bputs\s*\(|\bfputs\s*\(\s*stdout/, 'printf · puts: MATLAB 은 fprintf', null],
  [/"/, '큰따옴표 글: MATLAB 은 string 객체가 되어 char 와 다르게 움직임 (작은따옴표 쓰기)', null],
];
// [..]( 는 늘, {..}( 는 { 가 글자 묶음(셀 만들기)일 때만: 앞이 이름 · ) · } 면 c{2}(3) 색인이라 괜찮음
function literalIndex(c) {
  for (let i = 0; i < c.length; i++) {
    if (!(c[i] === ']' || c[i] === '}')) continue;
    if (!/^\s*\(/.test(c.slice(i + 1))) continue;
    if (c[i] === ']') return true;
    let d = 0, j = i;
    for (; j >= 0; j--) { if (c[j] === '}') d++; else if (c[j] === '{' && --d === 0) break; }
    if (j < 0) continue;
    const before = c.slice(0, j).replace(/\s+$/, '');
    if (!/[\w)}.']$/.test(before)) return true;
  }
  return false;
}
// 글 · 주석을 지운 코드 (작은따옴표 글: 전치 연산자와 구분)
function codeOf(line) {
  let out = '', i = 0, prev = '', depth = 0;
  while (i < line.length) {
    const c = line[i];
    if (c === '%') break;
    if ('[{'.includes(c)) depth++; else if (']}'.includes(c)) depth = Math.max(0, depth - 1);
    if (c === "'" && (!/[\w\])}.']/.test(prev) || (depth > 0 && line[i - 1] === ' '))) {
      let j = i + 1;
      for (; j < line.length; j++) { if (line[j] === "'") { if (line[j + 1] === "'") { j++; continue; } break; } }
      out += "''"; i = j + 1; prev = "'"; continue;
    }
    out += c; if (c !== ' ') prev = c; i++;
  }
  return out;
}
function walk(d, acc) {
  for (const n of fs.readdirSync(d)) {
    const p = path.join(d, n), st = fs.statSync(p);
    if (st.isDirectory()) walk(p, acc); else if (n.endsWith('.m')) acc.push(p);
  }
  return acc;
}
let bad = 0;
for (const f of walk(ROOT, [])) {
  let block = false;
  fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach((line, k) => {
    if (/^\s*%\{\s*$/.test(line)) { block = true; return; }
    if (block) { if (/^\s*%\}\s*$/.test(line)) block = false; return; }
    const c = codeOf(line);
    for (const [re, why, okFn] of RULES) {
      if (re.test(c) && !(okFn && okFn(c))) { bad++; console.log(`${path.relative(path.join(ROOT, '..'), f)}:${k + 1}: ${why}\n    ${line.trim().slice(0, 160)}`); }
    }
  });
}
console.log(bad ? `MATLAB 문법 검사: ${bad}곳 고쳐야 함` : 'MATLAB 문법 검사: 통과');
process.exit(bad ? 1 : 0);
