# 그래프 읽기 쉽게 · 분석 빠르게 (0.90 묶음) 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 시간 그래프 · 이착륙 그래프 · 보고서 · MATLAB 그림을 한 칸 한 단위 · 선 끝 이름 · 가로 사건 이름표로 바꾸고, 판정 지점 표시 · 주의 항목 바로 가기 · 한 줄 요약을 더한다.

**Architecture:** 그리기는 모두 `plot.js` `stackPlot` 한 곳을 거친다 (시간 그래프 · 이착륙 · 개요, 보고서는 이 그림을 이미지로 씀). 계산(판정 지점 · 요약)은 DOM 없는 순수 함수로 만들어 `tests/unit` 에서 시험하고, 화면은 회귀 사례로 시험한다. MATLAB 은 `matlab/private/fg_*.m` · `ftlegend` · `ftmarks` 를 같은 규칙으로.

**Tech Stack:** 단일 HTML · Plotly 4.3.1 · Node(vm 단위 시험) · Playwright(회귀 · E2E) · Octave(MATLAB 자체 시험)

**Spec:** `docs/superpowers/specs/2026-12-15-graph-readability-design.md`

## Global Constraints

- 계산 결과 · 판정 값 · 분석 기록 필드 이름은 바꾸지 않는다. 판정 줄에 필드를 더하면 `matlab/fta_contract.json` 에 넣는다.
- 사용자가 저장한 칸 · 축 배치(`fta.panels2` · `fta.axes` · `S.evtLay`)는 덮어쓰지 않는다.
- 의존 추가 없음, 오프라인. 맨 위 `*.js` 300자 넘는 줄 43줄 이하.
- 화면 글: 공문서 표기 (쌍점 앞말에 붙임, 줄표로 잇지 않음, '~하세요'). 보고서 그림 글자 9 pt 이상.
- 글자는 글자 잉크색, 선 색은 옆의 표시(━ ┅)로만 (dataviz: text wears text tokens).
- 릴리스마다: `npm run check -- --accept-html`, MATLAB 바뀌면 `npm run matlab`, 문서 3종 + `matlab/README.md`, 커밋 · 푸시 · `npm run dist` · 파일 3개 보내기.

## Review Focus

1. 한 칸에 신호 5개 이상 → 선 끝 이름 대신 지금의 오른쪽 범례가 그대로 나와야 함 (Task 2 시험).
2. 확대 · 이동(`redraw`) 뒤에도 선 끝 이름이 보이는 구간의 마지막 값 높이에 따라옴 (Task 2 시험).
3. 2 s 안에 사건 5개가 몰림 → 가로 이름표가 단을 나눠 겹치지 않음 (Task 3 시험).
4. 판정 지점의 신호가 그래프에 없음(예: 레이더 고도계 열 없음) → 점 없이 넘어가고 오류 없음 (Task 6 시험).
5. 예전에 칸 · 축을 바꿔 저장한 사용자 → 새 기본 배치가 아니라 저장한 배치 (Task 1 시험).

---

## 0.90.0 그래프 읽기 쉽게

### Task 1: 한 칸 한 단위 기본 배치

**Files:**
- Modify: `plot.js` (`DEFAULT_PANEL` · `DEFAULT_AXIS` · `EVT_LAYOUT` · `TS_TEMPLATES`), `tab-evt.js` (시단 거리 칸 번호)
- Test: `tests/regress/88.js` (새로, `tests/run.js` ORDER 의 "10" 앞), 배치 기대값이 바뀐 기존 사례

**Interfaces:**
- Produces: 아래 배치 표 (Task 4 MATLAB 이 같은 표를 씀)

| 칸 | 신호 (모두 왼쪽 축 L1) |
|---|---|
| 1 고도 m | alt_msl · alt_wgs · radalt · agl |
| 2 속도 km/h | eas · cas · tas · gs · gs_n · gs_e |
| 3 | vs |
| 4 각도 ° | aoa · aos · pitch · roll |
| 5 | hdg |
| 6 | nz |
| 7 | wow_n · wow_l · wow_r · brake |
| 8 | mode |
| 9 | sysmode |
| 10~ | mach · oat · rpm · trq · thr 은 각자 한 칸, elev · ail · rud 한 칸, lat · lon 각자, time2 |

- 템플릿: '이착륙' = gs · eas 1 / radalt · alt_msl 2 / vs 3 / pitch 4 / 바퀴 · 브레이크 5 / mode 6. '자세·공력' = alt_msl 1 / eas 2 / aoa · aos · pitch · roll 3 / hdg 4 / nz 5 / mode 6. '엔진·조종면' = rpm 1 / trq 2 / thr 3 / eas 4 / elev · ail · rud 5 / mode 6. 모든 축 L1.
- `EVT_LAYOUT` = gs · eas 1 / radalt · alt_msl 2 / vs 3 / pitch · aoa 4 / 바퀴 · 브레이크 5 / mode 6, 시단 거리 · 편차 칸 = 배치의 가장 큰 칸 + 1 (지금의 고정 6 대신).

- [ ] **Step 1: 회귀 사례 88 (실패하는 시험)** — 샘플 열고 분석 → '기본' 템플릿 → `#tsPlot` 의 `layout` 에서 칸마다 (a) 오른쪽 축 없음 (b) 그 칸 선들의 단위가 하나. 이착륙 탭 `#evtTs` 도 같음. `localStorage['fta.axes'] = {"eas":"R1"}` 로 다시 연 뒤에는 eas 가 오른쪽 축 (Review Focus 5).
- [ ] **Step 2:** `node tests/run.js 88` → FAIL
- [ ] **Step 3:** 위 표대로 상수 고침, `tab-evt.js` 시단 칸 = `Math.max(...Object.values(LAY).map(v => v[0])) + 1`.
- [ ] **Step 4:** `node tests/run.js 88` → PASS, `npm test` 로 깨진 기존 사례는 배치 기대값만 고침 (계산 값 기대는 고치지 않음).
- [ ] **Step 5:** 커밋 `0.90.0 준비: 한 칸 한 단위 기본 배치`

### Task 2: 선 끝 이름

**Files:** Modify `plot.js` (`stackPlot`, 확대 `redraw`) · Test `tests/regress/88.js`

**Interfaces:**
- Produces: `endLabelsOn(panels, range, hPx) -> [{ key, text, y, yref, ax }]` (plot.js, 순수: 칸별 신호의 보이는 구간 마지막 유효값 y, 겹치면 12 px 간격으로 위아래로 민 y). 그리기는 annotation `name: 'endLab'`, x = 보이는 구간 끝, `xanchor: 'left'`, 글자 = `<span style="color:선색">━/┅</span> 이름` (이름은 잉크색 11 px).
- 칸 안 신호 2~4개 → 선 끝 이름, 그 칸은 오른쪽 범례(`sigLeg`)에서 뺌. 5개 이상 → 범례 그대로. 1개 → 둘 다 없음(축 제목이 이름). 개요(`opt.legend`)는 그대로.

- [ ] **Step 1: 시험** — 88 에 더함: '기본' 에서 속도 칸 `endLab` 2개(eas · gs), 글자에 'EAS' · 'Ground Speed'. 각 y 가 그 선의 마지막 값과 ±12 px 안. 시간축을 앞쪽 절반으로 확대(`Plotly.relayout`) → 400 ms 뒤 y 가 새 구간 끝 값 근처 (Review Focus 2). 한 칸에 신호 6개 넣으면 `endLab` 0 · `sigLeg` 있음 (Review Focus 1).
- [ ] **Step 2:** FAIL 확인 → **Step 3:** 구현 (오른쪽 여백은 지금 `LW` 계산을 이름 길이로) → **Step 4:** PASS + `npm test` → **Step 5:** 커밋

### Task 3: 가로 사건 이름표

**Files:** Modify `plot.js` (사건 이름표 부분 · `evtLabelLevels` · `evtLabelStep`), `tab-trk.js:399` 같은 모양 · Test `tests/regress/88.js`

**Interfaces:**
- 이름표: `textangle: 0`, 11 px 굵게, 사건 색, 그래프 맨 위 띠에 단(단 높이 16 px, 최대 4단). `evtLabelLevels` 의 가까움 판정은 이름표 글자 너비(`textW(label, 11) + 8` px)로. 위쪽 여백(`margin.t`)을 단 수 × 16 px 만큼 늘려 자료 위를 덮지 않게.

- [ ] **Step 1: 시험** — 88: 이벤트 이름표 annotation 의 `textangle` 0 · 서로 상자 겹침 0 (`lblBox` 와 같은 방식으로 px 상자 계산). `S.marks` 에 2 s 안 시험점 5개 넣고 다시 그림 → 겹침 0 (Review Focus 3).
- [ ] **Step 2~4:** FAIL → 구현 → PASS + `npm test` (이름표 각도를 보던 기존 기대값만 고침)
- [ ] **Step 5:** 커밋

### Task 4: MATLAB 같은 규칙

**Files:** Modify `matlab/private/fg_overview.m` · `fg_evtts.m` · `ftlegend` 쓰는 곳 · `matlab/private/ftmarks.m` · Test `matlab/fta_selftest.m`

**Interfaces:**
- Consumes: Task 1 배치 표 (fg_evtts 칸 = `EVT_LAYOUT` 와 같게).
- Produces: `ftendlabels(ax, h, names)` (private, 선 핸들 2~4개면 선 끝 이름 text, 5개 이상이면 아무것도 안 하고 `ftlegend` 그대로). `ftmarks` 는 이름표를 가로(Rotation 0)로, 단 나누기.

- [ ] **Step 1: 시험** — selftest: `fg_evtts` 그림에서 (a) 오른쪽 y 축(`yyaxis right`) 없음 (b) 속도 칸 text 중 'EAS' 를 가진 것의 Position(1) ≥ x 끝 (c) 사건 이름표 text 의 Rotation 모두 0 · 겹침 0 (`ftlegend('clash', ...)` 와 같은 상자 비교).
- [ ] **Step 2~4:** FAIL → 구현 → `npm run matlab` PASS
- [ ] **Step 5:** 커밋

### Task 5: 0.90.0 릴리스

- [ ] 버전 0.90.0 (`app.js` · `package.json`) → `FTA_QUIET=1 npm run check -- --accept-html` → `npm run matlab`
- [ ] 화면 확인: 긴 샘플로 시간 그래프 · 이착륙 · 보고서 그림 스크린샷을 찍어 눈으로 겹침 · 잘림 확인 (dataviz 7단계)
- [ ] 문서 (`docs/changes.md` · `docs/reliability-report.md` · README 시험 표 · `matlab/README.md`) → 커밋 · 푸시 · `npm run dist` · 파일 3개 + 스크린샷 보내기

## 0.90.1 분석 빠르게

### Task 6: 판정 지점 표시

**Files:** Modify `verdict.js` (순수 함수), `tab-evt.js` (그리기 옵션), `plot.js` (`stackPlot` 에 `opt.marks`) · Test `tests/unit/run.js`, `tests/regress/89.js` (새로)

**Interfaces:**
- Produces: `vdMarksOn(D, e) -> [{ t, key, item, text, st }]` (verdict.js). 이벤트 `e` 의 판정 줄(`verdictRowsOn(D)` 중 `type`·`idx` 가 e 인 것)에서 항목 이름으로 지점을 고름:
  접지 강하율 → `e.pts.D` · key `vs`(없으면 `radalt`), 접지 하중 nz → `e.pts.D` · `nz`, VR → `e.pts.L` · `eas`, V15m → 15 m 지점 · `eas`, 최대 중심선 편차 → 그 시각 · `cross`. 지점 · 신호가 없으면 그 항목은 뺌 (Review Focus 4).
  `text` = `측정 ${val} ${unit} · 기준 ${lim} · ${판정 이름}` (판정 이름 = `VD_ST[st][0]`, 앞에 ✔ / ! / ✖ 표시).
- `stackPlot` `opt.marks`: 각 mark 를 그 key 의 칸에 점(지름 9 px, 판정 색, 흰 테두리 2 px) + 이름표(화살표 있음, `name: 'vdMark'`).

- [ ] **Step 1: 단위 시험** — 단위 시험 고정 자료(`FL`)로 `vdMarksOn` 이 착륙에서 접지 강하율 · nz 2개, `text` 에 '측정 ' · '기준 ' · 판정 이름 포함, 레이더 고도 · 수직 속도 열을 지운 D 에서는 강하율 mark 없음 · 오류 없음.
- [ ] **Step 2: 회귀 89** — 샘플 착륙 상세에서 `vdMark` annotation 이 있고 글자에 '접지' 판정 값(판정 표 값과 같은 숫자).
- [ ] **Step 3~4:** FAIL → 구현 → PASS · `npm test`
- [ ] **Step 5:** 커밋

### Task 7: 주의 항목 → 그 구간 그래프

**Files:** Modify `tab-ts.js` · 품질 · 개요 목록을 그리는 파일(`tool-valid.js` / `shell.js`) · Test `tests/regress/89.js`

**Interfaces:**
- Produces: `goTsRange(t0, t1, keys)` (tab-ts.js): `tsRangeSet([t0 − 30, t1 + 30])`, `keys` 를 고른 신호에 더함(`tsSelSet`), 시간 그래프 탭으로 바꾸고 그림. 품질 · 개요의 시각 있는 항목은 `data-tsgo="t0:t1:key,key"` 단추 + 제목 "눌러서 그 구간 그래프 보기".
- 판정 줄은 지금처럼 이착륙 상세로 (Task 6 지점이 보임).

- [ ] **Step 1: 시험** — 긴 샘플 열고 분석 → 품질의 GNSS 나쁜 구간 항목 누름 → 시간 그래프 탭이 보이고 `S.tsRange` = [구간 시작 − 30, 끝 + 30] (±0.1 s), 고른 신호에 위성 수 · HDOP 있음.
- [ ] **Step 2~4:** FAIL → 구현 → PASS · `npm test`
- [ ] **Step 5:** 커밋

### Task 8: 그래프 아래 한 줄 요약

**Files:** Modify `tab-ts.js` (그래프 아래 줄), `report.js` (그림 설명) · 순수 함수는 `verdict.js` · Test `tests/unit/run.js`, `tests/regress/89.js`

**Interfaces:**
- Produces: `rangeSummaryOn(D, range) -> string` 예: `이 구간: 최고 고도 2,150 m · 최대 EAS 205 km/h · 판정 주의 1 · 확인 필요 0`. 신호가 없으면 그 조각을 뺌, 판정은 사건 시각(`pts.L` / `pts.D`)이 구간 안인 줄만. 숫자는 천 단위 쉼표, 쌍점은 '이 구간' 에 붙임.

- [ ] **Step 1: 단위 시험** — `FL` 자료 전체 구간과 이륙 전 10 s 구간(판정 0) 두 경우 문자열 그대로 비교.
- [ ] **Step 2: 회귀 89** — `#tsSummary` 글이 확대 뒤 바뀜, 보고서 HTML 의 시간 그래프 그림 설명에 '이 구간:' 있음.
- [ ] **Step 3~5:** FAIL → 구현 → PASS · 커밋

### Task 9: 0.90.1 릴리스 — Task 5 와 같은 절차 (MATLAB 은 바뀌지 않으면 `npm run matlab` 생략 가능, 단 `make_*.js --check` 는 `npm run check` 의 단위 시험이 봄)

## 0.90.2 점검

### Task 10: 접근성 · 극단 자료 점검

- [ ] `design:accessibility-review` 스킬로 개요 · 시간 그래프 · 이착륙 · 보고서 화면 (라이트 · 다크 스크린샷) 검토 → 발견 목록을 `docs/reviews/2026-12-a11y.md` 에.
- [ ] `break-ui:break-ui` 스킬로 극단 자료(신호 이름 80자 · 빈 열 · 사건 0 · 사건 20 · 한 칸 신호 10개 · 한글 아닌 열 이름) → 깨진 곳 목록.
- [ ] 고칠 것마다 회귀 사례 `tests/regress/90.js` 에 시험 먼저 → 고침 → `npm test`.
- [ ] 0.90.2 릴리스 (Task 5 절차).
