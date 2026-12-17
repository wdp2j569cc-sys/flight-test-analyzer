# 코드 구조 검토 (지금 상태)

> 지난 검토 · 진행 기록(§1~§32, v0.52~v0.82.13)은 [`architecture-history.md`](architecture-history.md) 로 옮김 (절 번호 그대로).
> 이 파일에는 지금 모양과 남은 일만 둠. 새 검토는 §34 부터 이어 씀. 가장 최근: §36 (v0.90.6).

## 지금 모양 (v0.82.13, §34 · §35 는 v0.84.1)

- **HTML**: 빌드 도구 없는 전역 스크립트 45개 (`index.html` 순서), 단일 HTML 은 `scripts/single-html.js`. 잠금(`vault.js`) · 오프라인 · iPhone 제약.
- **계산 핵심은 순수 함수** `xxxOn(D)` (`D = dataOf()` = 자료 · 설정): 사건 · 판정 · 불확도 · 연료 · 성능 · 품질 · GNSS · 시험 계획. Node 단위 시험(`tests/unit/run.js`)이 브라우저 없이 돌림.
- **다시 계산 순서**는 `pipeline.js` 표 한 곳 (이착륙 → 연료 → 성능 → 계산 신호 → 모드 → 품질), 계산 기억은 `pipeMemo` 한 규칙.
- **분석 실행**은 `analyze.js` 단계 함수(`ana*`), 설정 저장은 `cfgSet` 한 곳, 신호 고치기는 `sigFixOn` 한 곳.
- **MATLAB** (`matlab/`): 같은 계산을 다시 하고 `fta_compare` 로 줄마다 대조, 기록 계약(`fta_contract.json`) · 예제 `--check` · 연동 e2e.
- **지키는 장치 (정적 시험)**: 코딩 규칙 · 전역 이름 충돌 · HTML 주입 경로 · 코드 실행 함수 · 숨은 선택 의존(이유 목록 8곳) · 300자 넘는 줄 기준 · 전역 상태 주인(`S.tsSel` · `S.tsRange` · `S.res`).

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
