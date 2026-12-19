# 코드 구조 검토 (지금 상태)

> 지난 검토 · 진행 기록(§1~§38, v0.52~0.94.3)은 [`architecture-history.md`](architecture-history.md) 로 옮김 (절 번호 그대로).
> 이 파일에는 지금 모양과 남은 일만 둠. 새 검토는 §41 부터 이어 씀. 가장 최근: §40 (0.94.6).

## 지금 모양 (0.94.6)

- **HTML**: 빌드 도구 없는 전역 스크립트 51개 (앱 49 + vendor 2) (`index.html` 순서), 단일 HTML 은 `scripts/single-html.js`. 잠금(`vault.js`) · 오프라인 · PC(데스크톱 브라우저 · MATLAB) 전용.
- **계산 핵심은 순수 함수** `xxxOn(D)` (`D = dataOf()` = 자료 · 설정): 사건 · 판정 · 불확도 · 연료 · 성능 · 품질 · GNSS · 시험 계획. Node 단위 시험(`tests/unit/run.js`)이 브라우저 없이 돌림.
- **다시 계산 순서**는 `pipeline.js` 표 한 곳 (이착륙 → 연료 → 성능 → 계산 신호 → 모드 → 품질), 계산 기억은 `pipeMemo` 한 규칙.
- **분석 실행**은 `analyze.js` 단계 함수(`ana*`), 설정 저장은 `cfgSet` 한 곳, 신호 고치기는 `sigFixOn` 한 곳.
- **MATLAB** (`matlab/`): 같은 계산을 다시 하고 `fta_compare` 로 줄마다 대조, 기록 계약(`fta_contract.json`) · 예제 `--check` · 연동 e2e.
- **지키는 장치 (정적 시험)**: 코딩 규칙 · 전역 이름 충돌 · HTML 주입 경로 · 코드 실행 함수 · 숨은 선택 의존(이유 목록 8곳) · 300자 넘는 줄 기준 · 전역 상태 주인 (0.94.5 부터 S 필드 모두: 주인을 정한 38개는 그 파일만, 나머지는 한 파일만 바꿈. 화면 배치는 `app.js viewSet` · 설정은 `mapping.js cfgSet · cfgPut`). 0.94.6 부터 시험 브라우저에서 같은 주인 표로 실행 중 쓰기도 확인(`tests/s-guard.js`).

## 39. 기술 부채 점검 (0.94.3, 2026-12-17)

점수: 영향(I) · 위험(R) · 품(E) 각 1~5, 우선순위 = (I + R) × (6 − E). 측정: `npm audit` 취약점 0, `npm outdated`, static 시험 수치, README 시험 표, GitHub Actions 최근 실행.

### 39.1 지금 상태 (좋은 것)

- 의존: 취약점 0. plotly.js 4.3.1 은 최신. 계산 파일 사이 순환 없음, 숨은 `typeof` 의존 8개 모두 허용 목록 안.
- 시험: 단위 284 · 회귀 1546 · 퍼징 15 · E2E 114 · MATLAB 자체 시험 261, 커버리지 줄 98.77 % · 분기 95.81 %. CI 는 단일 HTML E2E · 잠근 배포판 시험까지 매번 돎.
- §38 의 1 ~ 5 는 0.94.2 ~ 0.94.3 에서 끝남.

### 39.2 목록 (우선순위 순)

| # | 항목 | 종류 | 근거 | I | R | E | 우선 |
|---|---|---|---|---|---|---|---|
| 1 | 실제 MATLAB 확인이 2026-12-07 한 번뿐 | 시험 · 기반 | CI 와 자체 시험은 Octave 만. 그 뒤 0.9x 에서 `fta_cmdresp` · `fta_plot_cmdresp` · `private/selftest_*` · `cmdpairs` 등 MATLAB 파일이 많이 늘어남. `jsondecode` 결과 모양 · 함수 핸들 셀 · 그림 속성은 MATLAB 과 Octave 가 다를 수 있음 | 3 | 3 | 2 | 24 |
| 2 | README 시험 표의 버전 · 수치가 옛것 | 문서 | 퍼징 'v0.74.1', E2E '0.82.15', 단일 HTML '회귀 1002 (v0.34.0)' (지금 회귀 1546). CI 는 매번 돌지만 표만 보면 오래 안 돈 것으로 읽힘 | 2 | 2 | 1 | 20 |
| 3 | 구조 검토 스킬에 'iPhone 에서 도는 제약' 문구 | 문서 | `.claude/skills/improve-codebase-architecture/SKILL.md` 28줄. PC 전용 지시(2026-12-15)와 어긋나 다음 검토가 휴대폰 제약을 다시 따질 수 있음 | 1 | 2 | 1 | 15 |
| 4 | Playwright 1.63.0 고정 (최신 1.66.0, 0.94.4 에서 올림) | 의존 | E2E 브라우저 엔진. 고정이라 깨지지는 않지만, 올릴 때 차이가 커짐. 이 개발 환경의 미리 깔린 브라우저와 판을 맞춰야 함 | 1 | 2 | 2 | 12 |
| 5 | `docs/architecture-review.md` 에 끝난 절이 쌓임 | 문서 | 318줄, §34 ~ §38 은 모두 끝난 일. 옛 절은 `architecture-history.md` 로 옮기는 규칙이 있으나 이번 회차는 안 옮김 | 1 | 1 | 1 | 10 |
| 6 | `dist/` 568 MB | 기반 | 디스크만 차지. 사용자 지시로 둠 (지우지 않음) | 1 | 1 | 1 | 10 |
| 7 | 복잡도 기준 초과 93개 | 코드 | 큰 것: `makeSampleLong` 129 (시험 자료 생성) · `xlsSheets` 60 · `renderSideProfile` 57 · `detectRTO` 56 · `qualitySignalRowOn` 56. 계산 함수는 단위 · 회귀 시험이 있음 | 2 | 2 | 4 | 8 |
| 8 | 큰 화면 파일 `plot.js` 964줄 · `tools.js` 558줄 | 구조 | 둘 다 화면 코드. 계산은 이미 `cmdresp.js` 등 순수 파일로 나감. 고칠 때 나누면 됨 | 1 | 1 | 3 | 6 |
| 9 | ESLint 9 → 10 (메이저) | 의존 | 9.39.5 는 아직 받는 판. 설정 파일 형식 변경을 따져야 함 | 1 | 1 | 3 | 6 |
| 10 | CI 시간 (약 7분 + MATLAB) | 기반 | 지금은 견딜 만함. 늘면 E2E 묶음을 병렬 작업으로 | 1 | 1 | 3 | 6 |

### 39.3 단계 (결과 숫자 · 기록 필드 이름 그대로)

1. **바로 (1시간 안, 문서 · 시험 환경만)**: 2 · 3 · 5. README 표를 지금 수치로, 스킬 문구를 'PC 데스크톱 브라우저 · MATLAB' 으로, §34 ~ §38 을 `architecture-history.md` 로 옮김.
2. **사용자와 같이 (반나절)**: 1. 사용자 PC 의 MATLAB 에서 `ok = fta_selftest()` 와 예제 3종 `fta_compare` 를 한 번 돌려 결과 글을 받음. 다른 점이 나오면 그 함수만 고치고 Octave · MATLAB 둘 다 맞는 쓰기로. 이후 MATLAB 파일을 크게 바꾼 판마다 한 번.
3. **다음 기능 작업과 같이**: 4 (Playwright 판 올림 뒤 `npm run check`), 7 · 8 (그 함수 · 파일을 고칠 때 나눔).
4. **할 때가 오면**: 9 (ESLint 9 지원이 끝날 때), 10 (CI 가 10분을 넘을 때), 6 (사용자가 원할 때만 `--prune`).

### 39.4 진행 (2026-12-17, 문서만)

- **2**: README 시험 표를 0.94.3 수치로 고침. 단일 HTML · 잠근 배포판 · 장시간 조작 줄은 GitHub Actions 가 코드 바뀔 때마다 돈다는 것과 마지막 통과 판을 적음.
- **3**: 구조 검토 스킬 문구를 'PC(데스크톱 브라우저 · MATLAB) 전용' 으로. 이 파일 '지금 모양' 도 같이 (스크립트 51개).
- **5**: §33 ~ §38 을 `architecture-history.md` 로 옮김 (절 번호 그대로).
- 남은 것: 1 (실제 MATLAB 확인, 사용자 PC 필요) · 4 · 6 ~ 10.

### 39.5 진행 (2026-12-17, 1번 중 이 환경에서 할 수 있는 것)

- 사용자 PC 가 이 작업 환경에 연결돼 있지 않아 실제 MATLAB 은 못 돌림.
- 대신 `matlab/` 의 `.m` 138개를 Octave 전용 문법 · 함수로 훑음: `#` 주석 · `!=` · `+=` · `endif` 류 · `printf` · `fflush(stdout)` · `unwind_protect` · 툴박스 함수(`nanmean` · `prctile` · `wrapTo180` 등) · 연쇄 색인 · 큰따옴표 문자열 모두 없음. Octave · MATLAB 이 다른 곳(BOM · `java_matrix_autoconversion` · 그림 저장 · UTF-8 변환)은 이미 `OCTAVE_VERSION` 으로 갈라 둠. JSON 열 이름(`w:trk` · `1`)은 두 쪽 `jsondecode` 가 같은 규칙으로 바꿈.
- 찾은 것 1건: `private/selftest_compare.m` 이 한글이 든 기록을 `fwrite(fid, 글)` 로 씀. MATLAB 은 글자를 1바이트로 잘라 한글이 깨짐 (Octave 는 UTF-8 바이트라 통과). `fopen(…, 'UTF-8')` + `fprintf` 로 고침 (같은 파일의 다른 줄과 같은 방식). 시험 결과 숫자는 그대로 (261).
- `matlab/README.md` §1 에 결과 보내는 법(`diary fta_check.txt; ver; ok = fta_selftest(); diary off`)을 적음. 사용자가 PC 에서 돌려 보내 주면 1 을 끝냄.

### 39.6 진행 (0.94.4, 2026-12-17, 3 · 4단계)

- **4 · 9**: Playwright 1.66.0 · ESLint 10.17 (기존 설정 그대로, 결과 같음). GitHub Actions Node 22 (ESLint 10 은 Node 20.19 이상). 개발 환경은 1.66 용 Chromium 을 받을 수 없어(cdn.playwright.dev 막힘) 미리 깔린 Chromium 158 로 시험, CI 는 1.66 기본 Chromium.
- **7**: `detectRTO` → `rtoRun` · `rtoStart` · `rtoStop` + 본체, `qualitySignalRowOn` → `qsGaps` · `qsRange` · `qsIcd` · `qsSpikes` + 판정. 둘 다 기준(20) 아래로. `trackStepsOn` 묶음 인자, `no-shadow` 3건. 기준 초과 93 → 92 (남은 큰 것: 예제 자료 만들기 `makeSampleLong` · `makeSample`, 파일 읽기 `xlsSheets`, 화면 `renderSideProfile` · `stackPlot`).
- **8**: `plot.js` 964 → 710줄 + `plot-tools.js` 256줄. `tools.js` 558줄은 분석 도구 탭 묶음이라 그대로.
- **10**: `test.yml` 을 세 묶음 동시 실행 + 배포 작업(모두 통과 뒤)으로. 차례로 약 12분 → 가장 긴 묶음(정적 · 회귀 · 퍼징 약 4.5분) + 준비.
- **6**: 사용자 지시('지우지마')대로 하지 않음.
- 남은 것: 1 (실제 MATLAB 결과 받기), 7 의 남은 함수 (고칠 때 나눔).

### 39.7 전역 상태 `S` 정리 (0.94.5, 2026-12-17, 사용자 요청)

- **잰 것**: `S` 필드 71개 중 24개를 두 파일 이상이 바꿈 (`sig` 5곳 · `cfg` 4곳 · `panels` · `axes` 4곳 등). 정적 시험은 15개 필드만 주인을 봤음.
- **바꾼 것** (동작 그대로, 주인 파일의 작은 함수로):
  - 화면 배치 7개(`panels` · `axes` · `xTop` · `ovAxes` · `evtLay` · `prAxes` · `modeNames`): `app.js viewSet(이름, 값, 저장)` · `viewPut(이름, 키, 값)`. 저장 키 표 `VIEW_LS` 한 곳.
  - 설정: `mapping.js cfgReplace` (통째로) · `cfgPut` (칸 하나, 정리 · 저장 없이) · `cfgPendClear`. `geo.js` · `main.js` · `tools.js` 가 씀.
  - 신호: `analyze.js` (분석) · `tools.js` (`derivedAdd` 가 신호를 돌려줌, `derivedDrop`). `tool-cmd.js` · `tool-perf.js` 가 씀. 자료 비우기 `dataClear` → `gridClear`.
  - 그 밖: `ingest.js` (`grid` · `ev` · `posFill` · `_cumKm`, `extraEvents` 를 `usar2.js` 에서 옮김 · `cumKmOf`), `main.js` (`fileTimeCol` · `pendingRecordTake`), `mapstate.js mapRefSet` (`red2` · `val2`), `analyze.js busySet`, `shell.js marksSet` · `marksAdd` · `flowReset` · `flowReported`, `plot-tools.js curDeltaSet`, `tab-verdict.js vdFSet`.
- **지키는 장치**: 정적 시험 8 을 모든 필드로 넓힘. 쓰기(`S.x =` · `S.x[k] =` · `S.x.a.b =` · `delete S.x…` · `S.x.push(` · `Object.assign(S.x`)를 파일마다 모아 주인을 정한 38개는 주인 파일만, 나머지는 한 파일만. `app.js` 는 `S` 를 만들고 저장값을 다시 읽는 곳이라 셈하지 않음. 일부러 위반 줄을 넣어 두 경우(주인 밖 · 여러 파일) 모두 잡는 것을 확인.
- 여러 파일이 바꾸는 필드: 24 → 2 (`sig`: 분석 · 계산 신호, `grid`: 만들기 · 계산 신호 열. 둘 다 주인 표에 이유와 함께).
- 목록 안쪽을 고치던 네 곳(활주로 더하기 · 빼기, 공역 더하기, 개요 축에 레이더 고도 더하기)도 새 목록을 주인 함수로 넣게 바꾸고, 규칙이 `S.x.a.push(` 같은 깊은 곳도 봄.
- 규칙 밖: 주인 함수가 돌려준 객체를 받아 고치는 것(예: `derivedAdd(…).cmd = …`)은 글자로는 못 잡음. 지금은 새로 만든 신호에 표시를 다는 한 곳뿐.

### 39.8 전역 상태 실행 중 확인 (0.94.6, 2026-12-17, 사용자 요청)

- **왜**: 39.7 의 정적 규칙은 `S.x =` 같은 글자만 본다. `const c = S.cfg; c.airspaces.splice(…)` 처럼 다른 이름을 거친 쓰기는 못 본다. 39.7 에서 '한 곳뿐' 이라 적었으나 손으로 더 찾으니 다섯 곳이었고, 실행 중 확인을 켜니 더 나왔다(아래).
- **장치** (`tests/s-guard.js`, 시험 전용): `app.js` 가 `S` 를 만들 때 `window.FTA_GUARD` 가 있으면 감쌈. 시험 브라우저(`tests/testpw.js`)만 이것을 넣음. 평범한 객체 · 배열만 깊게 감싸고(같은 객체는 같은 덮개, 넣을 때 벗김), 쓰기 · 지우기 때 호출 스택 맨 위 앱 파일을 보고 `s-owner.json`(정적 시험과 같은 표) 규칙으로 판정. 시험 코드 · `vendor/` · `app.js` 는 셈하지 않음. 단일 HTML 은 스택에 파일 이름이 없어 스스로 꺼짐.
- **결과 보고**: 위반은 `__ftaGuardReport` 로 시험 프로세스에 모이고 회귀(사례별) · E2E 가 실패로 셈. `FTA_NO_GUARD=1` 이면 끔.
- **자체 점검**: 첫 판은 `app.js` 를 읽을 때의 스크립트 목록만 기억해 뒤에 읽히는 파일(`analyze.js` 등)의 쓰기를 놓쳤다. 그래서 E2E 첫 단계가 시험용 파일 `tests/s-guard-probe.js` 를 읽어 `S.cfg` 를 일부러 바꾸고, 확인이 그것을 잡는지 본다.
- **드러난 곳과 처리** (모두 동작 그대로):
  - 주인 함수로: 공역 켜기 · 지우기 · 고치기(`cfgPut('airspaces', 새 목록)`), 계산식 · 안정 구간 조건 · 명령 추종 짝 더하기 · 빼기(`cfgPut`), 축 고르기 `axisChips` 가 받은 모델을 고치지 않고 새 모델을 넘김 → `viewSet('ovAxes' · 'prAxes')`, 이착륙 배치는 사본을 고쳐 `viewSet('evtLay')`, 옛 배치 옮기기 `migrateLay090` 도 사본, 분해능 `icd.js resPut`, 파일 시각 보정 `main.js fileTimeOff`, 기본 시간 열 `fileTimeCol`, 프로필 적용도 둘을 씀, 계산 신호 표시 `derivedAdd(…, extra)`.
  - 계산 기억은 따로(WeakMap): 추정 활주로(`estRunwaysDrop`), 그림용 활주로(`evtRwyDrop`), 잡음 판정, 체계모드 통계 · 값 종류, 조종방식 칸, 열 이름 묶음 열쇠. 분석 결과 · 신호 · 파일 객체에 `_` 칸을 더하지 않음.
  - 지움: 레이더 고도 상한으로 비운 칸 수 `R.gridNaN` (아무도 읽지 않음).
  - 주인 표 넓힘: `files` = `main.js ingest.js analyze.js`. 파일 객체는 목록 · 사용자 값(main), 읽기 기억(ingest), 하루 넘김 맞춤 · 범위(analyze)를 함께 담는 원래 설계. 나누려면 파일별 상태를 별도 표로 옮겨야 해 범위가 큼 → 하지 않음.
- **남은 틈**: 시험이 지나가지 않는 길의 쓰기는 실행 중 확인도 못 본다(회귀 97 사례 · E2E 114 단계가 지나는 길만). 타입 배열(`Float64Array`) 안의 값 바꾸기는 감싸지 않으므로 보지 않는다(`raGridMask` 처럼 공통 시간축 값을 비우는 것은 원래 설계).

## 40. 남은 구조 개선 검토 (0.94.6, 2026-12-17, 검토만)

### 40.1 잰 것

| 항목 | 값 | 비고 |
|---|---|---|
| 앱 스크립트 | 49개 · 12,023줄 | 큰 파일 `plot.js` 714 · `ingest.js` 609 · `tools.js` 561 · `icd.js` 559 · `params.js` 534 · `pptx.js` 500 · `shell.js` 496 |
| 최상위 전역 이름 | 1,158개 | 충돌 0 (정적 시험) |
| 함수 | 3,077개, 복잡도 평균 3.96 · 90 % 9 | 기준(20) 넘는 함수 91개. 큰 것 `makeSampleLong` 129(샘플 자료 만들기) · `xlsSheets` 60 · `renderSideProfile` 57 · `makeSample` 54 · `stackPlot` 53 · `landingEventOn` 52 · `takeoffEventOn` 51 · `guessMapping` 49 |
| 파일 사이 의존 | 서로 부르는 짝 57 · 한 덩어리 순환(SCC) 47개 파일 | 대부분 화면 ↔ 화면 (허브: `core.js` 44 · `app.js` 42 · `pptx.js` 27 · `shell.js` 26 파일이 씀). 전역 스크립트 구조라 동작 문제는 아님 |
| `xxxOn(D)` 순수 함수 안의 `S` · DOM 읽기 | 0곳 | 기본 인자 `c = S.cfg` 두 곳(`usarOn` · `vdUpper/Lower`)만 |
| 계산 · 상태 파일 → 화면 파일 의존 (이름 겹침을 빼고 실제로 확인한 것) | 4묶음 | 아래 40.2 의 1 · 2 · 3 |
| `S.files` 를 바꾸는 파일 | 3개 (`main` · `ingest` · `analyze`) | 0.94.6 에서 주인 표를 넓힘. `ingest` 9곳 · `analyze` 14곳 |
| 단위 시험 파일 | `tests/unit/run.js` 한 파일 901줄 · 284개 | 회귀는 0.6x 에서 사례별 파일 97개로 나눔 |
| MATLAB | `.m` 138개, 큰 것 `fta_app.m` 497 · `fta_usar2.m` 404 · `fta_compare.m` 301 | 같은 계산을 다시 짜 대조하는 것은 설계 |

### 40.2 개선안 (가치 ÷ 위험 순, 모두 결과 숫자 · 기록 필드 이름 그대로)

| # | 무엇이 문제 | 바꾸는 범위 | 얻는 것 | 위험 · 시험 | 크기 |
|---|---|---|---|---|---|
| 1 | 자료 읽기 파일 `ingest.js` 에 화면 색 · 표가 섞임: `sysColor` · `phColor` · `EVC` · `modeColor` · `sysModeHtml` · `discLabel` · `sigValTxt` (약 90줄, 491~581줄). 이 때문에 `ingest.js` 가 `plot.js`(`sysModeValues` · `seriesPal`) · `shell.js`(`isDark`) 를 부름 | 새 화면 파일 `modeview.js` 로 옮김 (`index.html` · static `FILES`). 체계모드 통계 `sysModeStats` · `computeModes` 는 `ingest.js` 에 둠 | `ingest.js` 가 화면 파일을 안 부름 (609 → 약 520줄) | 함수 본문 그대로 옮김. 정적 · 회귀 · E2E, 그림 색은 회귀 50번대 색 사례가 봄 | 작음 (반나절) |
| 2 | 열 지정 상태 `mapstate.js` 가 화면 파일 함수를 부름: `guessTimeCol`(`mapping.js`) · `defUnitOf`(`app.js`) | `guessTimeCol` 을 `params.js`(열 이름 판단) 로, `defUnitOf` 를 `cfg.js` 또는 `params.js` 로 | 열 판단이 Node 단위 시험에서 바로 돎 (지금은 브라우저 회귀로만) | 옮김뿐. 단위 시험에 시간 열 고르기 몇 개 더함 | 작음 |
| 3 | `icd.js` 559줄이 ICD 읽기 · 분해능 표(계산 · 상태 358줄)와 화면(163줄: `renderIcd` · `renderIcdList` · `renderResList` · `bindIcd` · `icdApplyToApp` · 내보내기)을 함께 가짐. `renderMapping` · `readMapping` · `renderExtraList` · `renderSideFoot` · `download` 를 부르고 `mapping.js` · `shell.js` · `ingest.js` · `mapstate.js` 와 서로 부름 | 화면 9함수를 `icd-ui.js` 로. `icd.js` 는 `icdOpen`(자료) · 사전 · `resTab` · `resPut` · CSV 읽기만 | ICD 해석을 Node 에서 단위 시험 가능, 순환 짝 4개 줄어듦 | 이벤트 연결 순서(`bindIcd`)만 조심. E2E ICD 단계 · 회귀 ICD 사례 | 중간 (하루) |
| 4 | 위 1~3 을 지키는 장치가 없음: 계산 · 상태 파일이 화면 함수를 다시 부르기 시작해도 시험이 모름 | 정적 시험 9 '층 방향': 계산 · 상태 파일 목록(25개)에서 화면 파일의 전역 이름을 부르면 실패. 이름 겹침(`E` · `W` · `base` · `note` · `msg` 같은 짧은 지역 이름)을 피하려고 ESLint 범위 분석의 '전역 참조' 만 셈. 예외: `pipeline.js`(다시 계산 순서 = 화면 갱신을 부르는 곳, 이유 목록) | 39.7 · 40 의 정리가 되돌아가지 않음 | 1~3 을 먼저 해야 0 에서 시작 | 작음 |
| 5 | 파일 객체 `S.files[i]` 에 읽기 기억(`cache` · `_tc`)과 시각 맞춤(`dayShift` · `dayBase` · `_st` · `range`)이 함께 붙어 주인이 셋 | 읽기 기억은 `ingest.js` WeakMap, 시각 맞춤은 `analyze.js` 결과 표(파일 → {shift, base, range})로. `S.files` 주인을 다시 `main.js` 하나로 | 파일 객체 = '연 파일 + 사용자가 정한 값' 만. 실행 중 확인 규칙이 더 좁아짐 | 시각 맞춤 값은 분석 메시지 · 기록(`record.js` files) 이 읽음 → 읽는 곳을 모두 바꿔야 함. 회귀 시각 · 자정 사례 · 기록 재현(10번) | 중간 |
| 6 | 단위 시험 한 파일 901줄 · 284개 | `tests/unit/` 아래 계산 파일별 묶음(사건 · 판정 · 연료 · 성능 · 품질 · 명령 추종 …)으로 나누고 `run.js` 는 모아 돌림. `--only 연료` | 찾기 · 고치기 쉬움, 회귀 사례 나누기와 같은 모양 | 시험 수 284 그대로인지 확인 | 작음 |

### 40.2a 한 것

- **안 1 (0.94.8)**: `ingest.js` 의 화면 표시 9개(`sinkTag` · `SYS_N` · `sysColor` · `PH_DARK` · `phColor` · `EVC` · `sysModeHtml` · `discLabel` · `sigValTxt` · `modeColor`)를 `modeview.js` 56줄로 옮김. `ingest.js` 609 → 556줄, `isDark` · `seriesPal` · `sysModeValues` 부름 0. 시험 기대값 그대로 통과.
- **안 2 (0.94.9)**: `guessTimeCol` · `GUESS` · `W` · `defUnitOf` → `params.js`, `fieldConv` → `mapstate.js`. 단위 시험 3개(시간 열 고르기 · 기본 단위).
- **안 3 (0.94.9)**: `icd.js` 559 → 450줄 + `icd-ui.js` 114줄. 화면 고리 `ICD.ui = { apply, render }` 는 `icd-ui.js` 가 걸고 `icd.js` 는 `icdUi()` 로만 부름. `icd.js` 를 Node 단위 시험 vm 에 넣고 ICD 숫자 · 머리줄 · 분해능 표 시험 4개.
- **안 4 (0.94.9)**: 정적 시험 9 '층 방향'. 계산 · 상태 파일 26개(계산 23 + `mapstate` · `ingest` · `icd`), 부를 수 있는 곳 = 같은 층 · `app.js` · `pipeline.js`. 이유 있는 예외: `geo.js` → `cfgPut`(S.cfg 주인 `mapping.js`) · `mapstate.js` → `fileTimeCol`(S.files 주인 `main.js`). `analyze.js` 는 분석 실행 · 화면 갱신을 부르는 곳이라 목록 밖.
- **안 6 (0.94.10)**: `tests/unit/run.js` 925줄 → 실행기 66줄 + 묶음 11개(`tests/unit/u01-core.js` ~ `u11-vault.js`, 20~169줄). 공통 도움(자료 만들기 · 표본 비행 `FL`)은 실행기가 `H` 로 넘김. 시험 295개 그대로, `--only 이름`.
- **안 5 (0.94.11)**: `F.cache` · `F._tc` → `fileMem(F)`, `F.dayShift` · `F.dayBase` · `F._st` · `F.range` → `fileAlign(F)` (`ingest.js` WeakMap, 파일을 빼면 같이 사라짐). 읽는 곳 7개 파일(`analyze` · `ingest` · `main` · `mapping` · `pptx` · `report` · `tab-evt`)을 바꿈. 주인 표 `files` = `main.js ingest.js` (analyze.js 빠짐). §40 개선안 6개 모두 끝.

### 40.3 하지 않을 것 (이유)

- **큰 순환 47개 파일 풀기 · ES 모듈 · 번들러**: 빌드 도구 없는 단일 HTML · 잠금판(`lock-html.js`) 구조에서 얻는 것보다 바꾸는 범위가 큼. 계산 쪽은 이미 순수 함수 · 순환 없음이라 남은 순환은 화면끼리.
- **복잡도 91개 한꺼번에 나누기**: 큰 것 중 `makeSampleLong` · `makeSample` 은 샘플 자료 만들기, `xlsSheets` 는 파일 형식 읽기, 나머지는 화면. 계산(`takeoffEventOn` · `landingEventOn`)은 단위 · 회귀 시험이 촘촘함. 그 함수를 고칠 때 나눔(§39 7 그대로).
- **MATLAB 쪽 줄이기**: 같은 계산을 따로 짜서 대조하는 것이 목적. `fta_app.m`(화면)만 커지면 나눔.

### 40.4 권하는 순서

1. **1 → 2 → 4** (합쳐 하루, 결과 숫자 바뀜 없음): 계산 · 상태 쪽이 화면을 부르지 않게 정리하고 정적 시험으로 묶음.
2. **3** (하루): ICD 화면 떼기, 4 의 목록에 `icd.js` 를 넣음.
3. **6** (반나절): 다음에 단위 시험을 더할 때 같이.
4. **5**: 파일 읽기 · 시각 맞춤을 고칠 일이 생길 때 같이 (단독으로는 위험 대비 이득이 작음).
5. 그대로 남은 것: §39 1 (실제 MATLAB 확인, 사용자 PC 결과 기다림) · 6 (`dist/`, 지우지 않음) · 7 · 8 (고칠 때).


## 41. 기술 부채 점검과 처리 (0.95.2, 2026-12-19)

0.95.0 (이륙거리 판정 합침) · 0.95.1 (좁은 창 배치) 뒤에 기술 부채를 다시 점검했습니다. 점수 = (영향 + 위험) × (6 − 품). 사용자가 1 · 2단계 모두와 3단계 중 '보내는 값 정의 확인'만 하라고 했습니다.

| # | 항목 | 점수 | 처리 |
|---|---|---|---|
| 1 | 성능 · 커버리지 다시 재기 (마지막 0.94.4) | 30 | 0.95.2 에서 다시 잼 (README 시험 표) |
| 2 | TakeoffLearn 으로 보내는 값의 정의 | 30 | 고침 (아래 41.1) |
| 3 | 창 폭별 화면 그래프 겹침 E2E | 24 | E2E 에 1000 · 1366 px 단계를 넣음. 이 시험이 실제 겹침 세 가지를 찾아 고침 (41.2) |
| 4 | 그림 정리 엔진이 `pptx.js` 안에 있어 화면 `plot.js` 가 발표 자료 파일에 기댐 | 24 | `figtidy.js` 로 뗌 (동작 그대로, 41.3) |
| 5 | TakeoffLearn 자료가 분석기 금고(VAULT) 밖 평문 저장 | 18 | 하지 않음 (사용자 범위 밖). 남음 |
| 6 | TakeoffLearn 새 묶음 갈아 끼우기가 손 작업 | 16 | `scripts/takeoff-update.js` (41.4) |
| 7 | 이 문서가 0.94.6 에서 멈춤 | 15 | 이 절 |
| 8 | 복잡한 함수 (`renderSideProfile` 57 · `stackPlot` 53 · `figTidyStack` 50) | 10 | 0.95.3 에서 나눔 (§42) |
| 9 | Playwright 1.66.0 → 1.66.1 | 10 | 올림 |

### 41.1 보내는 값 정의 (`tkolink.js`)

엔진(`takeoff_engine.js`, 고치지 않음)을 읽고 칸마다 분석기 값의 정의가 맞는지 확인했습니다.

- 이륙속도: 엔진은 해면 환산 속도(EAS)로 보고 √σ 로 나눠 진대기속도를 만듭니다. CAS 를 보내던 것을 **EAS 열이 있으면 EAS** 로 바꿨습니다 (마지막 바퀴가 떨어진 때). EAS 열이 없으면 CAS 를 보내고 확인할 것에 적습니다.
- 고도: QNH 칸을 비우므로 엔진은 기압고도로 봅니다. 고도 열 이름에 기압 · baro · press 등이 없으면 해발고도로 보고 확인할 것에 적습니다 (`tkoAltKindOn`).
- 15 m 거리: 전파고도가 없으면 비어 있었습니다. 이륙완료 높이 설정이 15 m(±0.5)일 때만 이륙완료까지 거리를 보내고 확인할 것에 적습니다.
- 바람: 10 m 높이 보정 값 · 잰 높이 10 을 보내고 엔진이 자기 기준 높이(2 m)로 1/7 승 환산합니다. 맞습니다.
- 측풍 · 돌풍: 엔진 계산에 쓰지 않고 표에만 보입니다. 그대로.
- 지상활주: 이륙시작 ~ 마지막 바퀴가 떨어진 때. 엔진의 '바퀴가 떨어질 때까지' 와 같습니다.
- 단위 시험 9개 더함 (고도 열 종류 · EAS 우선 · 15 m 대체 · 아닐 때 비움).

### 41.2 창 폭별 겹침 시험이 찾은 것

1500 px 창에서만 재던 화면 그래프 겹침을 1000 · 1366 px 에서도 잽니다. 처음 돌렸을 때 두 테마 모두 실패했고, 원인은 셋이었습니다.

1. 창 크기가 바뀌면 Plotly 가 숨은 탭 그래프의 크기를 나중에(보일 때) 다시 맞추는데(autosize), 그때 글자 정리를 다시 하지 않아 옛 폭 자리 그대로 범례 · 이름표가 겹침. `screenTidy` 가 `plotly_relayout`(autosize) 를 받아 다시 정리합니다.
2. 바깥 범례를 오른쪽 세로축 눈금 위(`legend.x = 1.02`)에 둠. `outsideLegend` 가 오른쪽 축 눈금 · 이름 폭을 재서 그만큼 띄웁니다.
3. 정리한 뒤에도 범례가 글자와 겹치면 (칸 안 범례 위로 공역 이름표가 옮겨짐 · 위 범례가 두 줄) 범례 자리를 다시 고르고 한 번 더 정리 (`legendRetry`).

### 41.3 `figtidy.js`

`pptx.js` 의 `textW` · `figTidy*` (내보내는 그림 정리)와 `figBoxes` · `figOverlaps` · `figMoveKind` · `figPlotBoxes` · `figLinePts` · `figPlace` · `figDeclutter` (글자 겹침 정리)를 그대로 옮겼습니다. `pptx.js` 674 → 433줄, `figtidy.js` 246줄. 화면 그래프(`plot.js` · `plot-tools.js`)가 발표 자료 파일에 기대지 않습니다. 함수 이름 · 동작은 그대로라 회귀 · E2E 기대값은 바꾸지 않았습니다.

### 41.4 `scripts/takeoff-update.js`

새 묶음(폴더 또는 .zip)을 받아 `vendor/takeoff` 를 통째로 바꾸고, 지금 html 에서 떼어 둔 받기 코드를 시작 줄 뒤에 다시 넣고, `tests/takeoff.js` 의 엔진 확인값을 바꾼 뒤 묶음 시험을 돌립니다. 실패하면 되돌립니다. 지금 묶음에서 받기 코드를 뺀 것으로 돌려 결과가 지금 파일과 글자 하나까지 같음을 확인했습니다.

### 41.5 남은 것

- 5 (TakeoffLearn 저장소 암호화): 사용자 범위 밖. 하려면 TakeoffLearn html 의 `load` · `save` 를 분석기 금고로 돌려야 해서 받은 묶음을 고치는 범위가 커짐.
- 8 (복잡한 함수): 고칠 일이 생길 때 같이.

## 42. 복잡한 함수 정리와 남은 구조 보완 (0.95.3, 2026-12-19)

### 42.1 복잡한 함수 셋을 단계별로 나눔 (동작 그대로)

| 함수 | 전 | 후 | 나눈 단계 |
|---|---|---|---|
| `renderSideProfile` (`tab-trk.js`) | 57 | 10 | 높이 선 · 활주로 꾸밈 · 접지 상자 · 표식 · 제목 · 배치 (도움 함수 8개, 가장 큰 것 11) |
| `stackPlot` (`plot.js`) | 53 | 20 | 칸 묶기 · 색 먼저 정하기 · 세로축 하나 · 여백 · 가로축 · 사건선 · 그린 뒤 처리 · 확대 다시 그리기 (`spRedraw`, 가장 큰 것 14) |
| `figTidyStack` (`figtidy.js`) | 50 | 10 | 칸 사이 틈 · 새 칸 범위 · 축 이름 옮기기 · 주석 따라가기 (가장 큰 것 16) |

- 확인 방법: 표본 자료의 난수와 날짜를 고정하고, 화면 그래프의 모든 `Plotly.react` 자료 · 배치와 보고서용 그림 배치(`figLayout`)를 해시로 떠서 고치기 전과 비교했습니다. 세 함수 모두 같았습니다. 일부러 값 하나를 바꾸면 해시가 달라지는 것도 확인했습니다.
- 정적 시험의 기준(20) 초과 함수: 96개 → 92개 (셋과 `stackPlot` 안의 확대 다시 그리기 함수).
- 회귀 · E2E 기대값은 바꾸지 않았습니다.

### 42.2 구조적으로 보완이 필요한 것 (검토만)

점수 = (영향 + 위험) × (6 − 품). 높은 순.

| # | 항목 | 근거 | 보완 방법 | 영향 | 위험 | 품 | 점수 |
|---|---|---|---|---|---|---|---|
| 1 | 복잡도 기준이 막지 않고 알리기만 함 | 정적 시험이 20 초과를 '검토 필요'로만 적어 0.94.0 87개 → 0.95.2 96개로 늘었음 | 지금 92개를 상한으로 잡고 늘면 실패 (줄면 상한을 낮춤). 새 함수는 20 이하 | 3 | 3 | 1 | 30 |
| 2 | 화면 그리기 함수가 자료 계산 · 배치 · 이벤트 연결을 한 몸에 가짐 | 남은 큰 화면 함수: `renderOverview` 47 · `themeLayout` 47 · `renderEvtWind` 38 · `drawTimeline` 36 · `figPlace` 36 · `figDeclutter` 49 | 이번 셋과 같은 방법(문맥 객체 + 단계 함수, 해시로 확인)으로 고칠 일이 생길 때 하나씩 | 3 | 2 | 2 | 20 |
| 3 | 이륙거리 판정(TakeoffLearn) 자료가 금고 밖 평문 | `TakeoffLearnWeb.v1` 를 받은 묶음이 직접 읽고 씀. 분석기 자료는 잠금 · 암호화 금고에 있음 | 받은 묶음의 저장을 분석기 금고로 돌리는 작은 연결부를 받기 코드('fta-tko-add')에 둠 (엔진은 그대로) | 2 | 3 | 3 | 15 |
| 4 | 탐지 함수가 길고 분기가 많음 | `landingEventOn` 52 · `takeoffEventOn` 51 · `detectRTO` · `trackingAnalysis` 51 · `tkoRowOn` 42 | 단위 · 회귀 시험이 있어 위험은 낮음. 판정 기준을 고칠 때 단계 함수로 | 2 | 2 | 3 | 12 |
| 5 | 모듈 없이 전역 스크립트 57개를 순서대로 읽음 | 최상위 함수 약 950개가 한 이름 공간. 충돌은 정적 시험이 막지만 누가 누구를 부르는지는 사람이 따라가야 함 | 빌드 없이 단일 HTML 을 지켜야 하므로 ES 모듈은 하지 않음. 대신 파일 머리에 '내놓는 함수' 목록을 적고 정적 시험이 목록 밖 호출을 셈 | 2 | 1 | 3 | 9 |
| 6 | 그림 정리가 DOM 글자 재기에 기댐 | `figtidy.js` 는 `textW` · 실제 그린 상자로 겹침을 잼. Node 에서 단위 시험이 안 되고 E2E 로만 확인 | 상자 계산(배치 → 상자 목록)과 재기를 나눠 계산 쪽을 단위 시험 | 2 | 2 | 4 | 8 |
| 7 | 시험 자료 생성 함수가 가장 복잡 | `makeSampleLong` 129 · `makeSample` 54 | 제품 동작과 무관. 표본 자료를 바꿀 때 신호별 함수로 | 1 | 1 | 2 | 8 |
| 8 | 같은 계산을 HTML · MATLAB 두 벌로 유지 | 의도한 설계 (MATLAB 독립 확인). 기록 계약 · 예제 비교 · 연동 E2E 가 어긋남을 잡음 | 그대로. 새 계산은 `add-calc-feature` 체크리스트 | 1 | 2 | 5 | 3 |

권장 순서: 1 (하루 안, 결과 숫자 안 바뀜) → 2 (고칠 일이 생기는 화면부터) → 3 (사용자 결정 필요: 받은 묶음 쪽 연결부를 늘리는 일).

## 43. 복잡도 상한 시험과 큰 화면 함수 정리 (0.95.4, 2026-12-19)

§42.2 의 1 · 2 번을 했습니다.

### 43.1 복잡도 상한 (`tests/reliability/static.js` `MAX_OVER`)

- 복잡도 기준(20) 넘는 함수 수가 `MAX_OVER`(지금 86)보다 많으면 정적 시험이 실패합니다. 같으면 통과, 적으면 통과하면서 "MAX_OVER 를 N 으로 낮추세요" 라고 알립니다 (상한은 내려가기만 함).
- 함수 하나를 고쳐 20 을 넘게 만들면 그만큼 다른 함수를 나누거나 그 함수를 나눠야 합니다.

### 43.2 큰 화면 함수 정리 (동작 그대로)

| 함수 | 전 → 후 | 나눈 단계 |
|---|---|---|
| `renderOverview` (`shell.js`) | 47 → 3 | 카드 줄(`ovKpis` · 판정 · 이륙 · 연료 · 품질 카드) · 지도 · 고도 그래프 · 이착륙 카드 · 조종방식 표 · 체계모드 · 품질 |
| `themeLayout` (`shell.js`) | 47 → 9 | 테마 색 · 바탕/글꼴 · 범례/제목 · 축 하나 |
| `drawTimeline` (`shell.js`) | 36 → 12 | 고도 윤곽 · 방식/비행 띠 · 이착륙/시험점 · 선택 구간/커서 |
| `renderEvtWind` (`tab-trk.js`) | 38 → 12 | 바람 선 · 오른쪽 축 선 · 평균 구간 · 사건선 · 제한선 · 오른쪽 축 |
| `figDeclutter` (`figtidy.js`) | 49 → 11 | 이름표 옮기기 · 여백 · 범례 · 머리줄 자리 |
| `figPlace` (`figtidy.js`) | 36 → 7 | 사건 이름표 · 선 끝 이름(칸별) · 자료 위 이름표 |

- 가장 큰 도움 함수는 17 (`themeAxis`).
- 확인: 표본 자료의 난수 · 날짜를 고정하고 라이트 · 다크 두 테마에서 (1) 모든 `Plotly.react` · `Plotly.relayout` 입력, (2) 탭마다 그린 뒤 최종 배치(글자 정리 끝난 것), (3) 보고서 그림(`figRender`, 머리줄 · 겹침 정리 포함), (4) 개요 카드 · 표 HTML, (5) 타임라인 캔버스 그림을 해시로 떠서 고치기 전과 비교했습니다. 모두 같았고, 값을 일부러 바꾸면 해시가 달라지는 것도 확인했습니다.
- 기준 초과 92 → 86.

### 43.3 남은 큰 함수

화면: `tools.js` 의 익명 함수 46 · 36 · `correctEvent` 33 · `showTab` 29 · `figTidyLegend` 27. 계산 · 탐지: `landingEventOn` 52 · `takeoffEventOn` 51 · `trackingAnalysis` 51 (단위 · 회귀 시험 있음). 시험 자료: `makeSampleLong` 129. 상한이 늘지 않게 막으므로, 고칠 일이 생길 때 하나씩 나눕니다.

## 44. 24시간 · 2 GB 자료 구조 (0.96.0, 2026-12-19)

사용자: "24시간 이상 비행시험 데이터 2GB 이상 불러와서 하는 경우가 많음. 효율적이고 렉이 안 걸리고 분석에 빠짐이 없이".

### 44.1 잰 것 (3.2 GB · 24시간 · 열 284개 · 분석 신호 49개, 4코어 시험 PC, 전역 상태 감시 끔)

| 단계 | 0.95.4 | 원인 |
|---|---|---|
| 분석 전체 | 37 s | 파일 지문(SHA-256, 순수 JS 113 MB/s) 29 s 를 기다림. 값 읽기(Web Worker 3개)는 6 s |
| 가장 긴 멈춤 | 6.2 s | 신호 만들기 1.6 · 공통 시간축 1.1 · 다시 계산 2.8 (품질 1.4) 을 한 번에 |
| 공통 시간축 | 17 Hz | 점 수 상한 150만 → 원본 20 Hz 를 줄임. 한계 초과는 공통 시간축으로 봐서 짧은 봉우리를 놓칠 수 있음 |
| 시각 배열 | 같은 내용 49벌 | 시간 열이 같아도 신호마다 새 배열 (24시간 20 Hz 하나가 14 MB) |

### 44.2 바꾼 구조

1. **지문은 뒤에서** (`ingest.js` `fileHashBg` · `fileHashesReady`). 지문을 쓰는 곳(기록 저장 · 보고서 · 내보내기 · MATLAB · 비교 · 재현 확인)이 쓰기 직전에 기다림. 지문을 먼저 끝내는 계약은 이 함수 한 곳.
2. **단계 사이 쉼** (`pipeline.js` `recalcSteps`, `analyze.js` `anaYield` · `anaLock`). 단계 표(`PIPE_STAGES`)는 그대로이고 각 단계에 진행 글 `label` 만 더함. 쉬는 동안 `S` 는 반쯤 바뀐 상태라 입력을 막음(`body.ana-lock`). 설정만 바꾼 다시 계산(`recalc`)은 짧아서 그대로 한 번에.
   시험이 분석 끝을 `S.ev` 로 기다리던 5곳은 `S.ev && !S.busy` 로 바꿈.
3. **판정은 원본 샘플** (`limits.js` `excRunRaw`). 공통 시간축은 그리기 · 사건 탐지용이고, 값이 넘었는지는 원본으로. 끊김 기준은 `resample` 과 같은 식이라 계산 기억 키에 `maxGap` 을 더함.
4. **공통 시간축 상한** 220만 점 (`GRID_MAX`), 원본보다 성기면 알림(`gridCoarse`). 상한 3e6 점(메모리 보호)은 그대로.
5. **시각 배열 한 벌** (`tIntern`): 내용이 같은 배열은 먼저 만든 것을 씀. 시각 배열을 제자리에서 고치는 곳이 없음을 확인함(이어 붙이기 전 조각만 고침).

### 44.3 남은 것

- 품질 점검(`qualityOn`) 1.4 s 와 공통 시간축 만들기 1.1 s 는 한 덩어리로 남음. 더 줄이려면 신호별로 나눠 쉬거나 Web Worker 로 옮겨야 함 (자료 복사 비용이 큼).
- 원본 값 캐시(`fileMem(F).cache`)는 64비트 숫자 그대로. 다시 분석할 때 다시 읽지 않으려고 두는 것이라 지우지 않음.
- 3D 경로 · 시간 그래프는 이미 화면 점 수로 줄여 그림 (확대하면 원본).

## 45. 대용량 구조 보완 (0.96.1, 2026-12-19)

§44 뒤 남은 틈 7가지를 모두 했습니다 (사용자 "전부 시간을 내서 수행해줘").

| # | 틈 | 바꾼 것 |
|---|---|---|
| 1 | 설정을 바꾼 다시 계산은 한 번에 (24시간에서 약 3 s 멈춤) | `recalcUI` (analyze.js): 공통 시간축 `RECALC_BIG` 30만 점 이상이면 `recalcSteps` 로 쉬면서 · 입력 막음. 작은 자료는 결과를 곧바로 읽는 곳이 그대로 맞게 바로. 부르는 곳 6곳 |
| 2 | 계산 중 창 크기 · 지문 끝 · 시간 맞춘 그리기가 반쯤 만든 자료를 그릴 수 있음 | `anaLater(이름, 함수)`: 잠긴 동안 `drawTimeline` · `showTab` · `renderInfo` 를 미루고, 다 만들었으면 버림(어차피 새로 그림) · 실패면 한 번씩 |
| 3 | 4 의 근본 해결: 실패하면 반쯤 바뀐 `S` 가 남음 | `stateSnap` · `stateRestore` (app.js, S 를 만든 파일): 계산 시작 전 얕은 복사, 실패하면 되돌림. 단계는 `S` 필드를 새 값으로 바꿔 넣고 이전 값을 제자리에서 고치지 않으므로 얕은 복사로 충분 |
| 4 | 공통 시간축 1.1 s · 품질 1.4 s 한 덩어리 | `buildGridSteps` · `qualitySteps` (generator): 신호 하나 · 점검 묶음 하나마다 멈출 수 있음. 분석은 `anaSteps` 가 40 ms 씩 돌림, 단계 표에 `steps` 칸. `buildGrid` · `qualityOn` 은 같은 결과를 한 번에 (단위 시험) |
| 5 | 원본 값 캐시 64비트 (24시간 약 400 MB) | `cache32Ok` · `cacheV`: 신호가 어차피 32비트가 되는 열(위경도 · 시간 맞춤 · 단위 변환 · 1e5 이상 값이 아닌 열)은 32비트. 신호 값은 비트까지 같음. 나중에 단위 변환을 고르면 그 열은 64비트로 다시 읽음 |
| 6 | 최대 피치 · 롤 · 접지 nz 는 공통 시간축에서 (보간이 봉우리를 깎음) | `sigPeakOn` (core.js): 원본 샘플과 공통 시간축 중 큰 쪽. 계산 신호 · 레이더 고도 상한 신호는 공통 시간축만. MATLAB 그림 `fg_perf` 의 접지 nz 제목은 공통 시간축 값이라 원본 봉우리가 더 크면 약간 작게 보일 수 있음 (판정 · 기록은 HTML 값) |
| 7 | 분석 중 조작 · 멈춤 시간을 CI 에서 보는 시험 없음 | E2E `bigScenario`: 5시간 · 열 124개(212 MB) 파일로 분석 중 창 크기 · 탭 그리기 미룸, 다시 계산 잠금, 실패 되돌림, 멈춤 3 s 상한, 캐시 32비트. 약 20 s |

남은 것: 계산을 Web Worker 로 옮기면 멈춤이 0 에 가까워지지만, 신호 · 시간축(24시간 약 800 MB)을 넘기는 비용과 모든 계산 파일을 Worker 에서도 읽게 하는 구조 변경이 큼. 지금 가장 긴 멈춤(약 1 s)이면 쓸 만하다고 보고 미룸.

