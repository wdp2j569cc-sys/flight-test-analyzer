# 작업 규칙

- 사용자에게는 한국어로 답한다.
- **신뢰성 시험은 코드가 바뀌었을 때만 돌린다.** 코드 = 저장소 맨 위 `*.js`, `index.html`, `vendor/`, `scripts/`, `tests/`, `package*.json`, `.github/workflows/test.yml`.
  README·`docs/` 만 바꾼 경우에는 `npm run static` · `npm test` · `npm run fuzz` · `npm run e2e` · `npm run perf` · `npm run coverage` 를 돌리지 않는다 (GitHub Actions 도 같은 조건, `test.yml` 의 `paths`).
- 코드를 바꾸면: `npm run static` → `npm test` → `npm run fuzz` → `npm run e2e` 를 모두 통과시킨 뒤 커밋한다. 성능·커버리지(`perf`, `coverage`)는 계산 로직이나 대용량 처리를 바꿨을 때 돌린다.
- 시험 결과 수치가 바뀌면 `README.md` 시험 표와 `docs/reliability-report.md` 를 갱신하고, 버전을 올리면 `docs/changes.md` 에 적는다.
