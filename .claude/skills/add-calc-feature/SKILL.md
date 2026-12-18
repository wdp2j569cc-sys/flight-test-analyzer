---
name: add-calc-feature
description: 비행시험 분석기에 새 계산 기능(HTML 탭 · 분석 기록 · MATLAB 재계산)을 더할 때 사용. "새 분석 기능", "계산 추가", "MATLAB 도 동일하게", "기록에 넣어줘" 같은 요청. 빠뜨리기 쉬운 등록 · 계약 · 예제 · 문서 단계를 순서대로 챙긴다.
---

# 계산 기능 추가 체크리스트 (HTML + MATLAB)

본보기: v0.74 연료(`fuel.js` · `fta_fuel.m`), v0.75 비행 성능(`perf.js` · `fta_perf.m`). 막히면 그 둘이 어떻게 했는지 본다.
각 단계를 할 일 목록으로 만들고, 끝난 것만 완료로 표시한다.

## 1. 순수 계산 파일 (HTML)

- [ ] 새 파일 `X.js` 에 `xOn(D)` — 인자는 `dataOf()` 의 `{grid, sig, cfg, st, at}` 만. **전역 `S` · `document` · `$(` 를 읽지 않는다.**
- [ ] 기록용 `xRecOn(D)` — 숫자는 소수 4자리 정도로 둥글게 (MATLAB 비교 허용차와 맞춤).
- [ ] 새 계산 파일 맨 위에 `// @ts-check` (JSDoc 형식 검사, 정적 시험 10), 계산 함수에는 `/** @param {FtaData} D */`. 계산 층이면 `static.js` 의 `LAYER_CALC` 에도 넣는다.
- [ ] 새 파일을 네 곳에 등록: `tsconfig.json` 의 `files` (index.html 순서) · `index.html` 스크립트 순서(쓰는 파일보다 앞) · `tests/reliability/static.js` 의 `FILES` · `tests/unit/run.js` 의 vm 목록.
- [ ] `tests/unit/uNN-*.js` 묶음(계산 파일별, 맞는 묶음이 없으면 새 `uNN-이름.js`, 이름 순서대로 돎)에 손계산 단위 시험 (값 · 빈 자료 · 열 없음). `node tests/unit/run.js --only 이름` 으로 그 묶음만.

## 2. 설정 · 화면 · 기록

- [ ] 설정 키는 `cfg.js` `DEF_CFG` 에 (`live: 1` 이면 바뀔 때 다시 계산) → `node scripts/matlab-defaults.js` 로 `matlab/fta_defaults.json` 다시 만들기.
- [ ] 설정 저장은 `cfgSet` 한 곳으로. 화면은 `tools.js` SUBS 에 탭만 넣고, `renderX` · 표 · 그래프는 새 화면 파일 `tool-X.js` 에 (본보기 `tool-perf.js`, index.html · static FILES 에 등록) · `index.html` `<div id="tool-X">`.
- [ ] 파생 신호가 있으면 `computeDerived` 에서 `xRefresh()` 를 부른다 (`analyze.js`).
- [ ] 기록: `record.js` 에 `X: T('results.X', () => xRecOn(D))`. **기존 기록 필드 · 판정 항목 이름은 바꾸지 않는다.**
- [ ] 회귀 사례 `tests/regress/NN.js` 를 새로 만들고 `tests/run.js` 의 `ORDER` 에 넣는다 (`"10"` 앞).

## 3. MATLAB

- [ ] `matlab/fta_X.m` — JS 와 같은 식 (JS `Math.round` 는 `floor(x + 0.5)`). 설정은 `cfgv(c, key, 기본)`.
- [ ] `fta_recompute.m` 에 `C.X = fta_X(D, ...)`, `fta_compare.m` 에 비교 줄과 허용차.
- [ ] 그림이 필요하면 `fta_plot_X.m` (`Png` · `Visible` · `Quiet` 선택지).
- [ ] **기록 계약**: `matlab/fta_contract.json` `fields` 에 새 경로 `results.X.*` 와 처음 나온 버전.
- [ ] 예제 생성기 `matlab/tests/make_X.js` (`--check` 지원) → `examples/X_record.json` 등 만들기. `tests/unit/u06-record.js` 의 `EXF` 에 예제 기록 추가.
- [ ] `.github/workflows/matlab.yml` 에 `node matlab/tests/make_X.js --check` 단계, `scripts/matlab-check.js` 의 STEPS 에도 같은 줄.
- [ ] 자체 시험 묶음 `matlab/private/selftest_X.m` (본보기 `selftest_cmdresp.m`, 새 묶음이면 `fta_selftest.m` 의 `SEC` · `FN` 표에 넣음) 에 비교 · 손계산 · 빈 자료 · 그림 시험 (`fta_selftest('X')` 로 그 묶음만), `matlab/tests/link_e2e.js` 에 연동 확인.

## 4. 시험 · 문서 · 커밋

- [ ] `npm run check -- --accept-html` → 계산이 바뀌었으면 `npm run perf` · `npm run coverage` → `npm run matlab`.
- [ ] 버전 올림: `app.js` · `package.json`.
- [ ] 문서: `README.md`(기능 · 시험 표), `docs/criteria.md`(기준 · MATLAB 줄), `docs/changes.md`, `docs/reliability-report.md`, `matlab/README.md`.
- [ ] 커밋 · `git push -q origin main`. 필요하면 단일 HTML(`npm run single`) · MATLAB zip 을 사용자에게 보낸다.
