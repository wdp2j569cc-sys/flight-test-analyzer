# 코드 구조 검토 기록 (§1~§38)

> v0.82.11 (§1~§32) · 0.94.3 (§33~§38) 에 `architecture-review.md` 에서 옮김. 절 번호는 그대로이므로 `docs/changes.md` 의 "§N" 은 이 파일을 보세요.
> 지금 상태와 남은 일은 [`architecture-review.md`](architecture-review.md).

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
| 0.55.0 | **B 나머지**: `computeEvents` → 새 `events.js` `computeEventsOn(dat)` (S 를 읽지도 쓰지도 않음, app.js 는 결과를 S.ev 에 넣는 껍데기). `limits.js` 자세 · 한계 초과, `modea.js` 판정 숫자(VR · 속도 · 방향 조종 · 중량)도 자료 인자 판. `FIELDS` · `FIELD` 는 params.js 로 — limits.js 의 app.js 의존이 없어짐. 단위 시험 55항목 | app.js 4,038 → 3,851줄 (events.js 194줄). 회귀 기대값은 고치지 않음. 아직 S 를 읽는 계산: 바람 `acWind`(app.js) · 품질 `computeQuality` · 조종방식 `computeModes` — 판정 줄 · 기록 문구는 일부러 S 를 그대로 읽음(화면 쪽). 다음은 C(MATLAB 비교를 단위 시험 값으로) 또는 UI 재배치 |
| 0.57.0 | **C** 새 `cfg.js` `CFG_SPEC` (설정 124개 한 표) → `DEF_CFG` · `CFG_ENUM` · `CFG_LABEL` · `CMP_SKIP` · `WIND_LIM` · `cfgLive` · `cfgVd` · `cleanCfg` 범위 검사 | app.js 3,872 → 3,775줄, valid.js · modea.js 의 설정 이름 목록 · 정규식 없어짐. 단위 60/60, 회귀 1230/1230 그대로 |
| 0.58.0 | **D** app.js → `app.js` · `ingest.js` · `mapping.js` · `report.js` · `analyze.js` · `plot.js` · `tab-ts.js` · `tab-trk.js` · `tab-evt.js` · `shell.js` · `main.js` (원래 순서 그대로 이어 읽음) | 가장 큰 파일 3,775 → 662줄 (plot.js). 정적 경고 15 → 10, 전역 이름 충돌 0, 회귀 · 퍼징 · E2E · 성능 그대로 — **A ~ E 모두 끝** |

---

# MATLAB 연동 패키지 (`matlab/`) 구조 검토 (v0.59.0 기준)

검토만 했다. 코드는 바꾸지 않았다. 숫자는 `wc` · `grep` 으로 쟀다.

## 7. 지금 모양

| 항목 | 숫자 |
|---|---|
| 크기 | `fta_*.m` 28개 · 3,775줄 · 196 KB, 한 폴더에 평평하게 있음 (패키지 `+fta` · `private/` 없음) |
| 큰 파일 | `fta_draw_graph.m` 698줄 · 지역 함수 45개, `fta_app.m` 519줄 · 32개, `fta_selftest.m` 327줄 (확인 78곳, 200자 넘는 줄 8개), `fta_esicd.m` 226줄 |
| 작은 파일 | 30줄 이하 9개 (`fta_si` · `fta_readtext` · `fta_jread` · `fta_verdict_upper` · `fta_paste` · `fta_sink_limit` · `fta_plot_event` · `fta_gs_distance` · `fta_demo`) |
| 허브 | `fta_read` (8개 파일이 부름) · `fta_si` (단위 바꾸기, 8개) · `fta_readtext` (5개) — 모두 작은 입구라 괜찮음 |
| 시험 | `fta_selftest` (Octave 로 CI, 확인 78곳), Python 독립 구현 2개: `tests/reference.py` (재계산 = 지상활주 · 이륙거리 · 강하율 · 판정) · `tests/usar_check.py` (USAR 속도 · 강하율 · 중량 판정) |

의존 방향 (부르는 쪽 → 불리는 쪽):

```
fta_app (창) ─→ fta_read · fta_receive · fta_paste · fta_recompute · fta_compare · fta_batch · fta_plot · fta_draw_graph · fta_draw_event
fta_draw_graph (그림) ─→ fta_frame · fta_acwind · fta_agl · fta_gs_distance · fta_sink_limit · fta_si
fta_recompute (재계산) ─→ fta_gs_distance · fta_verdict_upper · fta_sink_limit · fta_si
fta_read ─→ fta_read_grid · fta_receive · fta_readtext
```

순환 없음, 계산 파일(`fta_recompute` · `fta_frame` · `fta_acwind` · `fta_agl` · `fta_usar`)이 그림 · 창 파일을 부르지 않음.

## 8. 잘 된 점 (지킬 것)

- **정본은 HTML, MATLAB 은 지점을 받아 사이 값만 다시 계산** — 두 구현이 이착륙 지점을 따로 찾다 어긋나는 일이 없음.
- **세 언어 교차 확인**: HTML(JS) · MATLAB · Python 이 같은 예제 기록으로 같은 값을 내는지 CI 가 봄 (`matlab.yml`).
- 도구상자 없이 기본 MATLAB · Octave 둘 다, 창도 `figure` + `uicontrol` 이라 버전을 안 탐.
- 입구가 작음: 사용자는 `fta_read` → `fta_recompute` → `fta_compare` 세 개면 됨.

## 9. 문제 (가치가 큰 순)

1. **설정 기본값이 HTML 과 따로 적혀 있고 이미 어긋남.** MATLAB 이 설정을 읽는 곳 25개가 저마다 기본값을 적음 (`getc(c, 'gsBridge', 1)` · `cfg(c, 'gsBridge', 0)`). HTML `cfg.js` 의 `gsBridge` 기본은 **10** 인데 MATLAB 은 `fta_recompute` 에서 **0**, `fta_draw_graph` 에서 **1** — 한 패키지 안에서도 다름. 기록에 그 설정이 있으면 기록 값을 쓰므로 지금 예제 결과는 같지만, 예전 기록(예제 `sample_record.json` 의 설정은 75개, 지금 HTML 은 124개)을 열면 빠진 설정은 이 기본값으로 계산된다.
2. **판정 항목 이름 · 기록 필드 이름이 글자로 묶여 있음.** `fta_app` 이 판정 줄을 `'지상활주 중 최대 중심선 편차'` · `'최대 측풍'` 같은 HTML 문구로 찾고, `fta_read` 가 기록 필드 수십 개를 이름으로 읽음. 이 약속을 적어 둔 곳이 없어 HTML 에서 문구를 바꾸면 MATLAB 표가 조용히 '-' 가 됨 (지금은 저장소 규칙 문서에 '바꾸지 말 것' 한 줄뿐).
3. **같은 도움 함수가 여러 파일에 복사돼 있음.** `iff` 9곳, `num` 6곳(서로 인자가 다름: `num(x)` · `num(r, f)` · `num(X, r, c)`), `getf` · `getc` 3곳, `cfg` · `overall` · `height` 2곳. 특히 **지면 위 높이 `height`** 는 `fta_acwind` 와 `fta_draw_graph` 에 따로 있고 생김새가 조금 다름 (HTML `evtHeight` 를 두 번 옮겨 적음), **종합 판정 `overall`** 은 `fta_app` · `fta_batch` 에 따로.
4. **그림 파일 안에 계산이 숨어 있음.** `fta_draw_graph` 의 기수 들기(VR) 찾기 `rotation` · 피치 변화율 · 이동평균 · 미분 · GS 누적 거리 · 활공각 편차 · 그림 범위가 그리기 함수와 섞여 있음. 그래서 MATLAB 의 VR 값은 `fta_compare` 에도 `fta_selftest` 손 계산에도 없음 — 그림이 열리는지만 봄 (`fta_selftest` 가 `fta_draw_graph` 를 7번 부르지만 값은 안 봄).
5. **v0.52 판정(이륙 포기 · 복행 · 퍼포이징 · 지상 루프)은 HTML 에만 있음.** MATLAB · Python 어디에도 같은 계산이 없음 (`grep` 0건) — 앞서 '반드시 필요' 로 꼽은 독립 확인이 비어 있는 곳이 여기.
6. `fta_app` 519줄에 창 배치 · 단추 처리 · 판정 표 만들기 · 글자 꾸미기(`pmTxt` · `numTxt` · `clk` …)가 같이 있음. 크기는 아직 다룰 만함.

## 10. 개선안 (가치 ÷ 위험 순, M1 · M2 는 결과 숫자 그대로)

| 안 | 내용 | 얻는 것 | 위험 | 시험 | 크기 |
|---|---|---|---|---|---|
| **M1** | **`matlab/private/` 에 도움 함수 한 벌**: `iff` · `getf` · `str` · `overall` · `height` · 설정 읽기 `cfgv(c, k)` 를 옮김. `private/` 안 함수는 `matlab/` 의 `fta_*` 만 부를 수 있어 사용자 경로를 더럽히지 않고, 호출 모양도 그대로. 인자가 다른 `num` 은 이름을 갈라 (`numField` · `numCell`) 둠 | 복사본 25곳 → 1곳, `height` 두 판이 하나로 | 작음 (Octave 도 `private/` 지원). 지역 함수와 이름이 겹치면 지역 함수가 이기므로 옮긴 뒤 지역 정의를 지워야 함 | `fta_selftest` 78곳 + Python 대조 그대로 통과 | 작음 |
| **M2** | **설정 기본값을 HTML 에서 받음**: `scripts/` 에 `cfg.js` 의 `DEF_CFG` 를 `matlab/fta_defaults.json` 으로 쓰는 작은 Node 스크립트, `cfgv` 가 기록에 없는 키는 이 표에서 읽음. CI 에서 'JSON 이 지금 `cfg.js` 와 같은지' 확인 | 기본값 어긋남(gsBridge 0 · 1 · 10) 없어짐, 설정이 늘어도 MATLAB 은 고칠 곳 없음 | 작음 — 예전 기록을 열 때 빠진 설정 값이 HTML 과 같아짐(그게 맞는 값). 지금 예제 결과는 그대로 | selftest + '기록에서 gsBridge 를 지운 경우' 1곳 추가 | 작음 |
| **M3** | **기록 약속 한 파일**: `matlab/fta_contract.json` (MATLAB 이 읽는 기록 필드 · 판정 항목 이름 목록). HTML 회귀(`tests/run.js`)가 `analysisRecord()` 결과에 그 이름들이 다 있는지, MATLAB selftest 가 `fta_read` 가 그 목록만 읽는지 봄 | HTML 쪽에서 문구를 바꾸면 회귀 시험이 바로 알려 줌 | 작음 | 회귀 1항목 + selftest 1항목 | 작음 |
| **M4** | **그림 속 계산 떼기**: `fta_draw_graph` 의 `rotation` · `pitchRate` · `cumGS` · `glideDev` · `profRange` 를 `fta_speeds.m` (VR · VLOF · V15m · 피치 변화율) · `fta_profile_range.m` 로. 그림은 결과만 그림. `fta_compare` 에 VR · V15m 비교 줄 추가 | MATLAB VR 이 HTML 값과 맞는지 처음으로 확인됨, `fta_draw_graph` 698 → 약 550줄 | 중간 (그림 결과가 바뀌면 안 됨 → 그림에 쓰는 숫자를 옮기기 전후 비교) | 손 계산 VR (피치 계단 자료) + 예제 기록 VR = HTML 값 | 중간 |
| **M5** | **v0.52 판정의 독립 확인**: `fta_usar2.m` (이륙 포기 · 복행 · 퍼포이징 · 지상 루프) + Python `tests/usar2_check.py`, 예제 기록 1개(`usar2_record.json` + 공통 시간축 CSV) | HTML 만 있던 판정 4개를 다른 언어 둘이 다시 계산 | 중간 — 정의 해석이 다르면 차이가 나옴 (그게 이 일의 목적) | CI `matlab.yml` 에 추가 | 큼 |
| M6 | `fta_app` 의 판정 표 만들기(`vdRow` · `findVerdict` · `overall`)를 `fta_verdict_table.m` 으로 | 창 없이 판정 표를 시험 | 작음 | selftest | 작음 |

**추천 순서: M1 → M2 → M3 → M4 → M5.** M1 · M2 · M3 은 하루 안에, 결과 숫자 그대로. M5 는 앞서 '반드시 필요' 로 꼽은 독립 확인이라 구조와 별개로 가치가 큼.

## 11. 하지 않는 게 나은 것

- **`+fta` 패키지로 바꾸기** (`fta.read(…)`) — 사용자 스크립트 · README · 예제의 호출이 다 바뀜. `private/` 로 같은 정리 효과를 얻음.
- **MATLAB 이 이착륙 지점을 직접 찾게 하기** — 정본이 둘이 되어 '어느 쪽이 맞나' 문제가 생김. 지점 찾기 확인은 HTML 단위 시험(`tests/unit`)이 맡음.
- **`fta_selftest` 를 MATLAB Unit Test 틀(`matlab.unittest`)로 옮기기** — Octave 에서 안 돌아 CI 가 깨짐. 파일을 항목별로 나누는 정도만.

## 12. 진행 (MATLAB)

| 단계 | 한 일 (v0.60.0) | 결과 |
|---|---|---|
| **M1** | `matlab/private/` 에 `iff` · `fstr` · `fnum` · `cfgv` · `cfg_default` · `vdoverall` · `evheight` · `nmovmean` · `cderiv` · `nrows` (+ M6 에서 `pmTxt` · `unitTxt` · `numTxt` · `clk`). 파일마다 있던 복사본을 지움 | 복사본 25곳 → 1곳. 그림 · 재계산 결과를 바꾸기 전후로 덤프해 비교 — 같음 |
| **M2** | `scripts/matlab-defaults.js` 가 `cfg.js` `DEF_CFG` (124개) → `matlab/fta_defaults.json`. `cfgv(c, k)` 는 기록에 없는 키를 이 표에서. 단위 시험이 'JSON = DEF_CFG' 를 확인 | `gsBridge` 기본값 0 · 1 · 10 어긋남 없어짐. selftest: 기록에서 `gsBridge` 를 지워도 결과 같음 |
| **M3** | `matlab/fta_contract.json`: MATLAB 이 이름으로 읽는 기록 필드 · 판정 항목. 회귀(사례 10 · 56 · 중량)가 `analysisRecord()` 에, 단위 시험이 HTML 판정 줄 코드에, selftest 가 예제 기록 3개에 그 이름이 다 있는지 봄 | HTML 쪽 이름이 바뀌면 시험이 알려 줌 |
| **M4** | `fta_speeds.m`: VR(HTML `rotationTOn` 과 같은 규칙, 행 사이 보간) · VLOF · V15m · 가속도 / 접지 속도 · 감속도. 그림 · `fta_recompute` · `fta_compare`(VR · VLOF · V15m 줄, v0.43 전 기록은 kt → km/h) 가 씀 | `fta_draw_graph` 698 → 654줄. v0.44 기록 VR 133.2 · VLOF 144 · V15m 144 km/h = HTML, 손 계산 VR 1곳 |
| **M5** | `fta_usar2.m` + Python `tests/usar2_check.py`: 이륙 포기 · 복행 · 퍼포이징 · 지상 루프 · 판정을 따로 다시 계산. 예제 `usar2_case.json` · `usar2_grid.csv` 는 `tests/make_usar2.js` 가 HTML `usar2.js` 로 만듦 (단위 시험 · CI 가 '지금 HTML 과 같은지' 확인) | 값 103개 세 구현 모두 같음 — 활주로는 HTML 에 입력하는 양 끝 위경도(`cfg.runways`)로 남은 활주로 · 중심선 편차 · 복행 지점 · 착륙 방위 차까지 (사용자: 활주로 위치는 직접 입력, HTML 에서 확인) |
| **M6** | `fta_verdict_table.m`: 이착륙 성능 · 판정 표 (`vdRow` · `findVerdict` · `rollRef` 옮김) | `fta_app` 519 → 431줄, 창 없이 표 시험 (selftest 2곳) |

selftest 119 → 127 항목, 단위 시험 61 → 63 항목.


---

# 다시 검토 (v0.64.0 기준, 2026-12-09)

검토만 했다. 코드는 바꾸지 않았다. 숫자는 `wc` · `grep` 과 파일 사이 호출을 세는 작은 스크립트로 쟀다 (같은 이름의 지역 변수 때문에 조금 부풀 수 있음 — 아래 표는 손으로 확인한 것만).

## 13. 지금 모양

- HTML: JS 28개 9,591줄 + `index.html` 592줄 + `style.css` 318줄. 가장 큰 파일 `plot.js` 691줄 (v0.52 의 app.js 4,284줄 → 지금 1,000줄 넘는 파일 없음). 300자 넘는 줄은 `tools.js` 19 · `pptx.js` 17 · `valid.js` 11 · `mapping.js` 10 · `report.js` 10.
- 계산 파일(`core` · `events` · `limits` · `usar2` · `cfg`)은 **core.js 만** 부름 (usar2 → modea 판정 함수 3개는 예외). A ~ E 정리가 지켜지고 있음.
- MATLAB: `.m` 28개 + `private/` 14개, 가장 큰 `fta_draw_graph.m` 675줄 · 지역 함수 37개 (M4 뒤 654 → v0.63 · v0.64 에서 다시 675).
- 시험: 단위(Node, 브라우저 없음) 70항목 · 회귀 73사례 1,256항목 (`tests/run.js` 2,588줄, 한 번에 10분 넘게) · 퍼징 15 · E2E 114 · MATLAB 136.

## 14. 잘 된 점 (지킬 것)

- 사건 찾기 · 판정 숫자 · 이륙 포기 · 복행이 (자료, 설정) 함수라 HTML · MATLAB · Python 세 구현이 같은 값(103개)을 내는지 CI 가 매번 확인.
- 설정 124개가 `CFG_SPEC` 한 표, MATLAB 기본값도 거기서 생성 (`--check`). 내장 활주로도 `RWY_PRESET` 한 곳 → `fta_runways.json`.
- 기록 약속 `fta_contract.json` 을 HTML 회귀 · MATLAB selftest 가 같이 봄.

## 15. 문제 (가치가 큰 순)

1. **이착륙 그림 · 바람 계산이 화면 파일(`tab-trk.js`)에 들어가 있음.** 그림 구간 `profRange` · 자동이륙 구간 `atoSeg` · 이륙 정보 `toInfo` · 좌표 `evtFrame` · AGL `aglOf` · 바람 `evtWind` · AC 25-7D `acWin` · `acWind` 등 약 180줄이 `S.grid` · `S.cfg` 를 직접 읽음. 그런데 **판정(`modea.js` → `acWind`) · 분석 기록(`report.js` → `toInfo` · `acWind` · `rwyElev`) · 도구(`tools.js`)가 이 화면 파일에 기댐** — 계산 → 화면 방향의 역의존. 그래서 v0.63 · v0.64 에서 바꾼 '자동이륙 시작 · EOR ± 216 m · 기준점' 규칙은 단위 시험(Node)으로 못 보고, 브라우저 회귀(사례 67 · 72 · 73)로만 확인됨.
2. **같은 '그림 구간' 규칙이 HTML 과 MATLAB 에 따로 있고, 서로 맞는지 보는 시험이 없음.** `profRange` · `atoSeg` 가 `tab-trk.js` 와 `fta_draw_graph.m` 에 각각. 이번 두 버전에서 둘 다 손으로 고쳤고, MATLAB 시험은 '구간 이름 글자'만 봄 (HTML 값과의 비교 없음). 분석 기록에는 그림 구간이 안 남음.
3. **`modea.js` 가 판정 계산과 조종방식 화면을 같이 가짐.** 377줄, 11개 파일에 기대고 그 중 `renderEvt`(tab-evt) · `showTab`(shell) · `drawPlot`(plot) 같은 화면 함수가 있음. 판정 줄(`verdictRows`)은 보고서 · 발표 · MATLAB 약속이 모두 기대는 핵심인데 화면 코드와 한 파일.
4. **MATLAB 활주로 계산이 세 벌.** 평면 근사 · 이름(n1/n2) · 길이 10 m 규칙이 `fta_frame.m`(pickRunway) · `fta_runways.m` · `fta_usar2.m`(rwyGeom) 에 각각 — v0.64 활주로 폭도 두 곳에 따로 넣어야 했음. Python 도 2벌(`reference.py` · `usar2_check.py`).
5. **회귀 시험이 한 파일 · 한 줄로 길고 느림.** `tests/run.js` 2,588줄 · 73사례가 순서대로 돌아 10분 넘게 걸리고, 사례 하나만 돌리는 방법이 없음. 계산 규칙 확인도 브라우저를 띄워야 하는 곳이 많음 (위 1번).
6. 열 지정 상태(`ref` · `unref` · `readMapping`)를 계산 쪽 `redund.js` · `validity.js` 가 화면 파일 `mapping.js` 에서 부름. 전역 `S` 필드 중 여러 파일이 바꾸는 것: `tsRange` · `res` 4곳, `view` · `curT` · `tsSel` · `extras` · `xyAxes` 3곳 — 대부분 화면 상태라 위험은 낮음.

## 16. 개선안 (가치 ÷ 위험 순)

| 안 | 내용 | 얻는 것 | 위험 · 시험 | 크기 |
|---|---|---|---|---|
| **G** | **이착륙 기하 · 바람 계산을 `evtgeom.js` 로**: 위 함수들을 자료 묶음 D(`dataOf`) 를 받는 판(`profRangeOn(D, e)` · `toInfoOn` · `acWindOn` …)으로 옮기고, `tab-trk.js` 에는 S 를 넘기는 얇은 껍데기만. events.js 다음에 읽음 | modea · report · tools 가 화면 파일에 안 기댐. 자동이륙 구간 · EOR ± 216 m · 기준점 · AC 구간을 **Node 단위 시험(수 초)** 으로 손 계산과 비교 | 낮음 — 이름 그대로 옮기기, 회귀 기대값 고치지 않고 통과. 단위 +8항목 | 중간 (약 180줄) |
| **H** | **그림 구간을 분석 기록에 남기고 MATLAB 이 대조**: `takeoffs[k].plotRange` · `landings[k].plotRange` = {from, to, t0, t1}. MATLAB `fta_draw_graph` 는 자기 계산 구간을 이것과 비교해 다르면 경고, selftest 가 예제 기록에서 같음을 확인 | HTML 규칙을 바꾸고 MATLAB 을 빼먹으면 시험이 알려 줌 (이번 두 버전 같은 경우) | 낮음 — 기록에 필드 추가만 (예전 기록은 필드 없음 → 대조 생략). `fta_contract.json` 에 추가 | 작음 |
| **M7** | **MATLAB `private/rwygeom.m` 한 벌**: 평면 근사 · 이름 · 10 m · 폭을 한 곳에, `fta_frame` · `fta_runways` · `fta_usar2` 가 부름 | 활주로 규칙을 고칠 때 한 곳. 결과 숫자 그대로 | 낮음 — selftest 136 + usar2 103값 그대로 | 작음 |
| **I** | **`modea.js` 나누기**: 판정 줄 · 판정 숫자(`verdictRows` · `usarOn` · `vdUpper` …) → `verdict.js`, 조종방식 탭 그리기 → `tab-mode.js`. 판정 쪽은 화면 함수를 부르지 않게 (`renderEvt` · `showTab` 는 클릭 처리 쪽으로) | 판정 핵심이 화면과 분리, usar2 → modea 의존이 계산 → 계산이 됨 | 중간 — 정적 시험의 전역 충돌 검사 · E2E 가 지켜 줌 | 중간 |
| **J** | **회귀 시험 나누기**: `tests/run.js` 의 사례를 `tests/cases/NN-이름.js` 로 (실행기는 그대로), `npm test -- 72` 처럼 사례만 돌리는 인자 | 한 기능 고칠 때 1분 안에 확인, diff 가 사례 단위 | 낮음 — 항목 수 1,256 그대로 나와야 함 | 중간 |
| K | 열 지정 상태 함수(`ref` · `unref` · `readMapping`)를 `mapping.js` 화면 코드에서 떼어 `mapstate.js` 로 (redund · validity 의 화면 의존 없어짐) | 의존 한 방향 | 낮음 | 작음 |

**추천 순서: G → H → M7 → J → I → K.** G · H · M7 은 각각 하루 안, 결과 숫자 그대로 (H 는 기록에 필드만 더함). G 가 끝나면 H 의 HTML 쪽 값이 단위 시험에서 바로 나오고, 사용자가 이착륙 그림 규칙을 또 바꿀 때 HTML · MATLAB 을 함께 지켜 준다.

## 17. 하지 않는 게 나은 것 (그대로)

- ES 모듈 · 번들러 · 프레임워크 도입 — 단일 HTML · 잠금판 · 오프라인 제약 (위 5장 · 11장).
- MATLAB 이 그림 구간을 기록에서 읽기만 하게 바꾸기 — 독립 확인이 없어짐. H 처럼 '따로 계산 + 대조' 를 유지.
- Python 두 벌을 하나로 합치기 — `reference.py` 는 v0.4x 기록 확인, `usar2_check.py` 는 v0.52 판정용으로 대상이 달라 합쳐 얻는 것이 적음 (활주로 함수만 같이 쓰도록 M7 과 함께 정리 가능).

## 18. 진행 (G · H, v0.65.0)

- **G 완료**: `evtgeom.js` (약 190줄) — `tab-trk.js` 575 → 405줄. 옮긴 함수는 모두 `…On(dat, …)` 꼴이고 전역 `S` · 화면을 읽지 않음 (단위 시험의 vm 에 S · document 가 없어서 쓰면 바로 오류). 화면 쪽 이름(`profCtx` · `toInfo` · `acWind` …)은 한 줄 껍데기로 남겨 다른 파일은 고치지 않음. 이착륙 탭과 분석 기록이 같은 `evtPlotRangeOn` 을 씀. 회귀 기대값은 하나도 고치지 않음.
- **H 완료**: 기록 `plotRange` + MATLAB 대조 (경고 `fta:plotRange`). MATLAB 은 여전히 자기 계산으로 그리고 (독립 확인 유지, 17장), 기록 값은 대조에만 씀.
- 남은 추천 순서: M7 → J → I → K.

# 다시 검토 (v0.65.0 기준, G · H 뒤)

검토만 했다 — 코드는 바꾸지 않았다.

## 19. 지금 모양 (숫자)

- HTML: JS 29개 9,313줄 (v0.64 9,591 → `evtgeom.js` 로 옮기며 줄 정리). 가장 큰 파일 `plot.js` 691 · `ingest.js` 601 · `tools.js` 586. `tab-trk.js` 575 → 405줄.
- 300자 넘는 줄: `tools.js` 19 · `pptx.js` 17 · `valid.js` 11 · `mapping.js` 10 · `report.js` 10 (그대로).
- 선택 의존 `typeof X === 'function'`: `mapping.js` 10 · `report.js` 9 · `modea.js` 8 · `analyze.js` 6.
- MATLAB: `.m` 32개 + `private/` 14개, `fta_draw_graph.m` 692줄.
- 시험: 단위 78 · 회귀 73사례 1,256항목 (`tests/run.js` 2,588줄) · 퍼징 15 · E2E 114 · MATLAB 141.

## 20. 새로 찾은 고칠 점 (동작 · 일치 문제, 가치가 큰 순)

| # | 문제 | 근거 | 영향 | 고치는 법 | 크기 |
|---|---|---|---|---|---|
| **F1** | **측풍 판정이 '그림용 활주로'(추정 활주로 포함)에 따라 달라짐** | v0.63 에서 `evtFrame` 이 판정 활주로(`e.rwy`)가 없을 때 그림용 활주로(`shownRunways()` = 등록, 없으면 **추정**)를 쓰도록 바뀜. 그런데 `evtWind` → `acWind` → `vdXwind` · `xwSpd`(측풍 판정 · Part 2 233(a)) · `acWindRec`(기록 `wind.heading`) 도 이 좌표의 방위를 씀. 주석은 '그림 · 표시에만 씀' | 활주로를 등록하지 않은 자료에서 설정 '활주로 추정' 을 켜고 끄면 측풍 값 · 판정이 바뀔 수 있음. MATLAB `fta_frame` 은 추정 활주로를 모르므로(등록 활주로만) 기록 바람 방위와 MATLAB 재계산이 어긋날 수 있음 | 바람 · 판정 쪽은 판정 활주로 · 활주 방향만 쓰게: `evtWindOn` 이 `evtFrameOn(dat, e, …, { judge: true })` 처럼 그림용 활주로를 빼고 좌표를 받음. 그림만 그림용 활주로. 단위 시험: 활주로 없는 자료 + rws 있음/없음 → 측풍 평균 같음 | 작음 (결과 숫자는 '추정 활주로 + 등록 없음' 자료에서만 v0.62 값으로 돌아감) |
| **F2** | **MATLAB 바람 그래프 가로 범위가 HTML 과 다름** | HTML v0.64: 이착륙 탭 모든 그래프 = 그림 구간(자동이륙 시작 → EOR + 216 m / 진입 EOR − 216 m → 정지). MATLAB `drawWind` 는 아직 옛 창 `win()` (이륙: 이륙시작 − 10 s → 이륙완료 + 15 s, 착륙: 접지 − 40 s → 활주 끝 + 10 s) | 같은 기록을 MATLAB 으로 그리면 바람 그림 구간이 HTML 과 다름 (사용자 요청 '모든 그래프 같은 구간' 이 MATLAB 에선 측면 그림만) | `drawWind` 도 `drawSide` 의 `profRange` 구간을 씀 (+ `rangeCheck`). selftest: 바람 그림 가로 범위 = `Is.range` | 작음 |
| **F3** | 추정 활주로로 그린 이착륙은 MATLAB 그림 구간이 늘 다름 → 경고 | HTML 은 추정 활주로로 'EOR ± 216 m' 구간, MATLAB 은 활주로 없음 → '높이 15 m' 구간. v0.65 대조가 `fta:plotRange` 경고를 냄 (정상 동작이지만 매번 경고) | 사용자가 경고를 오류로 오해할 수 있음 | 기록에 그림용 활주로를 남김: `plotRange.runway = { label, la1, lo1, la2, lo2, est: true }` → MATLAB 이 그 활주로로 그림. 또는 경고 글에 '추정 활주로' 이유를 적음 | 작음 |
| F4 | 바람 표 'AC 25-7D 구간' 은 아직 브레이크 해제부터 | 그래프는 자동이륙 시작부터(v0.63 · 0.64 사용자 요청)인데, 표의 구간 평균 · 돌풍 · 측풍 판정 구간은 AC 25-7D 정의(브레이크 해제 → 50 ft) 그대로 | 그림과 표의 시작점이 다름 — 의도(규정)지만 화면에 설명이 짧음 | **사용자 결정 필요**: (a) 규정대로 두고 표 아래에 '그림은 자동이륙 시작부터, 평균은 AC 정의대로 브레이크 해제부터' 한 줄, (b) 평균도 자동이륙 시작부터 (규정과 다름 — 보고서에 밝혀야 함) | 작음 |
| F5 | 판정 · 기록이 같은 바람 계산을 여러 번 | `acWind(e)` 를 `vdXwind` · `xwSpd` · `acWindRec` · `eventWind` · 바람 그래프가 각각 다시 계산 (이착륙 하나에 4~5번, 매번 `shownRunways()` 도 다시 만듦) | 지금 자료 크기에선 체감 없음 (perf 38/38). 이착륙 100회 · 50 Hz 에선 분석 기록 만들 때 늘어남 | `e._acw` 에 한 번 기억 (분석 다시 돌리면 e 가 새로 생기므로 안전). perf 로 전후 비교 | 작음 |
| F6 | 그림용 활주로 기억(`e._dispRwy`)이 활주로를 바꿔도 그대로 | 분석을 다시 돌리지 않고 설정에서 활주로를 더하거나 지우면 이착륙 탭은 예전 그림용 활주로로 그림 | 작음 (분석 다시 돌리면 풀림) | 활주로 목록이 바뀌면 `_dispRwy` 지우기 (`renderRunwayUI` 저장 때) | 작음 |

## 21. 남은 구조 개선안 다시 보기 (가치 ÷ 위험 순)

| 안 | 지금 판단 | 내용 · 얻는 것 | 크기 |
|---|---|---|---|
| **M7** | 그대로 유효 · 1순위 | MATLAB 활주로 계산 3벌(`fta_frame` pickRunway · `fta_runways` · `fta_usar2` rwyGeom) → `private/rwygeom.m` 한 벌. F3 을 고칠 때(기록의 그림용 활주로를 MATLAB 이 쓰기) 이 한 곳만 고치면 됨 | 작음 |
| **I′** (I 를 줄임) | 범위를 좁혀 2순위 | G 덕분에 `modea.js` 의 측풍 판정(`vdXwind` · `xwSpd`)이 `acWindOn(D, e)` 로 바로 갈 수 있음 → `typeof acWind` 선택 의존 2곳과 숨은 `S.grid` 읽기가 없어지고 판정 숫자 전체가 (자료, 설정) 함수가 됨 (F1 과 같이). 판정 줄 · 조종방식 화면을 파일로 나누는 원래 I 는 그 뒤 | 작음 → 중간 |
| **J** | 유효 · 3순위 | `tests/run.js` 2,588줄 · 73사례 · 10분 넘게 → `tests/cases/NN-이름.js` + `npm test -- 72`. 이번 G · H 작업에서도 회귀 한 번에 10분 이상 기다림 | 중간 |
| **K** | 유효 · 낮음 | 열 지정 상태(`ref` · `unref` · `readMapping`)를 `mapping.js` 화면에서 떼기. `mapping.js` 선택 의존 10곳이 가장 많음 | 작음 |
| L (새) | 낮음 | 긴 줄 정리 — `tools.js` 19 · `pptx.js` 17 줄이 300자 넘음. 동작 바뀜 없는 줄 나누기, diff 를 읽기 쉽게. 다른 일로 그 파일을 고칠 때 같이 | 작음 |

## 22. 추천 순서

1. **F1 + I′** (측풍을 판정 활주로 기준으로 되돌리고 `modea` 측풍 판정을 `acWindOn(D, e)` 로) — 판정 값의 정확성 문제라 가장 먼저. 단위 시험으로 '그림용 활주로가 판정에 안 섞임' 을 못박음.
2. **F2** (MATLAB 바람 그래프 구간 = HTML) — 사용자 요청(v0.64)을 MATLAB 에서도 마저.
3. **M7 → F3** (MATLAB 활주로 한 벌 → 기록의 그림용 활주로로 그림, 경고 없어짐).
4. F4 — **사용자 결정: 그대로** (AC 25-7D 정의 유지: 이륙 브레이크 해제 → 50 ft, 착륙 50 ft → 완전 정지. 자동착륙 방식 값과는 무관). F5 · F6 은 작은 정리라 위와 함께.
5. 그 뒤 J → K → L.

## 23. 진행 (v0.66.0)

- **F1 완료**: `evtFrameOn(…, judge)` — 바람(`evtWindOn`)은 판정 활주로 · 활주 방향만. 단위 시험으로 고정 (고치기 전 코드에서 실패 확인).
- **F2 완료**: MATLAB 바람 그림 = 측면 그림과 같은 구간 (`sideCtx`), 기록 plotRange 대조.
- 남은 순서: I′(modea 측풍 판정을 `acWindOn(D, e)` 로) → M7 + F3 → F5 · F6 → J → K → L.

## 24. 진행 (v0.67.0)

- **I′ 완료**: `vdXwindOn` · `xwSpdOn` (modea → evtgeom 계산 → 계산 방향). 원래 I(판정 줄 · 조종방식 화면 파일 나누기)는 남음.
- **M7 완료**: `matlab/private/rwygeom.m` — MATLAB 활주로 규칙은 이 한 곳 (Python 2벌은 그대로).
- **F3 완료**: 기록 `plotRange.runway` + `fta_frame(…, 'draw')`.
- 남은 순서: F5 · F6 (작은 정리) → J → I → K → L.

## 25. 진행 (v0.68.0)

- **F5 · F6 완료**: `acWindOn` 기억 (`e._acw`), 그림용 활주로 기억은 활주로 목록 열쇠로.
- **J 완료**: `tests/regress/NN.js` 70개 + 실행기 `tests/run.js` 162줄. 사례 사이 자료 (`night` 3→4 · `IDENT` 13→15 · `cryptic` · `wantMap` 15→16~18 · 28 · `toolFlight` · `toolMore` 21→22~26 · `rec1` 1→10)는 `T.shared` 와 `needs` 로 드러냄. 순서는 예전 그대로 (브라우저 저장소를 이어 쓰는 사례가 있어서).
- **I 완료**: `verdict.js` (판정 계산) · `tab-verdict.js` (판정 화면) · `modea.js` (접지점 분산 · 자료 끊김). 계산 파일 → 화면 파일 호출 없음 (단위 시험 vm 에 document 없이 읽힘).
- **K 완료**: `mapstate.js`. `redund.js` · `validity.js` 의 남은 화면 의존은 자기 화면 표에서 쓰는 `headerOptions` (화면 → 화면) 뿐.
- **L 완료 (부분)**: 문장을 이은 긴 줄만 나눔. 남은 300자 넘는 줄은 HTML · XML 글자열 (나누면 결과 글이 바뀜) — 손으로 고칠 때 `+` 로 이어 쓰는 쪽으로 같이.
- 이 검토의 개선안은 모두 끝. 다음 검토 때 다시 재기.

## 26. 다시 검토 (v0.68.0 뒤) — 깊게 만들 후보 7개와 1번 계획

후보 (가치 순): 1 분석 기록 만들기 · 2 설정·프로필 저장 (`fta.cfg` 9파일 33곳, 칸 배치 키 목록 5곳) · 3 신호 만들기 (`S.sig` 쓰는 파일 5개, 날짜 맞춤 단위 시험 없음) · 4 열 지정 상태 (쓰기 5파일 약 25곳, `uDef` 규칙 4곳) · 5 사건 묶음·판정 표 입력 (단위 시험 D 에 `at` 없음 → 위치 메움 경로 미시험) · 6 MATLAB 그림/계산 분리 + 기록 읽기 한 곳 (`fta_draw_graph.m` 706줄 · 분기 143, `cumGS` 가 공백 잇기 안 씀, `takeoffInfo` 등 약속 밖 필드) · 7 언어별 같은 계산 차이 잡기 (예제 기록 v0.35~0.44 고정, `make_sample.js --check` 없음, FTA1 인코더 두 벌, `fta_selftest.m` 417줄 한 함수).

### 26.1 1번 분석 기록 — 문제

- `analysisRecord` → `currentProfile()` → `readMapping()` · `cfgFromUI()`: 기록을 내보내기만 해도 화면 값이 `S.map` · `S.cfg` 로 다시 써짐. 데이터 탭에서 고치고 다시 분석 안 했으면 결과(옛 설정)와 기록 `profile.cfg`(새 설정)가 어긋남.
- 즉시 적용 처리기(`main.js:381`)의 `cfgFromUI()` 가 설정 칸 99개 전부를 읽음 → 이벤트 탭 칸 하나만 바꿔도 분석 안 한 데이터 탭 값이 판정에 섞임.
- `report.js` 의 `typeof` 9곳 · `try/catch → null` 2곳: 조각이 빠지면 기록에서 말없이 빠짐.
- 약속 파일에 MATLAB 이 읽는 `takeoffInfo` · `speeds` · `criteria.*` · `wind.head` · `gridInfo.*` · `testInfo.no` 가 없고, 확인은 위 칸만.

### 26.2 정한 것 (grill 질문 1~11)

| # | 정함 |
|---|---|
| 1 | 후보 1번부터 |
| 2 | 기록 `profile` = 결과를 만든 분석 때 설정 (`S.anaProf`) |
| 3 | `cfgFromUI(root)` 범위 읽기 — 즉시 적용 칸은 자기 탭만, `S.anaProf.cfg` 는 [분석] · 즉시 적용 두 곳에서만 갱신 |
| 4 | 두 단계: 1단계 조립 `recordOn(parts)` + 약속 시험, 2단계 조각을 하나씩 순수 함수로 |
| 5 | 결과에 영향 있는 `cfg`(view 아님) · `mapping` 은 분석 때 값, `view` 설정 · 모드 이름 · 칸 배치 · 시험 정보 · 표시는 내보내는 순간 값. 기준은 `CFG_SPEC.view` 하나 |
| 6 | 조각 실패 → 그 항목 `null` + 기록 맨 위 `missing: [{field, error}]` + 알림 한 줄. 시험 자료에서는 `missing` 비어야 함. MATLAB 은 있으면 경고 |
| 7 | 1단계에 약속 채우기: MATLAB 이 읽는 필드를 약속에 넣고, 재귀 확인 (Node · MATLAB), "`.m` 이 읽는 이름 ⊆ 약속" 검사 |
| 8 | 약속 필드마다 생긴 버전 — 기록 `appVersion` 이 그 이상일 때만 필수. 이름만 적힌 것은 처음부터 |
| 9 | `cfgFromUI` = `cfgReadUI(root)`(읽기만) + 적용. `readMapping` 도 같게. 화면 값 ≠ 분석 때 값이면 [분석] 옆 · 기록 내보낼 때 "설정 바뀜 — 다시 분석 (n개: …)" |
| 10 | v0.69.0 구조만 (`recordOn` · `missing` · 버전 약속 · 재귀 확인 · 읽는 이름 검사, 회귀 기대값 그대로) → v0.70.0 동작 (`cfgReadUI` · `S.anaProf` · 범위 읽기 · 알림, 새 회귀 사례 2개) |
| 11 | 2단계 순서: `resultsOn(dat, ev)` → `flightList` · `testInfo` 계산 파일로 → `verdictRowsOn` (+ `eventUnc` 계산 부분) → redund · validity · limits 기록 조각. `tools.js` 보정 · 자취 · 정상 구간은 따로 후보로 |

### 26.3 진행 (v0.69.0)

- **1단계 구조 부분 완료** (결정 4 · 6 · 7 · 8 · 10): `record.js` `recordOn(parts, meta)` · `recTry` — 조각 오류는 `missing` 에, `report.js` 의 `typeof` 9곳 · 조용한 `catch` 2곳 없앰. `fta_contract.json` `fields` (경로 → 생긴 버전 228개) · `notRecord` (이름이 겹치지만 기록이 아닌 것 15개, 이유 적음). 확인: `tests/contract.js` (HTML 회귀 · 단위), `matlab/private/contract_missing.m` (자체 시험), MATLAB 이 읽는 이름 ⊆ 약속 (단위). 회귀 기대값은 고치지 않음.
- 이름 검사의 한계: `.m` 글에서 `.이름` · `'이름'` 을 찾는 방식이라 경로가 아니라 이름 단위 — 같은 이름이 기록 두 곳에 있으면 한쪽만 약속에 있어도 통과. 예제 기록에 없는 키는 모르므로, 새 칸은 예제 기록을 다시 만들 때(후보 7 `make_sample.js --check`) 같이 잡힘.
- 다음: v0.70.0 (결정 2 · 3 · 5 · 9 — `cfgReadUI` · `S.anaProf` · 즉시 적용 칸 범위 · "설정 바뀜" 알림, 동작 바뀜).

### 26.4 진행 (v0.70.0)

- **1단계 동작 부분 완료** (결정 2 · 3 · 5 · 9). 구현하며 바꾼 것: 결정 2 의 "분석 때 설정 복사본" 을 설정에는 쓰지 않고 **`S.cfg` = 결과에 쓰인 설정** 이라는 규칙으로 바꿈. 까닭: `S.cfg` 는 판정 탭 기준 칸 · 자동이륙 방식 단추 · 불확도 칸 등 10곳 남짓에서 바로 바뀌어 곧바로 판정에 쓰이므로, 분석 때 복사본을 기록에 쓰면 반대로 기록이 옛 값이 됨. 화면 값을 `S.cfg` 에 넣는 곳을 [분석] · 바로 적용 칸(자기 영역만) 둘로 줄여 규칙을 지킴. 열 지정은 바꾸는 즉시 `S.map` 에 들어가므로 분석 때 복사본 `S.anaMap` 을 씀.
- 남은 틈: 활주로 목록 가져오기 · 계산식 · 공역처럼 `S.cfg` 를 바로 바꾸지만 결과는 다시 분석해야 바뀌는 곳은 알림에 안 잡힘 (화면 = `S.cfg` 라서). 2단계 때 이 칸들을 '분석 때 적용' 으로 모으는 것을 검토.
- 다음: 2단계 (결정 11) — `resultsOn(dat, ev)` → `flightList` · `testInfo` 계산 파일로 → `verdictRowsOn` → redund · validity · limits 기록 조각.

### 26.5 진행 (v0.71.0) — 2단계 첫 조각

- `resultsOn(D, X, miss)` (record.js): 결과 칸 계산이 전역 S 없이 돎 → Node 단위 시험 6항목. 아직 S 를 읽는 계산은 X 로 넘겨받음 (unc · speeds · attitude · dynamics · modeName · redundancy · dataValidity · exceedances · rejectGoAround) — 다음 조각에서 하나씩 D 를 받게 바꾸면 X 에서 빠짐.
- `flightListOn(ev)` 를 계산 파일로 (결정 11 의 두 번째 조각 일부). `testInfo` 는 다음.
- 다음 조각: `testInfo` 정리 → `verdictRowsOn` (+ `eventUnc` 계산) → redund · validity · limits 기록 조각.

### 26.6 진행 (v0.72.0) — 시험 정보 · 불확도

- `testInfoOn(raw)` + `TI_FIELDS` 를 record.js 로 (tab-verdict.js `testInfo()` 는 저장소 읽기와 `S.testInfo` 담아 두기만).
- 불확도 계산 `eventUncOn(D, e)` (valid.js): D = {grid, sig, cfg} 만 읽음. 같이 `sigPeriodOn(sig, k)` · `wowPeriodOn(D)` · `gsGapOn(grid, cfg, a, b)` (core.js). S 쪽 `eventUnc(e)` 는 `e._unc` 담아 두기만 — 순수 함수는 이벤트를 고치지 않음.
- valid.js 를 Node 단위 시험 vm 에 넣음 (맨 위에 화면 · S 를 건드리는 문장이 없음을 vm 이 확인). 단위 +7.
- 다음 조각: `verdictRowsOn(D, …)` — verdict.js 판정 줄이 S 를 25곳 읽음 (S.cfg 13 · S.ev 10 · S.sig 5 · S.grid 2 · S.quality · S.filter). 불확도는 이제 `eventUncOn` 으로 넘길 수 있음. 그 뒤 redund · validity · limits 기록 조각.

## 27. 다시 검토 (v0.73.0 뒤, 2026-12-10)

### 27.1 잰 숫자

| 항목 | 값 |
|---|---|
| HTML 파일 | 스크립트 34개 + `index.html`, 10,274줄 · 829 KB. 가장 큰 파일: plot.js 691줄 (56 KB) · tools.js 637줄 (63 KB) · ingest.js 601줄 · icd.js 549줄 |
| 300자 넘는 줄 | 121줄 (tools 17 · pptx 16 · valid 11 · mapping 10 — 대부분 HTML · XML 글자열) |
| 계산 파일 → 화면 파일 호출 (함수 부르기 기준) | 4곳만: verdict.js → `eventUnc` (valid.js 껍데기) · `rollRefTxt` (ingest.js), record.js → `modeName` (X 로 넘김), mapstate.js → `cleanRes` · `resTab` (icd.js). core · cfg · events · limits · usar2 · evtgeom · fuel 은 0 |
| 파일 둘이 서로 부름 | 29쌍. 대부분 화면끼리 (shell.js 가 10쌍 — 탭 전환 · 다시 그리기 허브). 계산 쪽은 usar2 ↔ verdict 1쌍 |
| 계산 파일의 전역 S 읽기 | verdict.js 31 (S.cfg 13 · S.ev 10 · S.sig 5 · S.grid 2 · S.quality · S.filter), limits.js 30 · usar2.js 23 · core.js 34 (대부분 `xxxOn` 옆 껍데기), fuel · evtgeom · record · cfg 0 |
| `S.sig` 를 쓰는 파일 | 5개: analyze · main · tools (`derivedAdd`) · redund (#1/#2 합친 신호) · validity (무효 · 고정 구간 잘라 냄) |
| `saveLS('fta.cfg')` | 31곳 · 8파일 (geo · main · mapping · redund · tab-verdict · tools · valid · validity) |
| `typeof X === 'function'` 선택 의존 | 16파일 47곳 (verdict 5 · mapping 9 · analyze 6) |
| `resultsOn` 의 X (아직 S 를 읽는 계산) | 9개: unc · speeds · attitude · dynamics · modeName · redundancy · dataValidity · exceedances · rejectGoAround |
| Node 단위 시험 vm | 13파일 (core · events · params · geo · cfg · valid · modea · verdict · limits · usar2 · evtgeom · fuel · record), 122항목. redund · validity · mapstate 는 vm 밖 |
| MATLAB | `.m` 32개 + private 16개, 4,049줄. 가장 큰 것: fta_draw_graph.m 706줄 (함수 40), fta_app.m 433, fta_selftest.m 424, fta_usar2.m 415. 연료 소모 재계산 없음 |

### 27.2 좋아진 것 (v0.68 → v0.73)

- 새 계산 파일 `record.js` · `fuel.js` 는 처음부터 (자료, 설정) → 결과이고 S · 화면을 읽지 않음 — Node 에서 바로 시험됨.
- 계산 → 화면 호출이 4곳으로 줄었고, 그중 3곳은 이미 순수 함수가 있어 연결만 바꾸면 없어짐.
- 분석 기록은 `recordOn` 조각 + `missing` + 버전 약속으로 한 입구.

### 27.3 찾은 문제

1. **상태 신호 구간 나누기가 세 벌.** 원본 샘플에서 값이 바뀔 때 나누는 같은 반복문이 `ingest.js sysModeStats` 와 `fuel.js modeSegsOn` 에 글자 그대로 두 번 (v0.73 에서 생김). 공통 시간축 기준으로는 `ingest.js computeModes` (`S.modes.segs`) 와 `evtgeom.js atoSegOn` 이 따로. 정의도 조금 다름: 연료 표 비행 전체 시작 = 기록 전체에서 첫 자동이륙 구간 시작, 이착륙 탭 = 이륙 순간 앞 120 s 안의 가장 가까운 자동이륙 구간 — 이륙 앞에 자동이륙 방식을 켰다 끈 적이 있으면 두 시작이 다름.
2. **`resultsOn` 의 X 9개 중 3개는 이미 순수 함수가 있음**: `eventUncOn` (v0.72) · `evSpeedsOn` (verdict.js) · `evAttitudeOn` (limits.js). 연결만 바꾸면 X 가 6개로.
3. **판정 줄 `verdictRows` 가 S 를 31곳 읽음** — v0.72 다음 조각으로 정해 둔 것 (§26.6). `typeof eventUnc` · `rollRefTxt` 화면 호출도 여기.
4. **`S.sig` 를 분석 뒤 여러 파일이 고침.** redund 는 #1/#2 합친 신호를, validity 는 무효 구간을 잘라 낸 신호를 `S.sig` 에 바로 씀 → 순서가 결과를 바꿈 (validity 가 먼저 잘라야 redund 가 맞게 합침). 이 두 파일이 단위 시험 vm 밖인 까닭도 이것.
5. **설정 저장이 8파일 31곳.** 계산 파일 valid.js 에도 화면 처리기 안의 `S.cfg[...] = …; saveLS` 가 있음 (valid.js 337). 저장 꼴 · 범위 자르기가 곳마다 다름 (§26 후보 2 그대로).
6. **MATLAB 쪽**: `fta_draw_graph.m` 706줄 · 함수 40 (§26 후보 6 그대로), 연료 소모 재계산 `fta_fuel.m` 은 설계대로 다음 버전 — 만들 때 HTML 과 같은 구간 · 밀도 식을 쓰는지 대조할 장치가 필요.

### 27.4 개선안 (가치 ÷ 위험 순)

| # | 안 | 범위 | 얻는 것 | 위험 · 시험 | 크기 |
|---|---|---|---|---|---|
| 1 | **상태 신호 구간 한 벌** | `modeSegsOn` 을 core.js 로, `sysModeStats` 가 그것을 씀. 연료 표 자동이륙 시작 정의를 이착륙 탭과 맞출지는 사용자 결정 (맞추면 숫자 바뀔 수 있음 → 다른 버전으로) | 같은 반복문 하나, 다음 구간 계산도 같은 함수 | 결과 그대로 — 회귀 · 단위 기대값 고치지 않고 통과 | 작음 (반나절) |
| 2 | **X 줄이기** | record.js `resultsOn` 이 `eventUncOn` · `evSpeedsOn` · `evAttitudeOn` 을 D 로 바로 부름, report.js X 에서 3개 뺌 | 기록 결과 칸이 더 많이 S 없이 — 단위 시험으로 기록 속도 · 자세까지 | 결과 그대로. 단위 +2 (속도 · 자세 기록 칸 손계산) | 작음 |
| 3 | **`verdictRowsOn(D)`** (§26.6 다음 조각) | verdict.js 판정 줄을 D = {grid, sig, cfg, ev, quality, filter} 로, `eventUnc` → `eventUncOn`, `rollRefTxt` 계산을 verdict 쪽으로 | 판정 표 전체가 Node 에서 시험됨, 계산 → 화면 호출 0 에 가까워짐 | 판정 숫자 그대로. 판정 줄이 길어 하루 남짓 | 중간 |
| 4 | **신호 고치기 한 곳** | validity · redund 가 `S.sig` 를 바꾸는 대신 바뀐 신호 목록을 돌려주고 analyze.js 가 정한 순서로 넣음 | 순서 버그 막음, 두 파일을 단위 vm 에 | 분석 순서를 건드림 — 회귀 사례 58 (이중 계통) · 59 (유효 비트 → 이중 계통) 로 확인 | 중간 |
| 5 | **설정 저장 한 곳** | `cfgSet(k, v)` (범위 자르기 · 저장 · '다시 분석' 알림) 하나로 31곳 | 범위 · 저장 꼴 일치, v0.70 알림 틈(§26.4) 메움 | 화면 처리기 8파일 — E2E 로 확인 | 중간 |
| 6 | **MATLAB `fta_fuel.m` + 대조** | 기록 `results.fuel` 과 공통 시간축 CSV 로 다시 계산해 줄마다 비교 (fta_compare 에 연료 줄), 예제 기록에 fuel 칸 | 연료 표를 두 언어로 확인 — 사용자가 원하는 다음 단계 | 새 기능, MATLAB 자체 시험 + 종단 시험 | 중간 |

`fta_draw_graph.m` 나누기 (§26 후보 6) 는 그대로 남김 — 지금 고칠 일이 없으면 위험 대비 얻는 것이 작음.

### 27.5 추천 순서

1 → 2 (같은 날, 숫자 안 바뀜) → 6 (사용자가 기다리는 기능) → 3 → 4 → 5. 1번의 '연료 표 자동이륙 시작 정의 맞추기' 는 숫자가 바뀔 수 있어 따로 물어서 정함.

### 27.6 진행 (v0.73.1) — 안 1 · 2

- **안 1**: `modeSegsOn` 을 core.js 로, `sysModeStats` 가 씀 (같은 반복문 두 벌 → 한 벌). 연료 표 자동이륙 시작 정의(기록 전체의 첫 구간)는 사용자 결정 전이라 그대로 — 이착륙 탭(`atoSegOn`, 이륙 앞 120 s 안 가장 가까운 구간)과 맞출지는 따로.
- **안 2**: `resultsOn` 이 `eventUncOn` · `spRecOn` · `attRecOn` 을 D 로 부름. X 9 → 6개 (dynamics · modeName · redundancy · dataValidity · exceedances · rejectGoAround). `spRec` · `attRec` 은 화면용 껍데기로 남음 (`attRec` 은 `e._att` 기억 사용). 단위 시험이 기록 speeds 속 약속 경로까지 확인.
- 다음 후보: 안 6 MATLAB `fta_fuel.m` → 안 3 `verdictRowsOn` → 안 4 → 안 5.

### 27.7 진행 (v0.74.0) — 안 6 + 연료 구간 정의

- 사용자 결정: 연료 '비행 전체' 시작 · 끝을 이착륙 탭 방식(이착륙에 이어진 자동이륙 · 자동착륙 구간)으로. `fuelWindowOn` 이 공통 시간축 `grid.v.mode` 에서 찾음 (설정 값이 있으면 `atoSegOn` 과 같은 칸 — 단위 시험이 확인).
- **안 6**: MATLAB `fta_fuel.m` (재계산) · `fta_compare` 연료 줄 · 예제를 HTML 로 만드는 `make_fuel.js --check`. 체계모드 구간은 HTML 이 원본 샘플, MATLAB 이 공통 시간축이라 끝이 한 칸 안에서 다름 — 허용 범위로 둠 (HTML 을 공통 시간축으로 바꾸면 정확히 같아지지만 체계모드 표 · 개요와 정의가 갈라져 그대로 둠).
- MATLAB `jsondecode` 가 예약어 필드 `end` 를 `xEnd` 로 바꾸는 것을 처음 만남 — `contract_missing` 에 처리 넣음. 앞으로 기록 칸 이름에 MATLAB 예약어(end · for · if …)를 새로 쓰면 MATLAB 쪽에서 이름이 바뀜.
- 다음 후보: 안 3 `verdictRowsOn` → 안 4 신호 고치기 한 곳 → 안 5 설정 저장 한 곳.

### 27.8 진행 (v0.74.1) — 안 3 · 4 · 5

- **안 3 `verdictRowsOn(D)`**: 판정 표 전체가 D = `dataOf()` + `ev` · `quality` 로 돎. 고를 수 있는 기억 함수 `unc` · `att` · `dyn` · `exc` 를 D 에 주면 화면에서 이미 계산한 값을 다시 쓰고, 없으면 `eventUncOn` · `evAttitudeOn` · `ldDynOn` · `excResultOn` 으로 계산 (단위 시험이 두 길의 결과가 같음을 확인). `rollRefTxtOn` 을 verdict.js 로 옮겨 계산 → 화면 호출 `eventUnc` · `rollRefTxt` 가 없어짐. 줄 함수 4개는 `…RowsOn(…, D)`. `usarOn` · `sinkLim` · `asCalTxt` · `windU` 는 설정을 인자로 받음 (기본은 `S.cfg`).
- **안 4 `sigFixOn(D)`**: `validityOn` · `redundancyOn` 이 고치는 중인 사본에서 일하고 바뀐 신호 `put` 과 결과표를 돌려줌. 순서(유효 비트 · 값 고정 → 이중 계통)는 `sigFixOn` 한 곳, `S.sig` 에는 `runAnalysis` 가 한 번 넣음. 단위 시험이 '순서를 바꾸면 결과가 다름' 을 손계산으로 고정. 화면 부분은 mapping.js 로 → redund.js · validity.js 가 단위 vm 에 들어감 (vm 15파일).
  - 남은 것: 값 고정 판단(`frzMovingOn`)의 보간 공백이 아직 **이전 분석의 공통 시간축 간격**(`S.grid`)을 씀 — 처음 분석과 두 번째 분석에서 공백 기준이 조금 다를 수 있음. 숫자를 바꾸지 않으려고 그대로 두었고, 다음 버전에서 신호 간격만 쓰도록 바꿀지 결정 필요.
- **안 5 `cfgSet(o, {rerun})`**: 설정 저장 31곳 → 1곳. `cleanCfg` 로 범위 · 꼴을 맞춤. `rerun` 칸(활주로 목록 · 이중 계통 규칙 · 유효 비트 값 · ICD 분해능)은 분석 때 설정 사본 `S.anaCfg` 와 달라지면 '다시 분석' 알림 (§26.4 틈 메움). 이 과정에서 `cleanCfg` 가 활주로 폭(v0.64)을 버리던 결함을 찾아 고침.
- 다음 후보: `fta_draw_graph.m` 나누기 (§26 후보 6), 위 값 고정 공백 기준 정리.

## 28. 다시 검토 (v0.75.0 뒤, 2026-12-11) · 진행 (v0.75.1)

### 28.1 잰 숫자 (v0.75.0)

| 항목 | 값 |
|---|---|
| HTML | 스크립트 35개 + `index.html`, 10,564줄. 가장 큰 파일: tools.js 697줄 (v0.73 637 → 연료 · 비행 성능 화면이 붙어 계속 커짐) · plot.js 691 · ingest.js 591 |
| 300자 넘는 줄 | 130줄 (tools 25 · pptx 16 · mapping 13 · valid 11) |
| 계산 파일 → 화면 함수 호출 | valid.js 가 11개 (`showTab` · `download` · `renderTool` · `analysisRecord` · `cfgSet` …) — 검증 · 사용성 화면이 계산 파일 안에 있어서. 그 밖에 modea.js → plot.js 4 (접지점 분산 · 데이터링크 그림), redund · validity → mapstate (열 참조 풀기) · cfgSet (규칙 저장) |
| 계산 파일의 전역 S 읽기 | core 34 · modea 32 · validity 32 · limits 28 · redund 23 · usar2 17 · verdict 14 · valid 10 (대부분 `xxxOn` 옆 껍데기), fuel · perf · record · evtgeom · cfg 0 |
| 정적 검사 | 오류 0, 경고 11 (모두 no-shadow: 바깥 이름을 가리는 지역 변수), 길이 · 깊이 · 매개변수 초과 15 (main.js `init` 233줄이 가장 큼), 순환 복잡도 20 초과 78 |
| MATLAB | `.m` 4,704줄, 가장 큰 것 fta_draw_graph.m 706 (§26 후보 6 그대로) |

### 28.2 개선안과 진행

| # | 안 | 결과 (v0.75.1) |
|---|---|---|
| 1 | valid.js 의 검증 · 사용성 화면을 `tool-valid.js` 로 | 했음. valid.js 343 → 84줄, 계산 → 화면 호출 11 → 0 (남은 것은 불확도 · 설정 차이) |
| 2 | tools.js 의 연료 · 비행 성능 화면을 `tool-perf.js` 로 | 했음. tools.js 697 → 598줄. 다음 계산 기능 화면도 tool-*.js 로 따로 두면 tools.js 가 다시 커지지 않음 |
| 3 | main.js `init` 나누기 | 했음. 등록 순서 그대로 4개 함수 — 같은 요소 · 같은 이벤트의 처리기 순서가 바뀌지 않게 |
| 4 | 정적 경고 0 | 했음. 이름만 바꿈 (11 → 0) |
| 5 | modea.js 의 그림 두 개(접지점 분산 · 데이터링크)를 화면 파일로 | 남김 — 작고(100줄) 지금 고칠 일이 없음 |
| 6 | 값 고정 판단 `frzMovingOn` 의 공백 기준을 이전 분석 `S.grid` 대신 신호 간격으로 (§27.8) | 남김 — 처음 분석과 다시 분석의 결과가 조금 달라질 수 있어 숫자가 바뀜. 따로 결정 |
| 7 | `fta_draw_graph.m` 나누기 | 남김 (§26 후보 6) |

검증: 회귀 · 단위 · 퍼징 · E2E 기대값을 고치지 않고 통과, MATLAB 점검 통과.

## 29. 다시 검토 (0.77.0 + MATLAB 범례 뒤, 2026-12-12) — 구조 · 그래프 · 열 지정 · 정보 표시

검토만 (코드 그대로). 예제 자료(`btnSample`)를 1500 × 2400 화면에서 분석해 탭마다 찍고, 그래프 객체(칸 · 선 · 범례 · 축 범위)를 브라우저에서 읽어 확인함.

### 29.1 잰 숫자

| 항목 | 값 |
|---|---|
| HTML | 스크립트 36개 + `index.html`, 10,642줄. 큰 파일: plot.js 703 · tools.js 598 · ingest.js 591 · icd.js 549 |
| 300자 넘는 줄 | 132 (tools 18 · pptx 16 · mapping 13 · tool-valid 11 · report 9) |
| `typeof X === 'function'` | 38곳 (v0.73 47 → 줄어듦), mapping.js 10 이 가장 많음 |
| 계산 파일의 전역 S 읽기 | modea 32 · validity 32 · core 34 · limits 28 · geo 27 · redund 23 (대부분 `xxxOn` 옆 껍데기), fuel · perf · record · evtgeom · cfg · params 0 |
| MATLAB | `.m` + private 25개 5,372줄. `fta_draw_graph.m` 897줄 · 함수 48 (v0.73 706 → v0.77 시간 그래프 · 위치도로 계속 커짐) |
| 탭별 그래프 (예제) | 개요 2 · 시간 1 (6축 · 선 11 · 범례 끔) · 비행경로 3 · 이착륙 5 (시간 그래프 1118 px · 8축) · 품질 2 · 비행 성능 2 |
| 화면 길이 (main 스크롤 높이) | 자료 · 열 지정 2,377 px · 이착륙 4,772 px · 품질 4,091 px |

### 29.2 찾은 문제

**그래프**
1. **HTML 범례가 자료를 가림 (확인됨).** `shell.js placeLegend` 는 항목 6개 이하면 언제나 오른쪽 위(`tr`) 고정. 비행 성능 상승 그래프: 두 번째 고도 칸 점 (5.00 m/s, 375 m) 이 축 오른쪽 위 끝에 있어 범례 밑에 숨음 (축 x 4.84 ~ 5.01, y 211 ~ 387, 범례 0.99/0.99 오른쪽 위). 또 `tool-perf.js` 가 범례를 아래(`orientation 'h', y −0.25`)로 두라고 줬는데 `placeLegend` 가 덮어씀 — 의도와 다른 결과. MATLAB 은 `ftlegend` 로 고쳤지만 HTML 은 같은 장치가 없음.
2. **같은 신호가 그림마다 · HTML 과 MATLAB 에서 색이 다름.** HTML 은 선 순서대로 8색을 돌려 씀(`SERIES_COLORS` colorway) → 개요에서 EAS 보라 · GS 빨강, 이착륙 바람에서 정풍 주황. MATLAB 은 신호별 고정 색(`ftstyle.m`: GS 파랑 · EAS 주황 · 정풍 파랑 · 측풍 빨강). 두 프로그램 그림을 나란히 보면 다른 신호로 읽힘.
3. **시간 그래프 위쪽 지점 이름표가 겹침.** 이륙시작 · 이륙 · 이륙완료 · 50 ft 가 3~4 s 안에 몰려 세로 글자가 포개짐 (시간 탭 · 이착륙 바람 그래프). MATLAB `ftmarks` 는 가까우면 줄을 나누는데 HTML 은 없음.
4. **빈 그래프.** 연료 열이 없으면 순항 표의 비항속거리가 모두 '–' 인데 축(−1 ~ 4)만 있는 빈 그래프를 그림. 상승 그래프의 '테이프라인' 점은 중량 환산이 없으면 '고도 칸 표준일' 과 같은 자리라 안 보임 (범례에만 있음).
5. **시간 그래프 신호 구분이 축 제목 색뿐.** 범례를 끄고 축 제목을 '해발/기압 고도 — 레이더 고도계 [m]' 처럼 세로 · 색 글자로 씀 → 한 칸에 두세 신호면 어느 선인지 찾기 어려움. MATLAB `'evtts'` 는 칸 오른쪽 바깥 범례.
6. **조종방식 9색 + 같은 범례 반복.** 방식 9개(8색 + 추가색)를 비행경로 탭의 세 그림이 각각 범례로 다시 보여 줌 (평면 경로 범례가 그림 폭의 약 1/3).

**정보 표시**
7. **이착륙 탭 결과가 한 줄로 길게.** 이륙 #1 결과 표가 약 80줄 · 한 칸, 판정 항목(VR · V15m · 강하율 · 측풍)이 중간에 묻힘. 위 요약 카드는 지상활주 거리 · 총 이륙거리 · 이륙 GS 세 개뿐이고 판정 색이 없음. 바람 지점 표는 마지막 칸 머리글이 잘림 (가로 스크롤 필요).
8. **개요 '시험 판정 요약' 과 이착륙 탭 결과가 같은 값을 다른 꼴로** 보여 줌 — 판정 줄은 개요에, 계산 근거는 이착륙 탭에. 이착륙 탭에서 판정 줄로 바로 가는 길이 없음.

**열 지정**
9. **설정 칸이 길고 한 줄.** 자료 · 열 지정 화면 오른쪽 분석 설정이 접힌 묶음 약 25개 (2,377 px). 자주 바꾸는 것(활주로 · 이륙 판정 · 착륙 판정)과 가끔 바꾸는 것(CSV 읽기 · 보안)이 같은 무게로 섞임. 설정 찾기 칸이 없음.
10. 시간 그래프 신호 목록의 칸 · 축 입력이 좁아 숫자와 화살표가 겹쳐 보임 (화면 사진 기준, 폭 확인 필요).

**구조**
11. **그림 모양 표가 두 벌.** 색 · 선 굵기 · 지점 색 · 눈금 표가 HTML(`plot.js SERIES_COLORS` · `evtgeom.js timeStepOf`)과 MATLAB(`ftstyle.m` · `fttick.m`)에 따로 있고, 눈금 표만 시험으로 같은 값을 확인함. 설정 기본값은 이미 `fta_defaults.json` 한 벌로 만드는 길이 있음.
12. **`fta_draw_graph.m` 897줄 · 함수 48** — 버전마다 그림이 붙어 커짐 (§26 후보 6 그대로).

### 29.3 개선안 (가치 ÷ 위험 순)

| # | 안 | 범위 | 얻는 것 | 위험 · 시험 | 크기 |
|---|---|---|---|---|---|
| 1 | **HTML 범례 자리 = MATLAB 과 같은 규칙** | `placeLegend` 가 그린 뒤 축 안 6자리 중 자료 · 이름표와 겹치지 않는 곳을 고름 (없으면 y 위쪽 여유 · 항목 많으면 지금처럼 바깥). 그래프가 정한 범례 자리(`tool-perf` 아래)는 지킴 | 문제 1 해결, 두 프로그램 같은 동작 | 숫자 그대로. 회귀: 모든 탭 그래프의 범례 상자 안 자료 점 0 (MATLAB `ftlegend('clash')` 와 같은 검사) | 작음~중간 |
| 2 | **빈 그래프 · 겹친 점 정리** | 그릴 값이 없으면 안내 글(`note`), 표준일 = 테이프라인이면 한 점만 · 범례 '(같음)' | 문제 4 | 숫자 그대로. 회귀 사례 76 에 '연료 없음 → 그래프 대신 안내' | 작음 |
| 3 | **지점 이름표 줄 나누기 (HTML)** | `eventMarks` 이름표가 가까우면(글 폭 기준) 아래 줄로 — MATLAB `ftmarks` 규칙 | 문제 3 | 숫자 그대로. 회귀: 이름표 상자 겹침 0 | 작음 |
| 4 | **신호별 고정 색 한 벌 (HTML · MATLAB)** | 신호 키 → 색 표를 한 곳(`cfg.js` 또는 새 `style.js`)에 두고 `node scripts/matlab-defaults.js` 처럼 MATLAB `ftstyle` 용 JSON 을 만듦. 표에 없는 신호만 지금처럼 순서 색 | 문제 2 · 11, 같은 신호 = 같은 색 | 화면 색만 바뀜. 단위: 색 표 = MATLAB JSON, 라이트 · 다크 대비 검사(`validate_palette`) | 중간 |
| 5 | **시간 그래프 범례 바깥 (HTML)** | 칸마다 오른쪽 바깥 작은 범례 (MATLAB `'evtts'` 와 같은 배치), 축 제목은 단위만 | 문제 5 | 그래프 폭이 범례만큼 줄어듦 — 공통 시간축 눈금은 그대로 (회귀 73) | 중간 |
| 6 | **이착륙 탭 요약 카드 = 판정 항목** | 위 카드에 판정 항목(VR · V15m · 강하율 · 측풍 · 거리)과 판정 색, 누르면 결과 표의 그 줄로. 결과 표는 묶음 접기, 판정 근거 줄 먼저 | 문제 7 · 8 | 숫자 그대로, 화면만. E2E: 카드 → 표 줄 이동 | 중간 |
| 7 | **조종방식 범례 한 벌** | 비행경로 탭 세 그림의 '방식 1~9' 범례를 위쪽 색 띠 하나로 (시간 탭 타임라인과 같은 색 띠) | 문제 6, 그림 폭 1/3 되찾음 | 숫자 그대로 | 작음 |
| 8 | **설정 묶음 정리 · 찾기** | 자주 쓰는 묶음(활주로 · 이륙 · 착륙 판정 · 바람) 위, 나머지 '고급' 아래 + 설정 찾기 칸 | 문제 9 | 설정 키 그대로 (MATLAB 기본값 표 영향 없음) | 중간 |
| 9 | **`fta_draw_graph.m` 나누기** | 그림 종류별 파일(`private/fg_perf.m` · `fg_wind.m` · `fg_evtts.m` …), `fta_draw_graph` 는 고르기만 | 문제 12, 다음 그림 추가가 쉬움 | 숫자 그대로. MATLAB 자체 시험 179 그대로 | 중간 |

### 29.4 추천 순서

1 → 2 → 3 (같은 날, HTML 만 · 숫자 안 바뀜, 사용자가 방금 MATLAB 에 요청한 '범례가 가리지 않게' 를 HTML 에도) → 4 (HTML · MATLAB 색 맞춤 — 색이 바뀌므로 확인 받고) → 6 → 5 · 7 → 9 → 8.

### 29.5 진행 (0.77.1) — 안 1 · 2 · 3

- **안 1**: `plot.js fitLegend` · `legendClash` · `occupiedPx`. `drawPlot` 으로 그린 그래프 중 `placeLegend` 가 그래프 안에 둔 범례(`legend._in`)만 옮김 — 그래프가 스스로 정한 범례 자리 · 항목이 많아 밖에 둔 범례는 그대로. 셈에서 세로 지점 선 · 바탕 칸(shapes)은 뺌 (MATLAB `ftmark` 와 같음). 확대 · 이동 뒤에는 다시 고르지 않음 (그릴 때 한 번).
- **안 2**: `tool-perf.js` 순항 그래프 안내 · 상승 그래프 한 벌.
- **안 3**: `evtLabelLevels` · `evtLabelStep` (plot.js) 을 `stackPlot` · `renderEvtWind` 가 같이 씀.
- 시험: 회귀 사례 77. 숫자 기대값은 고치지 않음.
- 다음: 안 4 (신호별 고정 색 HTML · MATLAB 한 벌) — 색이 바뀌므로 사용자 확인 뒤.

### 29.6 진행 (0.77.2) — 안 4

- 신호 → 색 표 `SIG_COLOR` 와 `SERIES_COLORS` 를 cfg.js 한 곳에, MATLAB 은 `matlab/fta_style.json` (설정 기본값 표와 같은 길: `scripts/matlab-defaults.js`, `--check` · 단위 시험이 다르면 알려 줌). §29.2 문제 2 · 11 (색 표 두 벌) 해결 — 눈금 표(`timeStepOf` · `fttick`)는 시험으로 같은 값을 확인하는 그대로.
- 충돌 규칙은 칸 단위: 같은 칸 안에서만 색이 겹치지 않게 (칸이 다르면 축 제목으로 구분되어 같은 색이어도 혼동 없음 — 피치가 고도와 다른 칸에 있으면 파랑 그대로).
- 다음 후보: 안 6 이착륙 탭 요약 카드 = 판정 항목 → 안 5 · 7 → 안 9 → 안 8.

### 29.7 진행 (0.77.3) — 안 6

- `tab-evt.js evtVdTiles`: 카드 = `verdictRows()` 중 그 이착륙 줄 전부 (기준 없음 포함). 카드에 표 줄 번호(`data-vdrow`)를 달아 `tab-verdict.js vdGoRow` 가 개요 판정 표의 같은 줄로 — 판정 표와 카드가 같은 함수 결과라 항목 · 값이 어긋나지 않음 (§29.2 문제 7 · 8).
- 왼쪽 결과 표(약 80줄)를 묶음별로 접는 것은 하지 않음 — 카드가 판정 항목을 맨 위로 올렸으므로 남은 문제는 작음.
- 다음 후보: 안 5 · 7 (시간 그래프 범례 바깥 · 조종방식 범례 한 벌) → 안 9 → 안 8.

### 29.8 진행 (0.79.1 · 0.79.2 · 0.79.2 + MATLAB 구조) — 안 8 · 5 · 7 · 9

- 안 8 (0.79.1): 설정 묶음을 자주 쓰는 것 위 · '고급 · 가끔 바꾸는 설정' 아래로, 맨 위 '설정 찾기' 칸 (`mapping.js cfgFindApply`). 회귀 사례 81.
- 안 5 (0.79.2): `plot.js stackPlot` — 신호가 둘 이상인 칸은 오른쪽 바깥 범례(annotation `name: 'sigLeg'`), 한 축에 여럿이면 축 제목 = 단위. 개요(위 한 줄 범례)는 그대로.
- 안 7 (0.79.2): 비행경로 탭 세 그림의 조종방식 · 구간 범례 → 그림 위 색 띠 `#trkKey` 하나 (`tab-trk.js modeKeyHtml`). 회귀 사례 82, 사례 38 · 44 기대값을 새 배치로.
- 안 9: `fta_draw_graph.m` 901줄 → 고르기만 하는 약 70줄 + `private/fg_*.m` (그림 7개 + 같이 쓰는 도움 함수). MATLAB 자체 시험 193 그대로.
- §29 안 1 ~ 9 모두 끝.

## 30. 다시 계산 순서 · 계산 기억 (0.81.2 뒤, 2026-12-13) · 진행 (0.82.0)

### 30.1 문제

분석 뒤 계산을 다시 부르는 길이 7갈래로 흩어져 있고, 길마다 부르는 단계를 손으로 골랐다.

- `runAnalysis` 끝 (`analyze.js`): 계산 신호 → 이착륙 → 연료 · 성능 → 도구 초기화 → 모드 → 품질.
- 이착륙 탭 자동이륙 방식(`main.js` → `recompute`): 이착륙 · 모드 · 품질만. **연료 · 성능을 빼먹음** (확인된 결함, 0.82.0 에서 고침).
- 판정 기준 키 46개(`cfgLive`, `tab-verdict.js`): 화면만 다시 그림.
- 바람 키(windH · windAdsH · gustSec): 이착륙 그림만 다시 그림, `windChannels` 는 다시 안 함.
- 성능 키(`tools.js` perfRefresh) · 사용자 식(`computeDerived`) · 공역(`geo.js` computeQuality) · 나머지 키(다시 분석 알림).

계산 기억도 규칙이 넷이다: `e._att`(시간축 + hdgVar), `S._exc`, `e._dyn`(키 문자열), `e._unc`(지우는 곳 없음, uGs · uHt · uPos · sinkWin 이 바뀌어도 그대로).

### 30.2 설계 4가지 비교

| 안 | 입구 | 좋은 점 | 걱정 |
|---|---|---|---|
| A 입구 최소 | `recalc(change)` 하나 + `memo(name, e)` | 부르는 쪽이 단계를 모름, 표만 시험 | 키를 빠뜨리면 조용히 낡은 결과 |
| B 등록식 | `PIPE.stage(...)` · `touch` · `run` · `stale` · `explain` 등 8개 | 새 계산 기능이 파일 하나로 등록 | 입구가 넓고 호출 흐름 읽기 어려움 |
| C 설정 저장이 곧 다시 계산 | `cfgSet` 이 키 태그로 단계 표시 · 다음 틱에 실행 | 부르는 쪽 코드가 가장 짧음 | 결과가 한 틱 늦음, 태그가 틀리면 안 보임 |
| D 순수 입출력 | `pipeOn(inp, prev, cfg, changed) → R` | Node 에서 "부분 다시 계산 = 처음부터" 동치 시험 | 추출할 함수가 많음 (`computeModesOn` 등) |

**고른 길 (섞음)**: A 의 입구 하나(`recalc`)와 단계 표, D 의 순수 핵심(`pipePlan`, Node 시험), C 의 "키 → 단계" 를 표에 둠. B 의 등록 · 설명 기능과 C 의 다음 틱 실행은 넣지 않음 (지금 규모에 비해 무거움).

### 30.3 진행

- **0.82.0 (1단계)**: `pipeline.js` — `PIPE_STAGES` 표(이름 · after · cfg · 몸체는 지금 함수 그대로), `pipePlan(change)`, `recalc(change)`. `runAnalysis` 끝과 `recompute(['atoMode'])` 가 이 입구를 씀 → 자동이륙 방식을 바꾸면 연료 · 성능도 다시. 처음 분석 숫자 그대로. 단위 +6, 회귀 사례 75 +1.
- 다음 단계 (한 번에 하나, 각각 숫자 그대로 또는 고친 결함만):
- **0.82.1 (다음 단계 1 · 4)**: `pipeMemo(owner, name, D, fn)` · 표 `PIPE_MEMOS` (unc · att · dyn · exc). 읽는 설정 키를 단위 시험이 추적. 고친 결함: 불확도가 설정을 안 따라감, 착륙 거동 기억 키에 hdgVar 빠짐.
  1. (0.82.1 끝) `e._unc` 를 표 기준 기억으로.
  2. (0.82.2 끝) 바람 키: `windChannels` 는 바람 설정을 읽지 않음 → 단계 연결 필요 없음. 대신 바람 기억 `e._acw` 를 `pipeMemo` (표 acw)로.
  3. (0.82.3 끝) 성능 키 · 사용자 식 · 공역을 `recalc` 로. 판정 기준 키는 다시 돌릴 단계가 없고 기억이 설정을 따라가므로 화면만 다시 그림 (바꿀 것 없음).
  4. (0.82.1 끝) `e._att` · `e._dyn` · `S._exc` 를 같은 기억 규칙으로. 남은 것: 바람 `e._acw` (`evtgeom.js acWindOn`).
  5. (0.82.3 끝) 표 일관성 시험 넓히기: `CFG_SPEC` 의 모든 `live` 키가 단계 · 기억 · '화면만' 가운데 하나에 걸림.
- 따로 볼 것 (숫자가 바뀔 수 있어 별도 단계): `sigFixOn` 이 새 시간축을 만들기 전에 이전 `S.grid` 를 받음 (`analyze.js`), 사용자 식이 이전 분석의 이착륙으로 만든 1차 연료 유량을 봄.

## 31. 기술 부채 점검 (0.82.3 뒤, 2026-12-13)

검토만 (코드 그대로). 숫자는 정적 시험 · `wc` · `grep` 으로 잰 값.

### 31.1 잰 숫자

| 항목 | 값 |
|---|---|
| HTML | 스크립트 41개, 10,616줄 (코드 9,571), 함수 2,705개 |
| 순환 복잡도 | 평균 4.05 · 중앙 2 · 최대 142, 기준 20 초과 84개. 큰 것: `computeQuality` 142 · `renderEvt` 119 · `runAnalysis` 107 · `makeDeck` 92 · `verdictRowsOn` 78 |
| 300자 넘는 줄 | 138 (tools 18 · pptx 16 · mapping 14 · tool-valid 11 · report 9) |
| `typeof X === 'function'` (숨은 선택 의존) | 39곳, mapping.js 10 |
| 전역 S 에 쓰는 곳 | main 35 · analyze 31 · mapping 20 · tab-ts 11 · shell 11 · ingest 9 |
| 커버리지 | 구문 98.6 % · 분기 99.1 % · 함수 95.2 % (v0.75.0 측정, 그 뒤 다시 안 잼) |
| MATLAB | `.m` 99개 5,847줄 |

### 31.2 부채 목록 (가치 ÷ 위험 순)

| # | 부채 | 근거 | 영향 | 고치는 법 | 크기 |
|---|---|---|---|---|---|
| 1 | **접지 목표 상자 판단이 세 곳에서 다름** | `modea.js tdDispersion` · `verdict.js` 접지점 줄 · `tab-trk.js` 그림이 같은 식을 따로 씀. 상자 크기 0 이면 판정 줄은 '해당 없음', 분산 표는 안쪽 0 %, 그림은 목표점(gsAim)도 0 보다 커야 그림 | 같은 착륙이 탭마다 다르게 보임 | `tdBoxOn(cfg, pt)` → `{ on, inside }` 한 곳, 세 곳이 부름. MATLAB `fg_disp` · `fg_side` 도 같은 조건 | 작음 |
| 2 | **신호 고치기가 이전 분석의 시간축을 받음** | `analyze.js` `sigFixOn({ grid: S.grid })` 가 `buildGrid()` 보다 앞. 값 고정 검사의 `sampleAt` 공백 기준이 `2 × grid.dt` (처음 분석은 시간축 없음 → 0.1 s 로 봄) | `maxGap` 이 0 이고 신호 간격 × 5 가 시간축 2칸보다 짧으면, 같은 파일을 처음 분석할 때와 다시 분석할 때 값 고정 판정이 다를 수 있음 | 시간축 없이 신호 자신의 간격만 쓰거나 `grid: null` 로 고정. 숫자가 바뀔 수 있어 회귀로 확인 | 작음 |
| 3 | **품질 점검 `computeQuality` 가 전역 S 에 묶임** | 복잡도 142 (가장 큼), 단위 시험 없음 (회귀로만) | 고치기 어렵고 Node 에서 시험 못 함 | `computeQualityOn(D)` 로 떼고 `pipeline.js` 품질 단계가 부름 (`computeModesOn` 도 같이) | 중간 |
| 4 | **사용자 식이 이전 분석의 연료 유량을 봄** | `computeDerived` 가 이착륙 찾기 전에 `fuelRefresh` (이전 `S.ev` 또는 없음) → 식의 `ff_kg` 는 1차 값 | `ff_kg` 를 쓰는 사용자 식만 영향 | 계산 신호 단계를 둘로 (바람 · 식 / 연료 · 성능 뒤 식) 또는 식 단계를 이착륙 뒤로. 숫자 바뀔 수 있음 | 중간 |
| 5 | **`runAnalysis` 한 함수에 읽기 · 시각 맞춤 · 신호 만들기 · 단위 자동 · 다시 계산** | 복잡도 107 | 시간 관련 결함이 숨기 쉬움 (과거 자정 · 날짜 처리) | 단계별 함수(`planSignals` · `fixDayBase` · `unitAutoFix`)로 나누기, 동작 그대로 | 중간 |
| 6 | **긴 줄 · 큰 화면 함수** | 300자 넘는 줄 138, `renderEvt` 119 · `makeDeck` 92 | diff · 검토 비용 | 손댈 때마다 나누기 (일부러 한 번에 하지 않음) | 작음 (계속) |
| 7 | **숨은 선택 의존 39곳** | `typeof X === 'function'` | 파일 순서가 바뀌면 조용히 기능이 빠짐 | 단일 HTML 에서는 모두 있으므로 정적 시험에 "있어야 할 이름" 목록으로 바꾸기 | 작음 |
| 8 | **커버리지 숫자가 오래됨** | v0.75.0 뒤 다시 안 잼 (0.76~0.82 기능 · 구조 변경 많음) | 새 코드의 빈 곳을 모름 | `npm run coverage` 다시 돌려 README · 신뢰성 보고서 갱신 | 작음 |

손대지 않을 것: HTML ↔ MATLAB 같은 계산 두 벌은 연동 e2e · `fta_compare` · 예제 `--check` 가 지키고 있어 지금은 부채보다 독립 확인 장치.

### 31.3 진행

- 0.82.4: 안 1 끝 (`core.js tdBoxOn`, MATLAB `private/ftbox.m`).
- 0.82.5: 안 2 끝 (`analyze.js` 가 `sigFixOn` 에 시간축 없이).
- 0.82.6: 안 3 끝 (`quality.js qualityOn(D)`, 화면 쪽 `qualityData` · `computeQuality` 는 껍데기).
- 0.82.7: 안 4 끝 (단계 순서 이착륙 → 연료 → 성능 → 계산 신호, `computeDerived` 는 바람 · 사용자 식만).
- 0.82.8: 안 5 끝 (`runAnalysis` 107 → 19, 단계 함수 `ana*` 11개. 가장 큰 단계는 `anaDayAlign` 29). 남은 안: 6 긴 줄, 7 `typeof` 선택 의존.
- 0.82.9: 안 7 끝 (39곳 → 이유 있는 8곳, 정적 시험 `OPTIONAL` 목록 · 목록 밖이면 실패).
- 0.82.10: 안 6 끝 (300자 넘는 줄 71 → 56, 구문 트리 같음 확인. 남은 것은 HTML/XML 템플릿 글자. 정적 시험이 56줄 넘으면 실패). §31 의 안 1~8 모두 끝. 남은 큰 화면 함수: `renderEvt` 156줄(길이 경고).
- 0.82.5 뒤: 안 8 끝. 커버리지 구문 98.5 · 분기 99.2 · 함수 95.1 % (v0.75.0 과 거의 같음). 빈 곳: `vault.js` 잠금 화면 함수(커버리지 실행이 건너뜀), `cfg.js` 옛 설정 옮기기 분기 76 %, `tool-plan.js` 단추 3개.

### 31.4 권하는 순서

1 → 2 → 8 → 3 → 4 → 5. 1 · 2 는 하루 안, 결과가 바뀌는 곳은 고친 앞 코드에서 실패하는 회귀 항목부터.

## 32. 기술 부채 다시 보기 (v0.82.10, 2026-12-14)

§31 의 안 1~8 을 끝낸 뒤 다시 잰 결과. 분류는 코드 · 구조 · 시험 · 의존 · 문서 · 기반, 우선순위 = (영향 + 위험) × (6 − 노력). 영향 · 위험 · 노력은 1~5.

### 32.1 잰 값

- 함수 2,723개, 순환 복잡도 평균 4.02, 기준(20) 초과 85개, 최대 116 (`renderEvt`).
- 지표 경고 15건: 함수 길이 2 (`computeEventsOn` 166줄, `renderEvt` 156줄), 중첩 깊이 7 (`events.js` · `icd.js` 최대 7), 매개변수 5 (`verdict.js` 행 추가 화살표 함수 10개, `buildSignal` 8개).
- 300자 넘는 줄 56 (정적 시험 기준 56), 숨은 선택 의존 8 (모두 이유 목록).
- 시험 한 바퀴: 회귀 316 s + E2E 215 s + 퍼징 23 s ≈ 9분 (+ MATLAB 약 2분).
- 커버리지 (0.82.5): 구문 98.5 % · 분기 99.2 % · 함수 95.1 %. 빈 곳: `vault.js` 잠금 화면 함수 23개, `cfg.js` 옛 설정 옮기기 분기 76 %, `tool-plan.js` 단추 3개.
- 의존: plotly.js 4.3.0 (최신 4.3.1), eslint 9.39 (최신 10.x), playwright 1.63 (최신 1.66, 미리 깔린 Chromium 에 맞춰 고정).
- 문서: `architecture-review.md` 578줄 (§1~§31 대부분 끝난 기록), `changes.md` 한 줄 최대 2,610자, README 회귀 줄에 버전별 사례가 계속 붙음.
- 로컬 `dist/` 81개 · 463 MB (git 에는 없음, `.gitignore`).

### 32.2 우선순위 표

| # | 분류 | 항목 | 근거 | 영향 | 위험 | 노력 | 점수 |
|---|---|---|---|---|---|---|---|
| 1 | 시험 | **옛 설정 옮기기 · 잠금 화면 시험** | `cfg.js cleanCfg` (복잡도 42) 옛 설정 분기 76 %, `vault.js` 함수 23개가 커버리지 밖. 틀리면 사용자 설정이 사라지거나 잠금이 안 풀림 | 3 | 4 | 2 | 28 |
| 2 | 코드 | **판정 행 추가 매개변수 10개 → 객체 하나** | `verdictRowsOn` (복잡도 72) 안 `row(ev, e, item, val, U, unit, lim, st, basis, d)`. 판정은 보고서 머리 결과라 순서 실수가 바로 오판 | 3 | 3 | 2 | 24 |
| 3 | 시험 | **회귀 사례 나눠 돌리기** | 회귀 316 s 가 한 바퀴의 60 %. 사례 파일이 따로 있으므로(81개) 브라우저 2~4개로 나누면 3분 안쪽 | 4 | 2 | 3 | 18 |
| 4 | 코드 | **품질 점검을 점검 묶음별 함수로** | `qualityOn` 82 · `qualitySignalRowOn` 50. 0.82.6 에 순수 함수 · 단위 시험이 생겨 나누기 쉬움 | 2 | 2 | 2 | 16 |
| 5 | 코드 | **이착륙 탭 화면 함수 나누기** | `renderEvt` 복잡도 116 · 156줄 (길이 기준 150 초과). 가장 자주 고치는 화면 | 3 | 2 | 3 | 15 |
| 6 | 구조 | **전역 상태 필드 주인 정하기** | `S.tsSel` 9곳, `S.tsRange` · `S.res` 4개 파일이 씀. 순서 버그의 원인 (§31 앞 사례: 늦은 판정 그리기) | 2 | 3 | 3 | 15 |
| 7 | 의존 | **plotly.js 4.3.0 → 4.3.1** | 패치 판. 오프라인 단일 HTML 이라 보안 노출은 작음, 그래프 시험(사례 77 · 83)으로 확인 | 1 | 2 | 1 | 15 |
| 8 | 문서 | **구조 검토 문서를 현재 / 기록으로 나누기** | §1~§31 이 한 파일에 있어 "지금 남은 것"을 찾기 어려움. 현재 상태 1쪽 + `docs/architecture-history.md` | 2 | 1 | 1 | 15 |
| 9 | 문서 | **README 시험 표 줄이기** | 회귀 줄에 버전별 사례 설명이 계속 붙음 → 사례 목록은 `docs/reliability-report.md` 로 | 2 | 1 | 1 | 15 |
| 10 | 기반 | **오래된 단일 HTML 정리** | 로컬 `dist/` 463 MB. 클라우드 세션 디스크 한도에 걸릴 수 있음. 최근 N 개만 남기는 스크립트 (지우기 전 확인) | 1 | 2 | 1 | 15 |
| 11 | 코드 | **PPTX 만들기 함수 나누기** | `makeDeck` 92 · `figTidy` 75, `textBox` 매개변수 8 | 2 | 2 | 3 | 12 |
| 12 | 코드 | **이착륙 찾기 함수 나누기** | `computeEventsOn` 70 · 166줄 · 깊이 7. MATLAB 과 같은 계산이라 `fta_compare` · 예제 `--check` 로 지켜야 함 | 3 | 3 | 4 | 12 |
| 13 | 의존 | **eslint 9 → 10** | 큰 판 올림, 규칙 설정 형식 확인 필요. 정적 시험 결과가 바뀔 수 있음 | 1 | 1 | 2 | 8 |

그대로 둘 것: HTML ↔ MATLAB 같은 계산 두 벌 (연동 e2e · `fta_compare` · 기록 계약이 독립 확인 장치), 전역 스크립트 45개 (빌드 도구 없는 단일 HTML · iPhone 오프라인 제약, 이름 충돌은 정적 시험이 막음), playwright 판 (미리 깔린 브라우저와 맞춰야 함).

### 32.3 단계별 계획 (기능 작업과 함께)

- **1단계 (작음, 결과 숫자 그대로)**: 1 옛 설정 · 잠금 시험 → 2 판정 행 객체 → 7 plotly 패치 → 8 · 9 문서 정리. 한 항목씩 버전 하나.
- **2단계 (시험 기반)**: 3 회귀 나눠 돌리기 → 4 품질 점검 나누기. 3 을 먼저 하면 뒤 작업의 한 바퀴가 짧아짐.
- **3단계 (손댈 때)**: 5 `renderEvt` · 11 PPTX · 12 이착륙 찾기 · 6 전역 상태는 그 화면 · 계산에 기능을 더할 때 함께. 12 는 MATLAB 점검까지.
- 10 은 사용자 확인 뒤 언제든. 13 은 eslint 10 이 안정된 뒤.

### 32.4 진행

- 0.82.11: 1단계 끝. 안 1 (단위 +10: 예전 설정 옮기기 · 설정 정리 분기 · 잠금 암호화), 안 2 (`row` 객체 인자, 매개변수 경고 −1), 안 7 (plotly 4.3.1), 안 8 · 9 (문서 나눔).
- 0.82.12: 2단계 끝. 안 3 (회귀 프로세스 4개, 316 → 131 s), 안 4 (`qualityOn` 82 → 점검 묶음 함수 9개).
- 0.82.13: 3단계 끝. 안 5 (`renderEvt` 116 → 화면 함수 7개), 안 11 (`figTidy` 75 · `makeDeck` 92 → 각 4단계 함수), 안 12 (`computeEventsOn` 70 → 4단계, MATLAB 점검 통과), 안 6 (`S.tsSel` · `S.tsRange` · `S.res` 주인 파일 + 정적 시험 검사). 최대 복잡도 116 → 72, 기준 초과 84 → 87 (큰 함수가 중간 크기로 나뉜 몫). 남은 것: 안 13 (eslint 10).
- 0.82.13 뒤: 안 10. 사용자 확인 뒤 로컬 `dist/` 의 옛 단일 HTML 74개를 지우고 최근 3개(0.82.11~0.82.13)만 남김 (481 → 46 MB, git 에는 없던 파일).

## 33. 기술 부채 다시 보기 (v0.82.13, 2026-12-14)

§32 안 1~12 를 끝낸 뒤 다시 잰 결과. 우선순위 = (영향 + 위험) × (6 − 노력), 영향 · 위험 · 노력은 1~5.

### 33.1 잰 값

- 앱 파일 42개 · 10,782줄, 함수 2,754개, 순환 복잡도 평균 3.98 · 90 % 9 · 최대 72 (`verdictRowsOn`). 기준(20) 초과 87개 (파일별 `plot.js` · `shell.js` 7, `tools.js` · `params.js` · `evtgeom.js` 5).
- 복잡도 상위: `verdictRowsOn` 72, `xlsSheets` 69, `stackPlot` 61, `detectRTO` 56, `guessMapping` 55, `makeSample` 54 (예제 자료 만들기), `landingEventOn` 52, `trackingAnalysis` 51.
- 지표 경고 12건: 중첩 깊이 7 (`events.js liftsTdsOn` 바운스 세기 · `icd.js:129`), 깊이 6 4곳, 매개변수 8 (`textBox` · `buildSignal`) · 7 (`picXml` · `trackSegDR`).
- 전역 상태: `S.tsSel` · `S.tsRange` · `S.res` 는 주인 파일만 바꿈 (정적 시험). 아직 여러 파일이 바꾸는 것: `S.view` · `S.curT` (`analyze.js` · `main.js` · `shell.js`), `S.extras` (`icd.js` · `main.js` · `mapping.js`), `S.xyAxes`, `S.tsModeSel` (각 3개 파일).
- 시험 한 바퀴 약 7분: E2E 243 s (59 %, 한 페이지 28단계 · 고정 기다림 93번 29 s), 회귀 138 s (프로세스 4개), 퍼징 26 s. MATLAB 점검 약 1분.
- 커버리지는 0.82.5 측정값 (구문 98.5 % · 함수 95.1 %). 그 뒤 함수가 약 30개 새로 생겼고, 0.82.11 잠금 암호화 단위 시험은 따로 만든 vm 에서 돌아 커버리지 목록(`vault.js` 함수 23개 빠짐)에 들어가는지 확인 안 됨.
- 의존: eslint 9.39 (최신 10.17), globals 17.14 (17.15), playwright 1.63 (최신 1.66, 미리 깔린 Chromium 에 맞춰 고정).
- TODO · FIXME 0개. 로컬 `dist/` 18 MB (최근 단일 HTML 3개).

### 33.2 우선순위 표

| # | 분류 | 항목 | 근거 | 영향 | 위험 | 노력 | 점수 |
|---|---|---|---|---|---|---|---|
| 1 | 시험 | **커버리지 다시 재기** | 0.82.5 뒤 함수 약 30개 새로 생김 (§32 나누기). 잠금 암호화 단위 시험이 커버리지에 들어가는지 모름. 숫자만 다시 재고 빈 곳 목록 갱신 | 3 | 2 | 1 | 25 |
| 2 | 구조 | **전역 상태 주인 넓히기** | `S.view` · `S.curT` 3개 파일, `S.extras` · `S.xyAxes` · `S.tsModeSel` 3개 파일이 씀. §32 안 6 과 같은 방법 (주인 함수 + 정적 시험 `OWNER` 목록에 추가) | 2 | 3 | 2 | 20 |
| 3 | 시험 | **E2E 나눠 돌리기** | 243 s 로 한 바퀴의 59 %. 회귀처럼 단계 묶음을 브라우저 2개로 나누면 약 2분 | 4 | 2 | 3 | 18 |
| 4 | 코드 | **판정 줄 만들기 나누기** | `verdictRowsOn` 72. 판정 종류별(이착륙 · 속도 · 중량 · 바람 · 한계)로 나눔. 판정 항목 이름 · 순서는 그대로, MATLAB `fta_verdict_table` 점검 | 3 | 3 | 3 | 18 |
| 5 | 코드 | **깊이 7 줄이기** | `liftsTdsOn` 바운스 세기 · `icd.js:129` 를 작은 함수로. 이착륙 찾기는 MATLAB 점검 | 2 | 2 | 2 | 16 |
| 6 | 코드 | **엑셀 읽기 나누기** | `xlsSheets` 69 · `xlsxSheets` 44. 파일 읽기라 퍼징으로 지킴. 고칠 일이 드물어 손댈 때 | 2 | 3 | 3 | 15 |
| 7 | 코드 | **시간 그래프 그리기 나누기** | `stackPlot` 61. 모든 탭의 시간 그래프가 씀. 범례 · 칸 · 축 단계로 | 3 | 2 | 3 | 15 |
| 8 | 코드 | **매개변수 많은 함수 → 객체 인자** | `textBox` 8 · `buildSignal` 8 · `picXml` 7 · `trackSegDR` 7. §32 안 2 와 같은 방법 | 1 | 2 | 2 | 12 |
| 9 | 의존 | **globals 17.15** | 작은 판 올림, 정적 시험만 확인 | 1 | 1 | 1 | 10 |
| 10 | 의존 | **eslint 9 → 10** | 큰 판 올림, 규칙 설정 형식 확인. 정적 시험 결과가 바뀔 수 있음 | 1 | 1 | 2 | 8 |

그대로 둘 것: `makeSample` 54 (예제 자료 만들기, 바꿀 일 없음), playwright 1.63 (미리 깔린 Chromium 과 맞춤), HTML ↔ MATLAB 같은 계산 두 벌 (독립 확인 장치), 전역 스크립트 구조 (단일 HTML · 오프라인 제약).

### 33.3 단계별 계획 (기능 작업과 함께)

- **1단계 (작음, 결과 숫자 그대로)**: 1 커버리지 → 9 globals → 2 전역 상태 주인. 하루 안.
- **2단계 (시험 기반)**: 3 E2E 나눠 돌리기. 뒤 작업의 한 바퀴가 짧아짐 (약 7분 → 5분).
- **3단계 (손댈 때)**: 4 판정 줄 (MATLAB 점검) · 5 깊이 · 7 시간 그래프 · 6 엑셀 읽기 · 8 매개변수는 그 기능을 고칠 때 함께. 10 은 eslint 10 이 안정된 뒤.

### 33.4 진행

- 0.82.14: 1단계 끝. 안 1 (커버리지에 단위 시험 합산, 구문 98.68 % · 분기 99.6 % · 함수 95.62 %), 안 9 (globals 17.15), 안 2 (`S.view` · `S.curT` · `S.tsModeSel` · `S.xyAxes` · `S.extras` 주인, 정적 시험 필드 3 → 8개). 실행 안 된 함수 58개 중 잠금 화면 · IndexedDB 오류 처리가 약 30개.
- 0.82.15: 2단계 끝. 안 3 (E2E 라이트 · 다크 동시, 243 → 130 s, 한 바퀴 약 7 → 5분).
- 0.82.16: 3단계. 안 4 (`verdictRowsOn` 72 → 이륙 · 착륙 · 공통 3개, 최대 38), 안 5 (깊이 7 두 곳 → 0, `bounceCountOn` 단위 시험), 안 8 (매개변수 경고 4 → 0). 지표 경고 12 → 4. 남은 것: 안 6 엑셀 읽기(`xlsSheets` 69) · 안 7 시간 그래프(`stackPlot` 61)는 그 기능을 고칠 때, 안 10 eslint 10.

## 34. 기술 부채 다시 보기 (v0.84.1, 2026-12-15)

§33 뒤로 화면 틀(0.83.1), 비행장 그림 차이(0.84.0), 논산 11L 만(0.84.1)을 하면서 새로 보인 부채만 모았다. 계산 결과와 판정은 그대로다.

### 34.1 잰 값

- 정적 시험: 42개 파일 10,897줄, 함수 2,770개, 오류 · 경고 0.
- 300자 넘는 줄: 56줄 (기준 56줄 이하, 꽉 참). 0.83.0 에서 한 줄 늘어 정적 시험이 멈춘 적 있음.
- 복잡도 20 넘는 함수 88개. 상위: `xlsSheets` 69, `stackPlot` 61, `renderSideProfile` 58 (0.84.0 기준선 · 경고를 더하며 늘어 3위), `detectRTO` 56, `guessMapping` 55.
- 0.84.1 한 번에 시험 5곳이 깨짐: 설정 버전 6 (회귀 39 · 41), 내장 활주로 3개 (회귀 71, 단위, MATLAB 자체 시험), 연동 활주로 4개 (`link_e2e.js`). 모두 값을 직접 적어 둔 곳.
- 0.84.0 의 평면 범위(`fitGeoRange`) · 이륙 그림 끝 규칙은 작업 폴더의 실험 스크립트로만 비교했고, 저장소 시험에는 비행장 비교가 없음.
- `dist/` 49 MB, 파일 10개 (단일 HTML 7 · MATLAB 압축 3). 압축은 손으로 `git archive` 를 쳐서 만들고, 0.84.0 때 커밋 전에 만들어 옛 `fg_profRange.m` 이 들어갈 뻔함.
- 커버리지는 0.82.14 뒤로 재지 않음.

### 34.2 우선순위 표

우선순위 = (영향 + 위험) × (6 − 품). 1~5점.

| 안 | 부채 | 종류 | 영향 | 위험 | 품 | 우선순위 | 고칠 것 |
|---|---|---|---|---|---|---|---|
| 1 | 300자 줄 56/56 꽉 참 | 코드 | 3 | 3 | 1 | 30 | 긴 줄 10개쯤 나눠 여유 두기 (기준은 그대로) |
| 2 | 비행장 비교 시험 없음 | 시험 | 3 | 4 | 2 | 28 | 회귀 사례: 같은 비행을 포천 04 · 논산 11L 위로 옮겨 평면 범위 · 이륙 그림 끝 · 활주로 선택이 같은지 |
| 3 | 시험 속 버전 · 개수 직접 적기 | 시험 | 3 | 2 | 1 | 25 | `DEF_CFG.cfgVer` · `RWY_PRESET.length` 를 읽어 비교 |
| 4 | 배포 파일 손으로 만들기 · `dist/` 쌓임 | 운영 | 2 | 3 | 1 | 25 | `npm run dist`: 커밋된 것에서 단일 HTML + MATLAB 압축, 바뀐 것이 있으면 멈춤. 오래된 파일은 목록만 보여 주고 지우기는 확인 뒤 |
| 5 | MATLAB 그림에 0.84.0 표시 없음 | 코드 | 3 | 2 | 2 | 20 | `fg_side.m` 에 15 m 기준선 · EOR ± 216 m 이름 · AGL 추정 표시 |
| 6 | 지도 바탕: 받아 둔 지도가 비행 범위 밖이어도 배경을 어둡게 | 코드 | 2 | 2 | 1 | 20 | 비행 범위와 겹치는 지도가 있을 때만 어두운 배경 (0.84.0 비교 때 찾음) |
| 7 | 커버리지 안 잼 | 시험 | 1 | 2 | 1 | 15 | 1단계 끝에 한 번 재기 |
| 8 | `renderSideProfile` 58 | 코드 | 2 | 2 | 3 | 12 | 활주로 칸 · 기준선 · 지점 표시 · 제목 글을 작은 함수로 |
| 9 | `xlsSheets` 69 · `stackPlot` 61 (§33 이월) | 코드 | 2 | 2 | 4 | 8 | 그 기능을 고칠 때 |

### 34.3 단계별 계획 (기능 작업과 함께)

1. 1단계 (반나절, 다음 버전에 같이): 안 1, 3, 4, 7. 화면 · 계산 바뀜 없음.
2. 2단계 (하루): 안 2, 6. 비행장이 늘거나 지도를 쓸 때 같은 실수를 막음.
3. 3단계 (MATLAB 그림을 고칠 때): 안 5, 8.
4. 그 기능을 고칠 때: 안 9.

꼭 해야 하는 것은 없다. 안 1 은 다음 기능 작업에서 정적 시험이 멈추지 않게 하려면 먼저 하는 것이 좋다.

### 34.4 진행

- 0.84.2: 1단계 끝. 안 1 (긴 줄 56 → 43, 기준도 43), 안 3 (시험이 코드 값과 비교), 안 4 (`npm run dist`), 안 7 (커버리지 98.68 · 99.59 · 95.66 %).
- 0.84.3: 2단계 끝. 안 2 (회귀 사례 85: 포천 04 · 논산 11L 같은 비행), 안 6 (보이는 범위와 겹치는 지도만, 없으면 어두운 바탕 없음).
- 0.85.0: 3단계. 안 5 (MATLAB `fg_side` 에 15 m 선 · EOR ± 216 m 이름 · AGL 추정 경고). 안 8 은 일부: 기준선 · 높이 기준 계산은 `sideSpecOn` 으로 나갔지만 `renderSideProfile` 은 아직 73줄 (그리기 부분 나누기는 그 그림을 고칠 때).

## 35. 구조 검토 (v0.84.1, 2026-12-15)

검토만 했고 코드는 바꾸지 않았다. 잰 방법: index.html 의 스크립트 42개에서 최상위 `function` · `const` 정의 위치를 모으고, 다른 파일에서 `이름(` 으로 부르는 것을 셈 (주석 속 이름은 손으로 걸러냄).

### 35.1 잰 값

- HTML 42개 파일 10,855줄. 큰 파일: `plot.js` 837 · `tools.js` 601 · `ingest.js` 594 · `icd.js` 558 · `geo.js` 484. MATLAB `.m` 100개 (공개 39 · private 61).
- 허브: `core.js` 를 36개 파일이 부름 (활주로 · 시간 · 거리 · 표본 값이 한 파일에). 그다음 `shell.js` 17 · `ingest.js` 16.
- 전역 상태: `S` 필드 61개에 쓰기, 37개는 한 파일만 씀. 3개 파일 이상이 쓰는 필드는 `marks` · `uDef` 2개뿐 (§33 뒤로 좋아짐).
- 계산 파일이 화면 쪽 함수를 부르는 곳 (한 방향 규칙 위반, 주석 빼고):
  - `validity.js` `setVbOk` · `redund.js` `setRedRule`: 설정 저장 `cfgSet` (mapping.js) 과 `ref` · `unref` (mapstate.js) 를 부름. 계산 파일 안에 설정을 바꾸는 함수가 있음.
  - `params.js` → `icd.js` (`icdFindEx` · `icdUnit`, typeof 로 감싼 선택 의존).
  - `pipeline.js` → `computeDerived` (tools.js) · `fuelRefresh` · `perfRefresh` (tool-perf.js) · `computeQuality` (mapping.js). 다시 계산 순서를 잡는 파일이라 허용하지만, 계산 함수가 화면 파일에 있는 것이 문제.
- 계산 파일끼리 순환: `usar2.js` ↔ `verdict.js` (usar2 가 `vdUpper` · `vdLower` 를 부르고, verdict 가 `ldDynRowsOn` · `rtoGaRowsOn` 을 부름). 나머지 순환 35쌍은 화면 파일끼리.
- 같은 일을 두 곳에서: 평면 지도 범위를 `fitGeoRange` (tab-trk.js, 0.84.0 개요 · 비행경로) 와 `evtTrackPlot` 안 코드 (tab-evt.js, 이착륙 위치도) 가 따로 계산. 0.84.0 의 비행장 차이도 이 범위 규칙이 그림마다 달라서 생김.
- HTML ↔ MATLAB 두 벌: 이착륙 그림 구간(`profRangeOn` ↔ `fg_profRange.m`) 은 0.84.0 에서 둘 다 고침. 그림 표시(15 m 기준선 · EOR 이름 · AGL 추정)는 HTML `renderSideProfile` (복잡도 58) 에만 있고 `fg_side.m` 에는 없음. 표시 규칙이 화면 함수 안에 묻혀 있어 MATLAB 이 따라 할 근거(기록)가 없음.

### 35.2 개선안 (가치 ÷ 위험 순)

| 안 | 문제 (근거) | 바꾸는 범위 | 얻는 것 | 위험 · 시험 | 크기 |
|---|---|---|---|---|---|
| A | 지도 범위 계산 두 벌 (위) | `geo.js` 에 순수 함수 `geoRangeOn(점들, 활주로, 여백)`, `fitGeoRange` · `evtTrackPlot` 이 같이 씀 | 그림마다 범위 규칙 하나. 포천 · 논산 좌표로 Node 단위 시험 가능 (§34 안 2 일부) | 낮음. 이착륙 위치도 여백이 조금 바뀔 수 있음 → E2E · 화면 비교 | 작음 |
| B | 활주로 지식이 허브 `core.js` 에 섞임 (36개 파일이 부름) | 새 `runway.js`: `rwyGeomOf` · `RWY_PRESET` · `RWY_RETIRED` · `mergeRunways` · `pickRunwayIn` · `rwyPos` · `rwyDirOn` 옮김 (이름 그대로) | 비행장을 더하거나 뺄 때 볼 파일 하나. `core.js` 374 → 약 260줄 | 낮음. 이름이 같아 부르는 곳은 그대로. static FILES · unit vm 목록 · matlab-defaults.js 에 등록 | 작음 |
| C | 계산 파일이 설정을 바꿈 (`setVbOk` · `setRedRule`) | 두 함수를 화면 쪽(`tool-valid.js` · `mapping.js`)으로. 계산 파일은 설정을 읽기만 | 계산 → 화면 의존 9개 파일 → 약 6개. 계산 파일을 Node 에서 그대로 시험 | 낮음. 회귀 기대값 그대로여야 함 | 작음 |
| D | 이착륙 그림 표시 규칙이 화면 함수에만 (`renderSideProfile` 58, MATLAB 에 없음) | `evtgeom.js` 에 `sideSpecOn(dat, e)` → { 구간, 활주로 상자, 기준선 [{x, 이름}], 높이 기준선 15 m, AGL 기준 {값, 입력/추정} }. 화면은 그리기만. 분석 기록에 넣으면 MATLAB `fg_side.m` 이 같은 값으로 그림 | 그림 규칙 한 곳 · HTML/MATLAB 같은 그림 (§34 안 5 · 8 같이 해결) | 중간. 기록 필드 새로 → `fta_contract.json` · 예제 다시 만들기 · `npm run matlab` | 중간 |
| E | `usar2.js` ↔ `verdict.js` 순환 | `vdUpper` · `vdLower` (기준 값 읽기) 를 `limits.js` 로 | 판정 파일 의존이 한 방향 | 낮음. 단위 · 회귀 그대로 | 작음 |
| F | 큰 화면 파일 (`plot.js` 837, `tools.js` 601) | 보류. 기능 고칠 때 나눔 (§34 안 9 와 같이) | | | |

### 35.3 단계

1. 첫 단계 (하루 안, 결과 숫자 그대로): 안 B → C → E. 이름을 바꾸지 않고 옮기기만 해서 회귀 기대값을 고치지 않고 통과해야 함.
2. 다음: 안 A (§34 안 2 비행장 비교 시험과 같이).
3. MATLAB 그림을 고칠 때: 안 D (§34 안 5 · 8 대신).

꼭 해야 하는 것은 없다. 비행장이 더 늘거나 MATLAB 그림을 HTML 과 맞춰야 할 때 안 A · B · D 의 값이 커진다.

### 35.4 진행

- 0.84.2: 안 B (`runway.js`), 안 C (설정 저장 → mapping.js), 안 E (판정 기준 비교 → limits.js, 계산 파일끼리 순환 0). 회귀 기대값 그대로.
- 0.84.3: 안 A (`geo.js` `geoRangeOn`, 전체 궤적 · 이착륙 위치도가 같이 씀, 단위 시험 4개).
- 0.85.0: 안 D (`evtgeom.js` `sideSpecOn` → 화면 · 분석 기록 `side` · MATLAB `fg_side` 대조). 남은 것: plot.js · tools.js 나누기, `xlsSheets` (그 기능을 고칠 때).

## 36. 구조 검토 (v0.90.6, 2026-12-16)

검토만 했고 코드는 바꾸지 않았다. 잰 방법은 §35 와 같음 (index.html 스크립트 44개의 최상위 정의 · 다른 파일에서 `이름(` 부름 · `S.필드 =` 쓰기, 주석 뺌).

### 36.1 잰 값

- HTML 44개 파일 11,457줄 (+600, §35 뒤). 큰 파일: `plot.js` 942 (+105) · `tools.js` 602 · `ingest.js` 601 · `icd.js` 557 · `geo.js` 508. `stackPlot` 161줄 (정적 시험 경고, 기준 150). 300자 넘는 줄 43줄 = 기준 한도.
- MATLAB `.m` 110개 6,385줄 (+10개, 0.90.6 `fta_segments` · `gridfuel` · `ftylabel` · `enumname` 등).
- 허브: `core.js` 를 37개 파일이 부름 (그대로). 계산 파일끼리 순환: **`params.js` ↔ `redund.js` 1쌍 (0.90.6 에서 새로 생김)**. 열 인식(params)이 이중 계통 번호 읽기 `chanOf` 를 typeof 로 부르고, redund 는 params 의 `colStats` 를 부름.
- 계산 → 화면 부름: `redund.js` → `fieldConv` (report.js) 1곳. `geo.js` · `modea.js` 는 계산과 화면(지도 받기 단추 · 그래프)이 한 파일에 섞여 있음.
- 전역 상태: `S` 필드 68개에 쓰기. 3개 파일 이상이 쓰는 것 8개: `map` · `tmap` · `umap` · `guess` · `uDef` (열 지정, `mapstate.js` 가 주인이지만 `mapping.js` · `main.js` · `icd.js` · `analyze.js` 도 씀), `panels` · `axes` (그래프 배치), **`sig` (`analyze.js` 7곳 · `tools.js` 2 · `tool-perf.js` 2)**.
- **연료 탱크 규칙이 7곳에 흩어짐**: HTML `params.js` (열 인식) · `mapping.js fuelToFus` (열 지정 옮김) · `analyze.js` (동체 탱크로 봄 · 총 연료량 합성) · `verdict.js WT_PARTS · wtPartsIn` (중량) · `fuel.js FUEL_TANKS · fuelTankKeys` (연료 소모), MATLAB `gridfuel.m` · `tanksum.m` · `fta_perf weightOf`. 0.90.4 · 0.90.5 · 0.90.6 세 번 연속 '동체 연료가 중량에 안 들어감'을 고친 원인: 한 곳을 고치면 다른 곳 규칙과 어긋남 (0.90.6 MATLAB 연동 시험도 이 어긋남으로 한 번 깨짐).
- 파생 신호(GS 합성 · 총 연료량 합성 · 동체 탱크 옮김)는 `analyze.js anaSignals` 안에서 전역 `S.sig` 를 바로 고침 → Node 단위 시험이 없고 회귀(브라우저)로만 확인.
- MATLAB 두 벌: 조종방식 · 체계모드 이름표 읽기가 `enumname.m` (0.90.6) · `fta_usar2.m modeSet` · `fta_fuel.m sysName` 세 곳.
- 시험 한 바퀴 약 4.3분 (static 3 s · 단위 1 s · 회귀 90사례 122 s · 퍼징 21 s · E2E 108 s) + MATLAB 약 1분. §33 의 7분에서 줄어듦.

### 36.2 판단

전체 모양은 괜찮다. 계산 핵심은 `xxxOn(D)` 순수 함수 + Node 단위 시험, 다시 계산 순서는 `pipeline.js` 한 곳, HTML ↔ MATLAB 은 기록 계약 · 예제 `--check` · 연동 e2e 로 묶여 있고, 정적 시험이 순환 · 숨은 의존 · 긴 줄이 늘지 않게 막는다. 약한 곳은 **같은 업무 규칙이 여러 파일에 흩어진 곳** (연료 탱크 · 이름표)과 **전역 `S.sig` 를 여러 파일이 고치는 곳**이다. 최근 버그는 모두 앞쪽에서 나왔다.

### 36.3 개선안 (가치 ÷ 위험 순)

| 안 | 문제 (근거) | 바꾸는 범위 | 얻는 것 | 위험 · 시험 | 크기 |
|---|---|---|---|---|---|
| A | 연료 탱크 규칙 7곳 (위) | `fuel.js` 에 순수 함수 하나 `fuelTanksOn(keys)` → { 탱크 키 · 동체로 볼 키 · 총 연료량을 합성할지 · 중량 항목 }. `verdict.js wtPartsIn` · `fuel.js fuelTankKeys` · `analyze.js` · `mapping.js fuelToFus` 가 이것만 부름. MATLAB 은 `private/fueltanks.m` 하나로 `gridfuel` · `tanksum` · `weightOf` 가 씀 | 탱크 규칙을 바꿀 때 HTML 1곳 + MATLAB 1곳. 단위 시험으로 조합(좌 · 우 · 동체 · 전체 · 제빙액 있고 없고 32가지)을 모두 확인 | 낮음. 회귀 57 · 92 · 93 · 연동 e2e 기대값 그대로 | 작음 |
| B | `params.js` ↔ `redund.js` 순환 (0.90.6) | `chanOf` · `RED_FAM` (열 이름의 계통 번호 읽기, 순수) 를 `params.js` 로 옮김 (이름 그대로). static OPTIONAL 의 `params.js:chanOf` 줄 지움 | 계산 파일끼리 순환 0 · 숨은 선택 의존 9 → 8 | 낮음. 단위 · 회귀 그대로 | 작음 |
| C | 파생 신호가 전역 `S.sig` 를 바로 고침, 단위 시험 없음 | `analyze.js` 의 GS 합성 · 총 연료량 · 동체 옮김을 순수 함수 `derivedSigsOn(sig)` → 더할 · 바꿀 신호 목록으로. `anaSignals` 는 결과를 `S.sig` 에 넣기만 | `S.sig` 를 고치는 곳 하나 줄고, 파생 신호를 Node 에서 시험. 안 A 와 같이 하면 좋음 | 낮음 | 작음 |
| D | MATLAB 이름표 읽기 3곳 | `fta_usar2 modeSet` 의 표 읽기 · `fta_fuel sysName` 을 `enumname.m` 으로 | 이름 규칙 한 곳 (HTML `enumTable` 과 대조 시험 1개) | 낮음. 자체 시험 · 연동 그대로 | 작음 |
| E | 열 지정 상태(`S.map` 등 5필드)를 4~5개 파일이 씀 | 쓰기를 `mapstate.js` 함수(`mapSet(key, ref)` 등)로만. `fuelToFus` 도 여기로 | 열 지정 순서 버그(저장 지정 · 자동 인식 · 옮김 차례)가 한 파일 안 | 중간. `guessMapping` (복잡도 55) 을 건드림 → 회귀 전체 | 중간 |
| F | `plot.js` 942줄 · `stackPlot` 161줄 | 축 제목 · 이름 눈금(rankAx) · 사건 이름표 줄 배치를 `plot.js` 안 작은 함수로 (파일 나누기는 보류) | 정적 시험 경고 0 · 축 제목 규칙을 단위 시험 | 중간. 그래프 회귀 · E2E | 중간 |
| G | `geo.js` · `modea.js` 계산 · 화면 섞임 | 보류. 그 기능을 고칠 때 화면 부분을 `tab-trk.js` 등으로 | | | |

### 36.4 단계

1. 첫 단계 (하루 안, 결과 숫자 그대로): 안 B → A → C. 이름 · 기록 필드를 바꾸지 않고, 회귀 기대값을 고치지 않고 통과해야 함. 안 A 의 MATLAB 쪽까지 하면 `npm run matlab`.
2. 다음: 안 D (MATLAB 고칠 때 같이).
3. 기능을 고칠 때: 안 E (열 지정) · F (그래프).

### 36.5 진행 (0.90.7, 2026-12-16)

첫 단계 안 B · A · C 를 했다. 회귀 기대값을 고치지 않고 통과 (회귀 1489 · E2E 114 · MATLAB 연동 그대로).

- **B**: `RED_FAM` · `RED_FAM_RE` · `chanOf` 를 `redund.js` → `params.js` (이름 그대로). `params.js` 의 `typeof chanOf` 와 static OPTIONAL 한 줄을 지움 → 숨은 선택 의존 9 → 8, 계산 파일끼리 순환 0. `RED_SEL_RE` 는 `redund.js` 에 둠.
- **A**: 계획은 `fuel.js` 였으나 `params.js` 에 `fuelTanksOn(has, opt)` 를 둠 (예제 생성기 · 단위 시험 등 `fuel.js` 를 읽지 않는 곳도 `verdict.js` 중량을 쓰므로, 모든 곳이 읽는 파일). 돌려주는 값: `fusFromFuel` · `tanks` · `gauge` · `sum` (합 차례 좌 · 우 · 동체, 이름표 그대로) · `synth` · `weight`. `verdict wtPartsIn` · `fuel fuelTankKeys` · `mapping fuelToFus` · 파생 신호가 이것만 부름 (`WT_PARTS` · `FUEL_TANKS` 지움). MATLAB `private/fueltanks.m` 을 `gridfuel` · `tanksum` · `fta_perf weightOf` 가 씀. 조합 32가지 단위 시험 (HTML · MATLAB 각각).
- **C**: `derivedSigsOn(sig, cfg, grid)` → `{ put, del }` 를 `params.js` 에 (GS 합성 · 동체 옮김 · 총 연료량). 보간은 `sigAt` 대신 순수 `sampleAt` 에 지난 시간축을 넘겨 숫자 그대로. `anaSignals` 는 결과를 `S.sig` 에 넣기만 함. 단위 시험 5개.
- 남은 것: 안 D (MATLAB 이름표 3곳) · E · F.

## 37. 기술 부채 다시 보기 (v0.90.7, 2026-12-16)

점수: 영향 · 위험 1~5, 품 1~5 (작을수록 쉬움). 우선순위 = (영향 + 위험) × (6 − 품). 검토만, 코드는 바꾸지 않음.

| 순위 | 항목 | 종류 | 근거 | 영 | 위 | 품 | 점수 |
|---|---|---|---|---|---|---|---|
| 1 | 연료 규칙 HTML ↔ MATLAB 직접 대조 없음 | 시험 | `fuelTanksOn` · `fueltanks.m` 이 각자 다시 쓴 기대 규칙으로만 시험. 0.90.6 에 한쪽만 고쳐 연동이 깨진 적 있음 | 2 | 4 | 1 | 30 |
| 2 | 좌 · 우 탱크가 있을 때 '연료량'에 **전체 합계** 열을 지정하면 동체로 옮겨져 두 번 더함 | 코드 (업무 규칙) | 0.90.6 규칙(사용자 지시)의 반대쪽 경우. 열 이름에 TOTAL · 합계 · TOT 가 있어도 경고 없음 | 2 | 4 | 1 | 30 |
| 3 | 커버리지를 0.82.5 뒤로 다시 재지 않음 | 시험 | 0.83 ~ 0.90.7 에 구간 고르기 · 판정 지점 · 연료 합성 · 파생 신호 등 더함. 보고서 수치(구문 98.5%)가 낡음 | 2 | 3 | 1 | 25 |
| 4 | MATLAB 이름표 읽기 3곳 (§36 안 D) | 코드 | `enumname.m` · `fta_usar2 modeSet` · `fta_fuel sysName` | 3 | 3 | 2 | 24 |
| 5 | 열 지정 상태를 4~5개 파일이 씀 (§36 안 E) | 구조 | `S.map` · `tmap` · `umap` · `guess` · `uDef`. 0.90.5 저장 열 지정 버그가 여기서 남 | 3 | 4 | 3 | 21 |
| 6 | 파생 신호 · `sigAt` 보간 공백에 지난 분석의 시간축(`S.grid`) | 코드 | 0.82.5 가 `sigFixOn` 에서 고친 것과 같은 종류. 처음 분석과 다시 분석, 다른 파일을 연 뒤의 빈 칸 가장자리가 다를 수 있음 | 2 | 3 | 2 | 20 |
| 7 | `plot.js` 942줄 · `stackPlot` 161줄 · 깊이 경고 6 (§36 안 F) | 코드 | 정적 시험 경고 7건 중 4건이 plot.js | 3 | 2 | 3 | 15 |
| 8 | `geo.js` · `modea.js` 계산 · 화면 섞임 (§36 안 G) | 구조 | 지도 받기 단추 · 그래프가 계산 파일 안 | 2 | 2 | 3 | 12 |
| 9 | MATLAB 은 Octave 로만 시험 | 기반 | `fta_app` 창(uicontrol 22개 함수) · 그림 모양은 실제 MATLAB 에서 확인 안 됨. 회사 PC 판이 다르면 사용자가 처음 발견 | 2 | 3 | 4 | 10 |
| 10 | 문서가 계속 길어짐 | 문서 | `reliability-report.md` 531줄 · `changes.md` 175줄 · 이 문서 §6 ~ §37. 최신 수치를 찾기 어려움 | 1 | 1 | 1 | 10 |
| 11 | `dist/` 306 MB · 61개 | 기반 | git 밖 (`.gitignore`). 사용자 지시로 지우지 않음. 디스크만 차지 | 1 | 1 | 1 | 10 |
| 12 | 외부 라이브러리 고정 (plotly 4.3.1 · mdb-reader · pptx) | 의존 | 오프라인 한 파일이라 고정이 맞음. 보안 영향 작음 (입력은 자기 자료 파일) | 1 | 1 | 2 | 8 |

### 37.1 단계 (기능 작업과 같이)

1. **다음 버전에 같이 (반나절)**: 1 · 2 · 3.
   - 1: `node` 로 32가지 조합 결과를 예제 JSON 으로 만들고 (`make_*.js --check` 방식) MATLAB 자체 시험이 그것과 비교.
   - 2: '연료량' 열 이름이 전체 합계로 보이면(TOTAL · TOT · 합계 · 총) 동체로 옮기지 않고 알림. 회귀 사례 하나.
   - 3: `npm run coverage` · `npm run perf` 다시 재고 보고서 수치 바꿈.
2. **MATLAB 을 고칠 때**: 4 (안 D).
3. **열 지정 · 그래프를 고칠 때**: 5 (안 E) · 7 (안 F). 6 은 5 와 같이 (기대값이 바뀌는지 회귀로 확인 후 결정).
4. **할 때가 오면**: 9 (회사 PC MATLAB 판에서 `fta_selftest` 한 번 돌린 결과를 받기), 10 (보고서를 최근 10개 판 + 옛 기록 파일로 나눔), 11 (사용자가 원할 때만 `--prune`).

### 37.2 진행 (0.90.8, 2026-12-16)

1단계 1 · 2 · 3 을 했다.

- **1**: `matlab/tests/make_fueltanks.js` 가 HTML `fuelTanksOn` 결과 352가지(탱크 조합 32 × 연료량 열 이름 10가지 · 합성 여부)를 `examples/fueltanks_rule.json` 으로 만들고 (`--check` 는 `npm run matlab` · `matlab.yml`), `fta_selftest` 가 `fueltanks.m` 과 한 줄씩 비교. MATLAB 쪽 정규식만 바꾸면 2건 실패로 잡히는 것 확인.
- **2**: `fuelTanksOn` 에 `fuelTotal` (이름이 TOTAL · TOT · 합계 · 총 연료). 좌 · 우 탱크가 있어도 합계 열은 동체로 옮기지 않음 (이름에 동체 · FUS · BODY 가 있으면 그쪽이 먼저). `derivedSigsOn` 이 열 이름을 넘기고, 합계 열을 탱크 합으로 대신하면 `notes` → `S.sigNote` → 품질 점검 '주의'. 회귀 94 는 고치기 전 4건 실패 (중량에 좌 + 우가 두 번).
  - 덤으로 바뀐 것: 분석 단계도 이제 열 이름을 봄. 좌 · 우 탱크 없이 이름에 동체가 든 '연료량' 열을 손으로 지정하면 분석에서도 동체 탱크로 봄 (중량 값은 같고 항목 이름만 '연료 전체' → '연료 동체').
- **3**: 커버리지 구문 98.71 · 분기 99.60 · 함수 95.79 % (README 의 직전 값은 0.84.2, 보고서 표는 0.82.5 값이었음. §37 표의 '0.82.5 뒤로 안 잼'은 보고서 표 기준). 성능 38/38, 실제형 12시간 5.3 s (v0.74.1 5.7 s).
- 남은 것: 4 (MATLAB 이름표) · 5 · 6 · 7 · 9 · 10 · 11.

### 37.3 진행 (0.90.9, 2026-12-16)

남은 4 ~ 12 를 정리했다. 회귀 · E2E 기대값은 하나도 바꾸지 않았다.

- **4**: `matlab/private/enumtable.m` 한 곳 (HTML `enumTable` 과 같은 규칙). `enumname` · `fta_usar2 modeSet` · `fta_fuel sysName` 이 이것을 씀. 자체 시험 +2.
- **5**: 열 지정 상태를 바꾸는 코드를 `mapstate.js` 로 (`guessMapping` · `fuelToFus` · `setAutoTmap` 을 옮기고 `mapFromUi` · `mapUserPick` · `mapForgetAuto` · `mapUnitAuto` 새로). 정적 점검 8-2 가 다른 파일의 `S.map` · `tmap` · `umap` · `guess` · `uDef` 고치기(통째 · 칸 · 지우기)를 잡음.
- **6**: `derivedSigsOn` 에 지난 분석의 `S.grid` 를 넘기지 않음. 회귀 결과 같음 (지금 사례에서는 공백 판정 기준이 같았음).
- **7**: `stackPlot` 을 `splitByMode` · `finiteMinMax` · `spSideLegend` · `spCritBands` · `spModeBands` 로 나눔. `usar2.js` 복행 높이 도움 함수 3개, `xls.js` 문자열 읽기. 깊이 · 길이 경고 0 (남은 경고 3 은 변수 이름 가림).
- **8**: `geo.js` 272줄(좌표 · 공역 판정 · KML/GeoJSON) + `geo-ui.js` 248줄(지도 받기 · 파일 · 저장 · 공역 화면), `modea.js` 54줄(접지점 분산 · 통신 끊김 계산) + `modea-ui.js` 47줄(화면).
- **9**: 할 수 없음 (여기에는 MATLAB 본체가 없음). 회사 PC MATLAB 에서 `fta_selftest` 결과를 받으면 닫음.
- **10**: `reliability-report.md` 의 v0.19 ~ 0.89 버전별 기록을 `reliability-history.md` 로 옮김 (532 → 약 200줄). 내용은 지우지 않음.
- **11**: 그대로 둠 (사용자 지시로 지우지 않음. 필요할 때 `npm run dist -- --prune`).
- **12**: 그대로 둠 (오프라인 한 파일이라 고정이 맞음).

### 37.4 작은 부채 정리 (0.92.5, 2026-12-17)

0.90.9 뒤 기능 추가(0.91.0 ~ 0.92.4)로 생긴 것 두 가지. 결과 숫자 · 회귀 기대값은 그대로.

- **임무장비 규칙 흩어짐**: "자료 열 `pay{i}` 가 있는 칸은 설정 값을 더하지 않음" 규칙이 MATLAB `fta_usar` · `fta_weight` · `fta_perf` 세 곳에 따로 있었음. `matlab/private/payuse.m` 한 곳으로 모음 (HTML 은 `verdict.js acWeightAtOn` 한 곳). 자체 시험 +1 (손 계산 4가지). `matlab/tests/usar_check.py` 는 독립 검산이라 일부러 따로 둠.
- **긴 줄 여유 없음**: 300자 넘는 줄 43줄 = 기준 43줄. 템플릿 글의 `${` 바로 뒤(JS 식 안)에서만 줄을 바꿔 화면 글은 그대로 두고 11줄로 줄임. 기준은 16줄 (여유 5줄, `LONG.slack`).

## 38. 구조 · 기술 부채 다시 보기 (0.94.1, 2026-12-17)

검토만 했고 코드는 바꾸지 않았다. 0.90.9 (§37.3) 뒤 0.91.0 ~ 0.94.1 (열 지정 대용량 · 풍속 m/s · 분석 설정 화면 · 명령 자료 · 명령 오차 · 조종방식 전환) 에서 생긴 것을 본다.

### 38.1 잰 값

- HTML 스크립트 51개 11,933줄 (§36 44개 11,457줄). 큰 파일: `plot.js` 964 · `index.html` 672 · `tools.js` 610 · `ingest.js` 597 · `icd.js` 557.
- MATLAB `.m` 116개 6,910줄 (§36 110개 6,385줄). `fta_selftest.m` 734줄 · `fta_compare.m` 301줄 (기능마다 커짐).
- 정적 시험: 규칙 오류 0 · 경고 3, 300자 넘는 줄 11 (기준 16), 숨은 선택 의존 8 (목록 밖 0), 계산 파일끼리 순환 0. 순환 복잡도 기준(20) 초과 93개 (§34 87개). 가장 큰 것은 시험 자료 만들기 `makeSampleLong` 129 · `xlsSheets` 60 · `renderSideProfile` 57 · `trackingAnalysis` 51.
- 커버리지 (0.94.1): 구문 98.77 · 분기 99.69 · 함수 95.79 %. 새 `cmdresp.js` 100 % · `tool-cmd.js` 함수 80 % (전환 표 줄 누르기만 빠짐).
- 시험 한 바퀴: static · 단위 278 · 회귀 1546 · 퍼징 15 · E2E 114 약 7분, MATLAB 약 1.5분 (자체 시험 257, Octave 53 s). 성능 실제형 12시간 4.8 s.
- `dist/` 106개 568 MB (git 밖, 사용자 지시로 지우지 않음).

### 38.2 판단

큰 구조 개선은 지금 필요 없다. §36 의 약한 곳(연료 규칙 흩어짐 · 열 지정 상태 · 순환)은 0.90.7 ~ 0.90.9 에 정리됐고 그 뒤로 다시 늘지 않았다 (순환 0, 목록 밖 선택 의존 0, 긴 줄 11). 새 기능은 체크리스트(`add-calc-feature`)대로 순수 함수 + 기록 + MATLAB + 예제 `--check` 로 들어왔다.

새로 생긴 부채는 **명령 추종 계산이 두 벌**이라는 한 가지가 크다. 0.93 의 분석 도구 '명령 추종 성능'(`tools.js trackingAnalysis`, 전역 `S` 를 읽음)과 0.94 의 `cmdresp.js cmdErrStatOn`(순수, 기록 · MATLAB 이 씀)이 같은 '오차 = 응답 − 명령' 통계를 따로 계산하고 정의가 조금 다르다.

| | 분석 도구 '명령 추종 성능' (화면) | `cmdErrStatOn` (기록 `results.cmdresp` · MATLAB) |
|---|---|---|
| 공중 칸 | 지상 활주 · 이륙 활주 · 착륙 활주만 뺌 (**미상(WOW 없음) 칸은 넣음**) | 지상/공중 상태 = 공중만 (**미상 칸은 뺌**) |
| 최대 | 부호 있는 값 | 절댓값 |
| 방위 ±180° 경계 | −180 | +180 |
| 조종방식별 | 있음 | 없음 |

그래서 같은 고도 명령 · 응답 짝이어도 HTML 화면 표와 MATLAB `fta_plot_cmdresp` 제목의 RMS · 최대가 다를 수 있다 (WOW 가 끊긴 구간이 있을 때). WOW 열이 아예 없으면 기록의 오차 통계는 칸 수 0 이고 화면 표에는 값이 나온다.

### 38.3 부채 목록

점수: 영향 · 위험 1~5, 품 1~5 (작을수록 쉬움). 우선순위 = (영향 + 위험) × (6 − 품).

| 순위 | 항목 | 종류 | 근거 | 영 | 위 | 품 | 점수 |
|---|---|---|---|---|---|---|---|
| 1 | 명령 추종 통계 두 벌 (38.2) | 코드 (업무 규칙) | 화면 표 ↔ 기록 · MATLAB 수가 다를 수 있음. `trackingAnalysis` 는 `S` 를 읽어 Node 단위 시험 없음 (회귀 24 만) | 3 | 4 | 2 | 28 |
| 2 | 명령 ↔ 응답 짝 · 허용 오차 표가 HTML(`CMD_ACT` · `CMD_ERR`) 과 MATLAB(`fta_cmdresp.m` 안 표) 에 따로 | 시험 | 예제는 4 짝(고도 · 속도 · 방위 · 피치)만 확인. 0.90.6 연료 규칙과 같은 종류 (한쪽만 고치면 다른 쪽 예제에 없는 짝에서 어긋남) | 2 | 3 | 1 | 25 |
| 3 | WOW 없는 자료의 오차 통계 | 업무 규칙 (정할 것) | 기록 · MATLAB 은 칸 수 0. 화면 도구는 모두 셈. '공중 판단이 없으면 모든 칸' 으로 할지 사용자가 정할 일 | 2 | 3 | 1 | 25 |
| 4 | 각도 감기 함수 3벌 | 코드 | `limits.js ang180` · `cmdresp.js wrap180` · `tools.js` 줄 안 식. ±180° 에서 부호가 다름 (값 크기는 같음) | 1 | 2 | 1 | 15 |
| 5 | `fta_selftest.m` 734줄 한 파일 | 시험 | 기능마다 약 30 ~ 50줄씩 늘고, 한 곳이 실패하면 뒤 항목 번호 · 개수 기대값(예: 긴 샘플 253 → 478)을 손으로 고침 | 2 | 1 | 2 | 12 |
| 6 | 복잡도 기준 초과 93개 (§34 87) | 코드 | 늘어난 6개는 열 찾기 · 설정 화면 · 명령 열 인식. 위험한 계산 함수는 단위 시험이 있음 | 1 | 2 | 4 | 6 |
| 7 | `dist/` 568 MB | 기반 | 디스크만 차지. 사용자 지시로 둠 | 1 | 1 | 1 | 10 |

### 38.4 단계 (모두 결과 숫자 · 기록 필드 이름 그대로가 목표)

1. **다음 기능 작업과 같이 (반나절)**: 1 · 2 · 4.
   - 1: `trackingAnalysis` 의 오차 · 통계 · 계단 응답 계산을 `cmdresp.js` 의 순수 함수 `trackOn(D, P)` 로 옮기고, 오차 통계는 `cmdErrStatOn` 과 같은 공중 정의 · 같은 함수를 씀 (조종방식별은 그 위에). 화면 표의 '최대' 는 부호 있는 값 그대로 보이되 기록과 같은 칸 수. 회귀 24 의 기대값은 미상 칸이 없는 자료라 그대로일 것 (바뀌면 이유를 적고 고침).
   - 2: `scripts/matlab-defaults.js` 가 `CMD_ERR` · `CMD_ACT` 를 `fta_defaults.json` 에 같이 쓰고, `fta_cmdresp.m` 이 그 표를 읽음. 연료 탱크 규칙(§37.2 1)과 같은 방식.
   - 4: `ang180` 하나로 (경계 +180 · −180 중 하나를 정하고 MATLAB `wrap180` 도 같게).
2. **사용자가 정할 것**: 3 (WOW 가 없을 때 오차 통계를 모든 칸으로 할지).
3. **할 때가 오면**: 5 (`fta_selftest` 를 기능별 `private/selftest_*.m` 로 나누고 개수 기대값 대신 '모두 통과' 로), 6 (그 함수를 고칠 때 나눔), 7 (사용자가 원할 때만 `--prune`).

### 38.5 진행 (0.94.2, 2026-12-17)

사용자가 1 · 2 · 4 를 고름. 3 은 '지상 · 공중을 하나도 모르면 모든 칸' 으로 정해 같이 함 (분석 도구 표와 같은 결과).

- **1**: `cmdresp.js` 에 `cmdAirOn(st)` (공중 칸 규칙) · `errStatOn(arr, use, tol)` (통계 한 곳) · `trackOn(D, P)` · `trackStepsOn` (계단 응답). `tools.js trackingAnalysis` 는 `trackOn(dataOf(), P)` 한 줄. 단위 시험에서 같은 자료의 화면 통계 = 기록 통계 (칸 수 · RMS · |최대| · 허용 안 %) 를 확인. 회귀 24 기대값 그대로.
- **2**: `scripts/matlab-defaults.js` 가 `matlab/fta_cmdpairs.json` 을 만들고 `private/cmdpairs.m` 이 읽음 (`fta_cmdresp` · `fta_plot_cmdresp errName`). 단위 시험 · `--check` 가 다르면 알림.
- **3**: HTML `cmdAirOn` · MATLAB `fta_cmdresp` 가 같은 규칙. 전환 표의 '공중' 칸은 그대로 (모르면 빈칸).
- **4**: `core.js ang180` 하나 ((−180, 180]) 를 `limits.js` · `cmdresp.js` · 사용자 식 `wrap180` 이 씀. MATLAB `private/ang180.m` 을 `fta_cmdresp` · `fta_runways` · `fta_usar2` 가 씀.
- 남은 것: 5 · 6 · 7.

### 38.6 진행 (0.94.3, 2026-12-17)

- **5**: `fta_selftest.m` 742줄 → 이끄는 파일 61줄 + 묶음 11개 `private/selftest_*.m` (가장 큰 `graph` 186줄). 묶음 사이에 넘기던 값(예제 D · C · X, 긴 샘플 D5, tmp · vis)은 공용 값 `ST` 로 넘기고, 묶음 하나만 돌릴 때는 `stsample` · `stlong` 이 필요할 때 읽음. 항목 세기는 `private/strec.m` (`check` · `same` 도 private 파일). 묶음마다 혼자 돌려 모두 통과하는 것을 확인 (합 261 = 한 번에 돌린 수). 긴 샘플 대조 항목 수는 '이상' 으로.
- 남은 것: 6 · 7.
