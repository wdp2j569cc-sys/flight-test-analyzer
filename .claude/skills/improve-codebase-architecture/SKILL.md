---
name: improve-codebase-architecture
description: 비행시험 분석기(HTML · MATLAB) 코드 구조를 검토하고 개선안을 낼 때 사용. "구조 검토", "아키텍처 개선", "리팩터링 방안", "모듈 나누기", "app.js 가 너무 크다" 같은 요청.
---

# 코드 구조 검토 · 개선 (이 저장소 전용)

목표: 동작은 그대로 두고, 바꾸기 쉽고 시험하기 쉬운 구조로 가는 **작고 안전한 단계**를 찾는다.
검토 결과는 `docs/architecture-review.md` 에 쓰고, 사용자에게는 한국어로 요약한다.
**사용자가 고른 단계만 구현한다** — 검토만 요청받았으면 코드를 바꾸지 않는다.

## 1. 재기 (추측 말고 숫자로)

- 파일별 줄 · 바이트 · 함수 수: `wc -l *.js index.html`, `wc -c *.js`, `grep -c "^function " app.js`
- 300자 넘는 긴 줄 수 (읽기 · diff 비용): `awk 'length>300' app.js | wc -l`
- 파일 사이 의존 (누가 누구 함수를 부르나): 최상위 `function` · `const` 정의 위치를 모아 다른 파일에서 `이름(` 으로 부르는 것을 센다. 순환(서로 부름)과 허브(모두가 부르는 파일)를 찾는다.
- 숨은 결합: `typeof X === 'function'` (있으면 부르는 선택 의존), 전역 `S.*` 필드별 사용 수 (`grep -o "S\.[a-zA-Z_]*" *.js | sort | uniq -c`)
- 화면과 계산이 섞인 곳: 계산 함수 안의 `$(`, `innerHTML`, `S.cfg` 직접 읽기
- 같은 계산을 여러 언어로 다시 짠 곳: HTML(JS) ↔ `matlab/*.m` ↔ `matlab/tests/*.py`
- 시험 구조: `tests/run.js` 사례 수, 브라우저 없이 돌 수 있는 순수 함수 시험이 있는지

## 2. 판단 기준

- **깊은 모듈**: 작은 입구(입력 → 출력) 뒤에 많은 일을 숨김. 얕은 모듈(입구만 많고 하는 일 적음)은 합친다.
- **계산 핵심은 순수 함수로**: (자료, 설정) → 결과. 전역 `S` · DOM 을 읽지 않으면 Node 에서 바로 시험되고, MATLAB · Python 과 같은 값 비교가 쉬워진다.
- **의존은 한 방향**: 계산 → (없음), 화면 → 계산. 계산 파일이 `app.js` 화면 함수를 부르면 안 된다.
- **전역 상태는 한 곳에서 바꿈**: `S` 를 여러 파일이 고치면 순서 버그가 생긴다.
- 빌드 도구 없이 단일 HTML · 오프라인 · PC(데스크톱 브라우저 · MATLAB) 전용 제약 (휴대폰 · 좁은 화면은 고려하지 않음)을 지킨다 (ES 모듈 · 번들러 도입은 `scripts/single-html.js` 와 잠금판 `lock-html.js` 까지 같이 따져야 함).

## 3. 개선안 쓰는 법

각 안마다: 무엇이 문제인지(숫자 근거) · 바꾸는 범위(파일 · 함수) · 얻는 것 · 위험 · 시험 방법 · 크기(작음/중간/큼).
가치 ÷ 위험 순으로 3~6개, **첫 단계는 하루 안에 끝나고 결과 숫자가 바뀌지 않는 것**으로.

## 4. 구현할 때 (사용자가 고른 경우만)

- 한 번에 한 단계. 동작 바뀜 없음 → 회귀 기대값을 고치지 않고 통과해야 한다.
- 새 파일은 `index.html` 스크립트 순서와 `tests/reliability/static.js` 의 `FILES` 에 넣는다 (`single-html.js` 는 index.html 을 읽어 자동).
- CLAUDE.md 규칙대로: `npm run static -- --accept-html` → `npm test` → `npm run fuzz` → `npm run e2e`. 계산 · 대용량 처리를 옮겼으면 `npm run perf` · `npm run coverage` 도.
- MATLAB 이 분석 기록(`analysisRecord`) 필드 이름 · 판정 줄 항목 이름(VR · V15m · 접근 속도 · 강하율 · 이륙 중량 · 착륙 중량 · 측풍)에 기대므로 바꾸지 않는다.
- 버전을 올리면 `docs/changes.md`, 시험 수치가 바뀌면 README 시험 표 · `docs/reliability-report.md`.
