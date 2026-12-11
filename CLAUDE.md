# 작업 규칙

- 사용자에게는 한국어로 답한다.
- **신뢰성 시험은 코드가 바뀌었을 때만 돌린다.** 코드 = 저장소 맨 위 `*.js`, `index.html`, `vendor/`, `scripts/`, `tests/`, `package*.json`, `.github/workflows/test.yml`.
  README·`docs/` 만 바꾼 경우에는 `npm run static` · `npm test` · `npm run fuzz` · `npm run e2e` · `npm run perf` · `npm run coverage` 를 돌리지 않는다 (GitHub Actions 도 같은 조건, `test.yml` 의 `paths`).
- 코드를 바꾸면: `npm run static` → `npm test` → `npm run fuzz` → `npm run e2e` 를 모두 통과시킨 뒤 커밋한다. 성능·커버리지(`perf`, `coverage`)는 계산 로직이나 대용량 처리를 바꿨을 때 돌린다.
- 시험 결과 수치가 바뀌면 `README.md` 시험 표와 `docs/reliability-report.md` 를 갱신하고, 버전을 올리면 `docs/changes.md` 에 적는다.
- 한 번에 돌리기: `npm run check -- --accept-html` (static → unit+회귀 → fuzz → e2e, 실패 줄 · 합계만 보이고 처음 실패에서 멈춤, 모든 줄은 `--verbose`). 개별 시험도 `FTA_QUIET=1` 이면 실패 줄 · 합계만 보인다.

# MATLAB 패키지 (`matlab/`)

- `matlab/` 를 바꾸거나, MATLAB 이 따라 하는 HTML 계산 파일(`core.js` · `cfg.js` · `usar2.js` · `fuel.js` · `perf.js` · `record.js` · `mlink.js` 등)을 바꾸면 `npm run matlab` 을 통과시킨 뒤 커밋한다 (기본값 표 · 예제 3종 `--check` → Octave 자체 시험 → 연동 e2e). GitHub Actions `matlab.yml` 도 `matlab/**` · 맨 위 `*.js` 가 바뀌면 같은 단계를 돈다.
- `cfg.js` 설정을 더하거나 바꾸면 `node scripts/matlab-defaults.js` 로 `matlab/fta_defaults.json` 을 다시 만든다.
- **기록 계약**: MATLAB 이 읽는 분석 기록(`analysisRecord`) 필드를 새로 만들면 `matlab/fta_contract.json` 의 `fields` 에 경로와 처음 나온 버전을 넣고, 해당 예제를 `node matlab/tests/make_*.js` 로 다시 만든다. 기록 필드 이름 · 판정 항목 이름은 바꾸지 않는다.
- 새 계산 기능(HTML + MATLAB)을 더할 때는 프로젝트 스킬 `add-calc-feature` 의 체크리스트를 따른다.
