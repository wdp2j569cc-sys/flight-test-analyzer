# 실 비행시험 이착륙 누적 분석 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 분석기에서 무인기를 골라 이륙을 이륙거리 판정 표에 저장하고, 착륙을 분석기 누적 저장소에 저장하며, 도구 탭 '이착륙 실측 누적'에서 중량 · 기온 구간별로 실측과 (이륙은) 기준자료 예측 대비 %를 본다.

**Architecture:** 이륙 원본은 TakeoffLearn 저장소. 받기 코드(화면 파일 끝, 엔진 그대로)가 `fta-tko-get` 에 표 + 엔진 진단(`corrFromTests`)을 돌려준다. 분석기 순수 파일 `accum.js` 가 착륙 줄 · 저장 합치기 · 구간 통계 · 직선 맞춤을 맡고, `tool-accum.js` 가 화면을 그린다.

**Tech Stack:** 빌드 없는 전역 스크립트, Plotly(`drawPlot`), Playwright E2E, Node vm 단위 시험.

**Spec:** `docs/superpowers/specs/2026-12-19-flight-test-accum-design.md`

## Global Constraints

- 엔진 `vendor/takeoff/web/takeoff_engine.js` · 묶음 검증 파일은 고치지 않는다. 받기 코드는 **한 message 처리기 안에** 둔다 (`scripts/takeoff-update.js` `patchOf` 가 처리기 하나를 떼어 다시 넣음).
- 계산 파일(`accum.js`)은 `// @ts-check`, 전역 `S` · `document` · `$(` 금지, `index.html` · static `FILES` · `LAYER_CALC` · unit vm 목록에 등록.
- 저장 키는 `fta.` 로 시작 (`fta.accum.ld`, `fta.accum.ac`, `fta.accum.ui`) → 잠근 배포판 금고가 암호화.
- 화면 글: 공문서 표기 (쌍점 앞말에 붙임, 줄표 금지, '~하세요', 날짜 `ofcDate`, 화면에 버전 번호 없음). JSON 날짜는 ISO.
- 복잡도 20 넘는 새 함수 없음 (`MAX_OVER` 86). 배포 파일(`npm run dist` · `single`)은 만들지 않는다.
- 버전 0.98.0 (`app.js` 2줄, `package.json` 3줄, `npm install`).

## Review Focus

- 기준자료 오류 무인기(엔진 `Ms[k].ok` 거짓): 이륙 누적은 실측 표 · 그래프가 나오고 예측 칸은 '-' (단위: `toAccRows` refError 사례).
- 표에 줄이 0개 · 사용 1 줄이 0개: 빈 안내 글, 그래프 오류 없음 (단위: `accBinsOn([])`, E2E 착륙 빈 화면).
- 같은 시험 ID 다시 저장: 새 줄이 아니라 고침 (단위 `ldStoreMerge`).
- 형식이 틀린 JSON 가져오기: 저장소를 덮어쓰지 않고 알림 (단위 `ldStoreFromJSON` 틀린 입력).
- 중량 · 기온이 NaN 인 줄: 구간 표에서 빠지고 줄 표에는 '-' (단위 `accBinsOn`).

---

### Task 1: TakeoffLearn 받기 코드 — 무인기 지정 · 자료 요청

**Files:**
- Modify: `vendor/takeoff/TakeoffLearn_web.html` (끝의 'fta-tko-add' 처리기만)
- Modify: `tests/takeoff.js`

**Interfaces:**
- Produces: 메시지 `{type:'fta-tko-add', ac?: 0|1|2, quiet, rows}` → 답 `{type:'fta-tko-added', added, updated, ac: 이름, k}`.
  메시지 `{type:'fta-tko-get'}` → 답 `{type:'fta-tko-data', k: 지금 고른 번호, names: [3], tests: [3][줄][18 숫자|null], info: [3][줄][6 글], dg: [3][줄]{ s0, dm, pct, status, note }}` (NaN → null).
  `dg` = `E.corrFromTests(Ms[k], S.Tests[k], S.Cfg).Dg`: `s0 = Sstd[i]`, `dm = s0 / exp(r[i])`, `pct = 100 (exp(r[i]) − 1)`. `Ms[k].ok` 거짓이면 모든 줄 `{status:'refError', note:'기준자료 오류'}`.
- [ ] Step 1: `tests/takeoff.js` 에 `is('분석기 자료 요청 (fta-tko-get → fta-tko-data) · 무인기 지정 (m.ac)', /'fta-tko-get'/.test(html) && /'fta-tko-data'/.test(html) && /m\.ac/.test(html))` 추가 → `node tests/takeoff.js` FAIL 확인.
- [ ] Step 2: 처리기 하나 안에서 type 으로 나눠 구현. `ac` 가 0~2 정수면 `k = m.ac`. 자료 요청 처리는 보조 함수로 (복잡도).
- [ ] Step 3: `node tests/takeoff.js` 9/9 통과, `node scripts/takeoff-update.js vendor/takeoff --dry` 가 "같음".
- [ ] Step 4: 커밋.

### Task 2: `accum.js` 순수 계산 + 단위 시험

**Files:**
- Create: `accum.js`, `tests/unit/u14-accum.js`
- Modify: `index.html` (`tkolink.js` 다음), `tests/reliability/static.js` (`FILES` · `LAYER_CALC`), `tests/unit/run.js` (vm 목록 `tkolink.js` 다음)

**Interfaces:**
- `ldRowOn(D, e, meta) → { id, date, tail, k, w, t, head, vtd, sink, nz, air, roll, dist, use: 1, ver, files } | null` (착륙 아니면 null). id 기본 `${no|base}-LD${e.k}`, 값은 `evWeightOn` · `acWindOn` (m/s) · `evPerfOn(D,e).info` (`vtd · sinkTd · nzPeak · airDist · landingDist`) · `e.rollGS`, 기온 = `tkoMeanOn(D,'oat', e.A>0?e.A:e.D, e.E)`. 소수 1~2자리.
- `ldStoreMerge(list, rows) → { list, added, updated }` (id 같으면 고침, 원본 배열 안 바꿈).
- `ldStoreToJSON(list) → { format:'FtaLandingAccum', version:1, rows }`; `ldStoreFromJSON(j) → { rows, bad, err? }` (형식 틀리면 `err`, 줄마다 id 없거나 k 가 0~2 아니면 bad++).
- `toAccRows(data, k) → [{ id, date, tail, src:'fta'|'hand', w, t, pa, head, roll, d15, vlof, use, s0, dm, pct, status, note }]` (src = info[4] 가 `TKO_METHOD` 면 'fta').
- `accBinsOn(rows, key, wBin, tBin, pick) → [{ wLo, tLo, n, mean, sd, min, max }]` (w · t · 값 NaN 빼고, wLo = floor(w/wBin)·wBin, 정렬 wLo → tLo, sd 는 n−1, n=1 이면 NaN).
- `accFitOn(rows, xKey, yKey) → { a, b, n, r2 } | null` (유효 점 3개 미만 null, `pfLine` 재사용).
- 고르기 규칙 상수: `ACC_PICK = { meas: r => r.use === 1, pred: r => r.status === 'used' }`.
- [ ] Step 1: `u14-accum.js` 작성 — 가상 착륙(evperf 단위 시험의 3° 사례 재사용 · 중량 신호 없으면 w NaN), merge 고침/더함, JSON 왕복 · `{format:'x'}` err · 나쁜 줄 bad 1, `toAccRows` (refError 줄 pct null, src fta/hand), `accBinsOn` 경계 (w=1599.9 → 1500, 1600 → 1600 / wBin 100), 사용 0 제외, 빈 목록 [], `accFitOn` 점 2개 null · y=2x+1 → a 1 b 2 r2 1.
- [ ] Step 2: `node tests/unit/run.js --only accum` FAIL (함수 없음).
- [ ] Step 3: 구현 · 등록.
- [ ] Step 4: `node tests/unit/run.js` 전부 통과 · `npm run static -- --accept-html` 통과.
- [ ] Step 5: 커밋.

### Task 3: 화면 — 무인기 고르기 · 착륙 저장 · 누적 화면

**Files:**
- Create: `tool-accum.js` (index.html · static `FILES` 에 `tool-plan.js` 다음)
- Modify: `tab-tko.js` (`tkoSend` 에 `ac`, `tkoGet()` 요청, 무인기 고르기 채우기), `tab-evt.js` (착륙일 때 `#evtAcc` 보임), `index.html` (이착륙 사건 줄에 `<select id="tkoAc">` 는 공유 못 하므로 `#evtAc` · `#tkoAcSel` 두 개 → 같은 값 `fta.accum.ac`, `#evtAcc` 단추, `<div id="tool-accum">`), `tools.js` (SUBS 에 `['accum', '이착륙 실측 누적']`, 자료 없어도 열림)

**Interfaces:**
- `tkoAc() → 0|1|2` (`fta.accum.ac`), `tkoGet() → Promise<fta-tko-data>`, `ldSave(e)` (`ldRowOn` → `ldStoreMerge` → `saveLS('fta.accum.ld')` → 알림 '착륙 누적 (이름): 새 줄 n · 고친 줄 m').
- `renderAccum()`: 위 줄(무인기 · 이륙/착륙 seg · 구간 폭 2칸 · [다시 읽기] · 착륙 [JSON 내보내기] [JSON 가져오기] · 이륙 [분석기 자료만] 체크), 그래프 `#accP1` `#accP2`, 구간 표 `#accBins`, 줄 표 `#accRows`, 알림 '확인 전 n줄 (사용 0)'.
- [ ] Step 1: 구현 (함수마다 복잡도 20 이하).
- [ ] Step 2: 긴 샘플로 화면 확인 스크린샷 (scratchpad), 1000 px 겹침 확인.
- [ ] Step 3: 커밋은 Task 4 시험 통과 뒤.

### Task 4: E2E · 전체 시험 · 문서 · 버전

**Files:**
- Modify: `tests/reliability/e2e.js`, `README.md`, `docs/changes.md`, `docs/reliability-report.md`, `app.js`, `package.json`, `vendor/takeoff/web/INTEGRATION.md` 는 고치지 않음 (묶음 파일) → 대신 README 이륙거리 판정 줄에 메시지 설명.
- [ ] Step 1: E2E 새 단계 '이착륙 실측 누적 (0.98.0)':
  `#evtAc` 를 1 로 → 이륙 보내기 → `fr.evaluate(S.Tests[1].length)` 1 이상 · 메시지 '(이름): 새 줄';
  착륙 골라 `#evtAcc` → 메시지 '착륙 누적';
  도구 탭 accum → 착륙: 줄 표 1줄 · JSON 내보내기 다운로드 → 지우고 가져오기 → 1줄;
  이륙: 줄 표 행 수 = `S.Tests[1].length`, 첫 줄 pct = `fr` 에서 `E.corrFromTests` 로 계산한 값(소수 1자리);
  1000 · 1366 px 겹침 0 은 기존 단계에 탭/하위 화면 목록으로 포함.
- [ ] Step 2: 전체 check 통과 (`FTA_QUIET=1 npm run check -- --accept-html`), `npm run matlab` (맨 위 js 바뀜).
- [ ] Step 3: 문서 · 버전 0.98.0, 커밋 · push (배포 파일 만들지 않음).
