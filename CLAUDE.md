# 작업 규칙

- 사용자에게는 한국어로 답한다.
- **배포는 사용자가 '배포해줘' 하고 요청할 때만 한다** (사용자 지시, 2026. 12. 19.). 그 전에는 `npm run dist` · `npm run single` · 단일 HTML · MATLAB zip 만들기와 파일 보내기를 하지 않는다. 시험 · 커밋 · push 는 평소대로 (push 는 괜찮다고 함).
- **신뢰성 시험은 코드가 바뀌었을 때만 돌린다.** 코드 = 저장소 맨 위 `*.js`, `index.html`, `tsconfig.json` · `globals.d.ts`, `vendor/`, `scripts/`, `tests/`, `package*.json`, `.github/workflows/test.yml`.
  README·`docs/` 만 바꾼 경우에는 `npm run static` · `npm test` · `npm run fuzz` · `npm run e2e` · `npm run perf` · `npm run coverage` 를 돌리지 않는다 (GitHub Actions 도 같은 조건, `test.yml` 의 `paths`).
- 코드를 바꾸면: `npm run static` → `npm test` → `npm run fuzz` → `npm run e2e` 를 모두 통과시킨 뒤 커밋한다. 성능·커버리지(`perf`, `coverage`)는 계산 로직이나 대용량 처리를 바꿨을 때 돌린다.
- 시험 결과 수치가 바뀌면 `README.md` 시험 표와 `docs/reliability-report.md` 를 갱신하고, 버전을 올리면 `docs/changes.md` 에 적는다.
- 정적 시험은 복잡도 20 넘는 함수 수가 `tests/reliability/static.js` 의 `MAX_OVER` 를 넘으면 실패한다. 새 함수는 20 이하로 나누고, 줄었으면 `MAX_OVER` 를 그 수로 낮춘다.
- 한 번에 돌리기: `npm run check -- --accept-html` (static → unit+회귀 → fuzz → e2e, 실패 줄 · 합계만 보이고 처음 실패에서 멈춤, 모든 줄은 `--verbose`). 개별 시험도 `FTA_QUIET=1` 이면 실패 줄 · 합계만 보인다.

- **사용 환경은 PC(데스크톱 브라우저 · MATLAB)뿐이다.** 휴대폰 · 좁은 화면은 설계 · 검토 · 시험에서 고려하지 않는다 (사용자 지시, 2026. 12. 15.). 휴대폰 배치 · 좁은 화면 코드와 시험은 0.90.3 에서 지웠다.

# 화면 · 보고서 글 (공문서 표기, v0.81)

- 날짜는 `ofcDate()` (MATLAB `ftdate`) 로 `2026. 12. 4.`, 시각은 24시각제 `13:05`. 쌍점은 앞말에 붙이고(`기준: 값`), 물결표는 앞뒤를 붙인다(`09:00~11:00`).
- 보고서 제목 번호는 `ofcOutline` 이 매긴다 (`1.` → `가.` → `1)`, 끝에 `끝.`) — 제목에 번호를 직접 쓰지 않는다.
- 안내 글은 줄표(—)로 잇지 말고 마침표 · 쌍점 · 괄호로, 명령형 '~할 것' 대신 '~하세요'. 맞춤법은 한국어 공문서 작성 스킬 목록대로.
- 다시 읽어 들이는 자료(분석 기록 · CSV · 프로필 JSON)는 ISO `2026-12-04` 그대로. 회귀 사례 84 가 모든 탭 · 보고서를 검사한다.

# 이륙거리 판정 (TakeoffLearn, `vendor/takeoff/`)

- 엔진 `vendor/takeoff/web/takeoff_engine.js` 와 묶음 검증 파일은 고치지 않는다. 새 묶음을 받으면 통째로 바꾸고, `TakeoffLearn_web.html` 끝의 분석기 받기 코드('fta-tko-add')를 다시 넣은 뒤 `tests/takeoff.js` 의 `ENGINE_SHA` 를 바꿔 `npm run takeoff` 를 통과시킨다.
  이 단계는 `node scripts/takeoff-update.js <새 묶음 폴더 또는 .zip>` 가 한 번에 한다 (`--dry` 는 확인만, 실패하면 되돌림).
- 분석기 → TakeoffLearn 값 옮기기는 `tkolink.js` 한 곳 (칸 순서 · 단위 · 부호는 `vendor/takeoff/web/INTEGRATION.md` 4절).

# MATLAB 패키지 (`matlab/`)

- `matlab/` 를 바꾸거나, MATLAB 이 따라 하는 HTML 계산 파일(`core.js` · `cfg.js` · `usar2.js` · `fuel.js` · `perf.js` · `record.js` · `mlink.js` 등)을 바꾸면 `npm run matlab` 을 통과시킨 뒤 커밋한다 (기본값 표 · 예제 3종 `--check` → Octave 자체 시험 → 연동 e2e). GitHub Actions `matlab.yml` 도 `matlab/**` · 맨 위 `*.js` 가 바뀌면 같은 단계를 돈다.
- `cfg.js` 설정을 더하거나 바꾸면 `node scripts/matlab-defaults.js` 로 `matlab/fta_defaults.json` 을 다시 만든다.
- **기록 계약**: MATLAB 이 읽는 분석 기록(`analysisRecord`) 필드를 새로 만들면 `matlab/fta_contract.json` 의 `fields` 에 경로와 처음 나온 버전을 넣고, 해당 예제를 `node matlab/tests/make_*.js` 로 다시 만든다. 기록 필드 이름 · 판정 항목 이름은 바꾸지 않는다.
- 새 계산 기능(HTML + MATLAB)을 더할 때는 프로젝트 스킬 `add-calc-feature` 의 체크리스트를 따른다.
