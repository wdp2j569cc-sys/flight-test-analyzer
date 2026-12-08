# 코드 구조 검토 (v0.52.0 기준, 2026-12-08)

절차: `.claude/skills/improve-codebase-architecture/SKILL.md`. 이 문서는 검토만 담고, 코드는 바꾸지 않았다.

## 1. 지금 모양

| 구분 | 내용 |
|---|---|
| 형태 | 빌드 도구 없는 단일 페이지. `index.html` 이 스크립트 15개를 순서대로 읽고 모두 **전역 이름 공간**을 함께 씀 (모듈 없음). 배포는 `scripts/single-html.js` 로 한 파일, `lock-html.js` 로 잠근판 |
| 크기 | JS 9,775줄 · 770 KB. **`app.js` 4,283줄 · 355 KB (전체의 46 %)**, 최상위 함수 256개, 300자 넘는 줄 45개, `init()` 219줄, `computeEvents()` 166줄 |
| 나머지 파일 | 75~586줄로 역할별로 나뉨: 잠금(vault) · Excel(xls) · 파라미터(params) · ICD(icd) · 지도(geo) · 발표 자료(pptx) · 분석 도구(tools) · 검증(valid) · 판정(modea) · 이중 계통(redund) · 유효 비트(validity) · 자세 · 한계(limits) · USAR 2단계(usar2) · MATLAB 연결(mlink) |
| 상태 | 전역 객체 `S` 하나에 모든 것: `S.sig` 271회 · `S.cfg` 246회 · `S.grid` 212회 · `S.ev` 130회 · `S.files` 100회 … 설정 키 124개 (`DEF_CFG`) |
| 화면 | `index.html` 872줄 중 CSS 294줄(안에 직접), 설정 칸 수백 개가 HTML 에 직접 |
| MATLAB · Python | `matlab/*.m` 3,363줄. GS 적분 · 바람 · USAR 판정 · 강하율 기준을 **다시 구현**(`fta_recompute` · `fta_gs_distance` · `fta_acwind` · `fta_usar` …), Python `reference.py` · `usar_check.py` 도 독립 구현 |
| 시험 | 회귀 `tests/run.js` 2,448줄 · 1,229항목, 퍼징 · E2E · 성능 · 장시간 · 커버리지 — **모두 브라우저(Playwright)로** 돎. 브라우저 없이 도는 순수 함수 시험은 없음 |

### 파일 사이 의존 (누가 누구 함수를 부르나)

```
app.js  → 다른 13개 파일 모두
다른 파일 → app.js   (vault · icd · geo · pptx · tools · valid · modea · redund · validity · limits · usar2 · mlink — xls · params 만 빼고 전부)
modea.js ↔ usar2.js · limits.js,   tools.js ↔ valid.js
```

`app.js` 가 **허브이자 순환의 중심**: 계산 파일(modea · usar2 · limits)이 app.js 의 `distGS` · `rwyPos` · `fmtT` · `f` · `lowerBound` 같은 기초 함수를 부르고, app.js 는 다시 그 파일들의 판정 함수를 부른다. 선택 의존은 `typeof X === 'function'` 으로 62곳에 숨어 있다.

## 2. 잘 된 점 (지킬 것)

- **기능별 파일 나누기**가 v0.38 이후 꾸준히 됨 (판정 · 이중 계통 · 유효 비트 · 자세 · USAR 2단계가 각자 파일). 새 기능은 대체로 새 파일 + app.js 에 한 줄 연결.
- **분석 기록(`analysisRecord`)** 이 사실상 안정된 외부 계약: MATLAB · Python 이 이것만 읽어 같은 값을 다시 계산 → 언어가 셋이어도 결과가 어긋나면 시험에서 잡힘.
- 시험 층이 넓고(회귀 · 퍼징 · E2E · 성능 · 장시간 · 커버리지 98 %), 정적 시험이 **파일 사이 전역 이름 충돌**과 HTML 주입 경로를 지킴.
- 오프라인 · 단일 파일 · 잠금판 제약을 빌드 도구 없이 지킴.

## 3. 문제 (가치가 큰 순)

1. **계산이 전역 `S` 와 화면에 묶여 있음.** `computeEvents()` 는 `S.grid` · `S.cfg` 를 읽고 `S.ev` 에 씀, `verdictRows()` 는 `S.cfg` · `S.sig` · `S.quality` 를 직접 읽음. 그래서 판정 하나를 시험하려 해도 브라우저를 띄우고 표본을 분석해야 함(회귀 70 도 `S.grid` 를 통째로 바꿔 끼워 시험). 계산 결과를 MATLAB 과 비교할 때도 기록을 거쳐야만 함.
2. **`app.js` 가 너무 많은 일을 함.** CSV 읽기 · 시간축 · 거리 · 활주로 · 이착륙 탐지 · 조종방식 · 열 지정 화면 · 품질 · 보고서 · 분석 기록 · 그래프 7종 · 타임라인 · 테마 · 단축키 · 샘플 자료 · 이벤트 연결이 한 파일. 한 기능을 고칠 때 읽어야 할 범위가 넓고, 긴 줄 때문에 diff 가 읽기 어려움.
3. **기초 함수가 허브(app.js) 안에 있음.** `distGS` · `rwyPos` · `rwyDir` · `pickRunwayAt` · `sigAt` · `lowerBound` · `f` · `fmtT` 는 거의 모든 계산 파일이 쓰는데 화면 코드와 같은 파일에 있어 순환 의존이 생김. 로드 순서에 기대는 `typeof` 확인이 늘어나는 원인.
4. **같은 계산을 세 언어로 유지.** GS 적분 · 바람 · USAR 기준을 JS · MATLAB · Python 에 각각 씀. 지금은 시험이 지켜 주지만, v0.52 이륙 포기 · 복행처럼 새 판정은 MATLAB 쪽이 따라오지 않음(이번에도 미구현).
5. **설정 124개가 한 평면 객체.** 이착륙 · 바람 · 판정 · 화면 · 지도 설정이 섞여 있고, 정리 규칙(`cleanCfg`) · 화면 반영(modea.js 의 키 정규식 두 개) · 기록 비교 제외 목록(`CMP_SKIP`)이 따로 놀아 새 키를 넣을 때 세 곳을 같이 고쳐야 함(v0.52 에서도 그랬음).
6. **CSS 가 HTML 안에 294줄**, 버전마다 덧칠(v0.45 · v0.46 블록이 앞 규칙을 다시 덮음). 화면 배치를 고칠 때 어떤 규칙이 이기는지 찾기 어려움.

## 4. 개선안 (가치 ÷ 위험 순, 모두 결과 숫자는 그대로)

| # | 안 | 범위 | 얻는 것 | 위험 · 시험 | 크기 |
|---|---|---|---|---|---|
| A | **기초 계산 파일 `core.js` 떼기**: `f` · `lowerBound` · `distGS`/`gsWalk` · `rwyPos` · `rwyDir` · `pickRunwayAt` · `rwyGeomOf` · `sigAt` 등 화면과 무관한 함수를 app.js 에서 옮김 (맨 앞에 로드) | app.js → 새 core.js, index.html · static.js FILES | 계산 파일들이 app.js 대신 core.js 에만 기댐 → 순환 대부분 사라짐, `typeof` 확인 줄임 | 낮음 — 이름 그대로 옮기기라 회귀 기대값 그대로 통과해야 함 | 작음 |
| B | **판정 · 탐지를 (자료, 설정) → 결과 함수로**: 새 탐지(usar2.js)부터 `detectRTO(grid, ev, cfg)` 처럼 인자로 받고, 기존 `S` 쓰는 함수는 얇은 껍데기로 남김. 이어서 `computeEvents` · `verdictRows` 순 | usar2 → limits → modea → computeEvents | **브라우저 없는 Node 단위 시험** 가능(수 초), MATLAB · Python 비교용 기준값을 바로 만듦 | 중간 — 한 함수씩, 껍데기 덕에 부르는 쪽은 안 바뀜 | 중간 |
| C | **설정 표 하나로**: 키마다 {기본값, 범위, 묶음, 다시 계산 필요 여부, 기록 비교 제외} 를 한 표(`CFG_SPEC`)에 적고 `DEF_CFG` · `cleanCfg` 범위 · modea 정규식 · `CMP_SKIP` 을 거기서 만듦 | app.js 설정 부분, modea.js 리스너 | 새 설정 넣을 때 한 곳만 고침, 빠뜨림 없음 | 낮음~중간 — 기존 저장 설정 · 프로필 · 기록 읽기를 회귀가 덮음 | 중간 |
| D | **app.js 를 화면별 파일로**: `ui-map.js`(열 지정) · `ui-graph.js`(시간 · 경로 · X-Y · 이착륙 그림) · `report.js`(보고서 · 분석 기록) · `timeline.js` · `boot.js`(init · 이벤트 연결). A 다음에 | app.js | 파일 하나 1,000줄 안쪽, 기능 단위 diff | 중간 — 정적 시험의 전역 충돌 검사가 지켜 줌, E2E 전부 | 큼 (여러 번에 나눠) |
| E | **CSS 를 `style.css` 로** (단일 HTML 만들 때 안에 넣음), 버전별 덧칠을 합쳐 정리 | index.html, single-html.js | 화면 배치 작업(UI 재배치)이 쉬워짐 | 낮음 — E2E 라이트/다크 화면 시험 | 작음 |
| F | **MATLAB 은 '다시 계산'을 줄이고 '검산'만**: 새 판정은 HTML 이 기록에 값 · 중간값을 남기고 MATLAB 은 그 값을 손계산식으로 검산하는 쪽으로. 전부 다시 짜는 것은 핵심(GS 적분 · 바람 · 강하율)만 유지 | matlab/ 방침 | 새 기능마다 MATLAB 구현 부담이 줄고 독립 검증은 유지 | 낮음 (방침) | — |

**추천 순서: A → E → B(usar2 부터) → C → D.** — **v0.53.0 에서 A · E, v0.54.0 에서 B 첫 단계(core · usar2), v0.55.0 에서 B 나머지(사건 찾기 · 자세 · 한계 초과 · 판정 숫자) 완료** (아래 '진행'). A · E 는 하루 안에 끝나고 동작이 바뀌지 않으며, 이어지는 UI 재배치와 B · D 를 모두 쉽게 한다.

## 5. 하지 않는 게 나은 것

- ES 모듈 · 번들러(webpack 등) 도입: 단일 HTML · 잠금판 · 오프라인 iPhone 제약 때문에 얻는 것보다 바뀌는 곳(배포 스크립트 · 잠금 · 시험 장치)이 큼. 지금의 '전역 + 정적 충돌 검사' 를 유지하고 파일 경계만 바로잡는다.
- 프레임워크(React 등)로 다시 짜기: 화면 코드 대부분을 다시 써야 하고, 시험 1,229항목 기대값이 DOM 구조에 기대는 곳이 많음.

## 6. 진행

| 버전 | 한 일 | 결과 |
|---|---|---|
| 0.53.0 | **A** `core.js` (기초 함수 40여 개, DOM 없음, 맨 먼저 읽힘) · **E** `style.css` (단일 HTML 에는 안에 넣음) | app.js 4,284 → 4,038줄, index.html 872 → 579줄. `limits.js` 는 app.js 의존 없어짐. 남은 app.js 의존은 대부분 화면 서비스(`msg` · `showTab` · `download` · 그래프 `drawPlot` · `tx`)와 열 지정(`ref` · `unref` · `readMapping`) — D 에서 화면 파일로 나눌 때 정리. 회귀 기대값은 고치지 않음 |
| 0.54.0 | **B 첫 단계**: core.js 에 자료 인자 판(`distGSOn` · `rwyDirOn` · `pickRunwayIn` · `runwaysOf` · `sampleAt` · `dataOf`), usar2.js 탐지 3개가 자료 묶음 D 만 받음. **브라우저 없는 단위 시험** `tests/unit/run.js` 31항목 (S · document 없는 vm 이라 전역을 건드리면 바로 실패) | 남은 B: `limits.js`(자세 · 한계 초과) → `modea.js` 판정 줄(`verdictRows` 를 D 를 받는 `verdictRowsOn` + 껍데기로) → `computeEvents`(가장 크고 MATLAB 비교 가치 큼). 판정 줄 · 기록 만들기는 표시 문구라 S 를 읽어도 되지만, 숫자를 내는 부분은 D 로 |
| 0.58.0 | **D** app.js → `app.js` · `ingest.js` · `mapping.js` · `report.js` · `analyze.js` · `plot.js` · `tab-ts.js` · `tab-trk.js` · `tab-evt.js` · `shell.js` · `main.js` (원래 순서 그대로 이어 읽음) | 가장 큰 파일 3,775 → 662줄 (plot.js). 정적 경고 15 → 10, 전역 이름 충돌 0, 회귀 · 퍼징 · E2E · 성능 그대로 — **A ~ E 모두 끝** |
| 0.57.0 | **C** 새 `cfg.js` `CFG_SPEC` (설정 124개 한 표) → `DEF_CFG` · `CFG_ENUM` · `CFG_LABEL` · `CMP_SKIP` · `WIND_LIM` · `cfgLive` · `cfgVd` · `cleanCfg` 범위 검사 | app.js 3,872 → 3,775줄, valid.js · modea.js 의 설정 이름 목록 · 정규식 없어짐. 단위 60/60, 회귀 1230/1230 그대로 |
| 0.55.0 | **B 나머지**: `computeEvents` → 새 `events.js` `computeEventsOn(dat)` (S 를 읽지도 쓰지도 않음, app.js 는 결과를 S.ev 에 넣는 껍데기). `limits.js` 자세 · 한계 초과, `modea.js` 판정 숫자(VR · 속도 · 방향 조종 · 중량)도 자료 인자 판. `FIELDS` · `FIELD` 는 params.js 로 — limits.js 의 app.js 의존이 없어짐. 단위 시험 55항목 | app.js 4,038 → 3,851줄 (events.js 194줄). 회귀 기대값은 고치지 않음. 아직 S 를 읽는 계산: 바람 `acWind`(app.js) · 품질 `computeQuality` · 조종방식 `computeModes` — 판정 줄 · 기록 문구는 일부러 S 를 그대로 읽음(화면 쪽). 다음은 C(MATLAB 비교를 단위 시험 값으로) 또는 UI 재배치 |
