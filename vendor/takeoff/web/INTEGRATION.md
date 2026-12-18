# 이륙거리 판정 HTML판 통합 안내 (받는 쪽 개발자용)

비행시험 데이터 분석 프로그램에 이륙거리 판정 기능(TakeoffLearn HTML판)을 합칠 때 따를 규칙과 방법입니다.
이 묶음의 판정 계산은 MATLAB판 TakeoffLearn 1.5.0과 같은 값을 내도록 검증되어 있습니다.
**합친 뒤에도 같은 값이 나오는지 아래 "검증"으로 반드시 확인하세요.**

## 1. 묶음 내용

| 파일 | 내용 | 고쳐도 되나 |
|---|---|---|
| `TakeoffLearn_web.html` | 완성된 한 파일 화면 (엔진 포함, 바로 열림) | 화면만 |
| `web/takeoff_engine.js` | 계산 엔진 (외부 라이브러리 없음, 브라우저·Node 모두) | **고치지 않음** |
| `web/app.html` | 화면 원본 (엔진을 따로 읽음) | 예 |
| `web/selftest_cases.json` | 자체 점검 사례 (MATLAB 값) | 아니오 |
| `tests/web_xc.js`, `tests/web_xc_*.json`, `tests/xc_*.json` | MATLAB 결과와 대조하는 시험과 사례 (가상 자료) | 아니오 |
| `tests/web_selftest_check.js` | 자체 점검 사례 확인 | 아니오 |
| `tests/web_hier_xc.js`, `tests/web_hier_matlab_full.json` | 계층 보정·방식 비교·몬테카를로·예측 기록·기준자료 편집·판정표를 MATLAB 결과와 대조 | 아니오 |
| `tools/export_web_json.m` | MATLAB판 자료 파일을 HTML판 자료(JSON)로 바꾸기 | 아니오 |
| `tools/export_web_log.m`, `tools/import_web_log.m`, `tools/web_json_text.m` | 예측 기록 MATLAB ↔ HTML판 (확인값 그대로) | 아니오 |

`takeoff_engine.js` 를 고쳐야 하면 받는 쪽에서 고치지 말고 원래 저장소(takeoff-learning)에서 고친 뒤 새 묶음을 받으세요.
그래야 MATLAB판과 같은 값이라는 검증이 유지됩니다.

## 2. 합치는 방법 (셋 중 하나)

| 방법 | 하는 일 | 권고 |
|---|---|---|
| A. 따로 두고 연결 | `TakeoffLearn_web.html` 을 그대로 두고, 분석 프로그램 메뉴에서 새 창이나 `<iframe>` 으로 엶 | 가장 쉽고 안전 |
| B. 엔진만 가져다 씀 | 분석 프로그램이 `takeoff_engine.js` 를 읽고, 분석 결과를 바로 엔진에 넣어 판정 | **권장** (자료를 옮겨 적을 필요 없음) |
| C. 화면까지 옮김 | `app.html` 의 다섯 화면을 분석 프로그램 화면 안으로 옮김 | 화면을 하나로 만들 때만 |

어느 방법이든 엔진 파일은 그대로 두고 그 위에 화면을 붙입니다.

## 3. 엔진 쓰는 법 (방법 B·C)

```html
<script src="takeoff_engine.js"></script>
<script>
  const E = window.TakeoffEngine;                 // Node 에서는 require('./takeoff_engine.js')
  const Cfg = E.defaultCfg();                      // 허용 거리 등 (Cfg.MaxDistance = 450 ...)
  const Ref = E.factoryRef();                      // 기준자료 3종 (실제 값으로 바꿔 쓸 것)
  const Ms = E.buildModels(Ref, Cfg);              // 기준자료가 바뀔 때만 다시 만듦
  const Tests = [[], [], []];                      // 무인기 A·B·C 비행시험 (한 줄 = 18칸, 아래 표)
  Tests[0].push(E.normRow([1600, 22, 0, 1.5, 0.3, 368, 1, 1]));   // 앞 칸만 적으면 나머지는 기본값
  const Info = [[], [], []];                       // 시험 기록 (한 줄 = 글 6칸, 아래 4절). 계층 보정은 날짜·호기를 씀
  Info[0].push(['A-001', '2026-12-01', '1호기', '', '', '']);
  const R = E.verdict(Ms, Tests, Info, Cfg, {
    k: 0, W: 1600, T: 25, PA: 0, QNH: NaN, RH: 0, Wind: 0, Slope: 0, corrOn: true,
    Tail: '1호기', Date: E.todayNum() });           // Tail·Date 는 계층 보정(Cfg.CompareCurrent = 'hier')에서만 씀
  // R.ok, R.Good(만족), R.Distance(판정 거리 m), R.Margin, R.RecW(추천 중량), R.ASD(가속-정지),
  // R.MaxW(이 기온 최대 중량), R.MaxT(이 중량 최고 기온), R.OutOfRange(외삽), R.Cr(실측 보정), R.CorrNote(보정 알림)
  const V = E.verdictView(R, Cfg);                 // 화면용 글 : V.band, V.rec, V.asd, V.warn ...
  const txt = E.verdictReport(R, Cfg, { W: 1600, T: 25, PA: 0, QNH: NaN, RH: 0, Slope: 0, Wind: 0, Tail: '1호기' },
                              { Name: Ref[0].Name, factory: true, issued: '2026-12-18 09:00' });
</script>
```

| 함수 | 쓰임 |
|---|---|
| `buildModels(Ref, Cfg)` | 기준자료 → 기준모델 (`M.ok`, `M.msg` 로 오류 확인) |
| `verdict(Ms, Tests, Info, Cfg, C, full, Cr)` | 판정 한 건 (실측 보정 포함, MATLAB `TakeoffLearn.verdict` 와 같은 인자). 예전 `verdict(Ms, Tests, Cfg, C)` 도 받음 (기존 방식만) |
| `verdictCorr(Ms, Tests, Info, Cfg, k, C)` | 보정만 (`{Cr, note}`) : 입력이 바뀌어도 보정은 같으므로 화면은 이것을 기억해 두고 `verdict(..., Cr)` 로 넘김 (계층 학습 0.1~0.5 초) |
| `verdictGrid(M, R, Cfg, Wv, Tv)`, `verdictTableText(M, R, Cfg, 이름, C)` | 판정표 (중량 × 기온) 숫자·CSV 글 |
| `verdictCurve(M, R, Cfg, W, [기온들])` | 같은 조건에서 기온별 판정 거리 (그래프) |
| `corrFromTests(M, X, Cfg)` | 시험별 진단 `Dg` (사용·제외 이유 `Dg.note`, `Dg.status`) 와 보정 `Cr` |
| `testsView(M, X, Cfg, 이름)` | 시험 요약 한 단락 |
| `paFromQnh(표고, QNH)`, `atmos(PA, T)`, `virtTemp(T, RH, PA)` | 대기 계산 |
| `compareMethods(Ref, Tests, Info, Cfg)` / `compareMethodsIter(...)` | 기존 ↔ 계층 방식 비교 (`C.decision`, `C.text`). Iter 는 `step()` 으로 나눠 돌려 화면이 멈추지 않음 |
| `predictPlan(Ref, Tests, Info, Cfg, Plan)`, `planText(E, Cfg)` | 비행 전 예측 한 건 (몬테카를로 포함) |
| `predLogAdd(Log, E)`, `predLogVerify(Log, 확인값)`, `predLogEvaluate(Log, Ref, Tests, Info, Cfg)`, `predLogCsv(Log)` | 예측 기록 (확인값 이어 붙이기·확인·실측 비교·CSV) |
| `logToJSON(Log)`, `logFromJSON(J)` | 예측 기록 파일 (JSON, `format: "TakeoffLearnLog"`) |
| `RefTable.setAxes / altChange / setVlof / setCell / importRows / readCsv / toRows / csvText` | 기준자료 편집 규칙 (MATLAB RefTable 과 같은 검사·알림 글, `{A, err, msg, ask}`) |

## 4. 비행시험 한 줄 (18칸) : 단위와 부호

분석 프로그램이 낸 결과를 아래 순서로 넣습니다. 모르는 칸은 `NaN`(JSON 에서는 `null`)입니다.

| 칸 | 이름 | 단위·부호 |
|---|---|---|
| 1 | 중량 | kg |
| 2 | 기온 | °C |
| 3 | 고도 | m, **기압고도**. 16칸에 QNH 를 적으면 이 칸은 비행장 표고 |
| 4 | 풍속 | m/s, **맞바람 +, 뒷바람 −** (14·15칸에 방향을 적으면 풍속 크기, 0 이상) |
| 5 | 활주로 경사 | %, **오르막 +** |
| 6 | 실측 지상활주 | m, 활주 시작부터 바퀴가 떨어질 때까지 (판정 기준) |
| 7 | 사용 | 1 = 보정에 씀, 0 = 안 씀 (중단 이륙 등) |
| 8 | 회차 | 같은 날 같은 호기 한 번 띄운 시험끼리 같은 번호, 모르면 0 |
| 9 | 측풍 | m/s |
| 10 | 돌풍 | m/s |
| 11 | 실측 이륙속도 | km/h (계기, 해면 환산), 모르면 NaN |
| 12 | 엔진 정상 | 1 / 0 |
| 13 | 풍속 잰 높이 | m, 모르면 0 (2 m 로 봄) |
| 14 | 이륙 방향 | ° (자북 기준) |
| 15 | 풍향 | ° (바람이 불어오는 쪽) |
| 16 | QNH | hPa, 없으면 NaN |
| 17 | 상대습도 | %, 모르면 0 |
| 18 | 실측 15 m 거리 | m, 이륙 시작부터 15 m(50 ft) 높이까지, 모르면 NaN |

시험 기록(글)은 줄마다 6칸입니다 : `[시험 ID, 날짜(yyyy-mm-dd), 호기, 형상, 측정 방법, 비고]`.

**합칠 때 꼭 지킬 것**

1. 분석 결과의 부호(바람·경사)와 고도 종류(기압고도인지 표고+QNH 인지)를 위 표에 맞춥니다. 가장 흔한 오류입니다.
2. 시험 ID 로 분석 결과와 시험 기록을 묶습니다. 같은 시험을 다시 넣을 때는 새 줄이 아니라 그 줄을 고칩니다.
3. 분석해서 바로 들어온 시험은 담당자가 확인할 때까지 7칸(사용)을 0 으로 두는 것을 권합니다. 분석 오류가 판정 거리에 바로 들어가지 않게 하기 위해서입니다.
4. 분석 프로그램 버전과 원자료 파일 이름을 비고(6번째 글 칸)나 별도 기록에 남깁니다.

## 5. 자료 파일 (JSON)

[설정] > [자료 파일로 저장]·[불러오기] 형식입니다. 분석 프로그램이 이 형식으로 써 주면 방법 A 에서도 바로 불러올 수 있습니다.

```json
{ "format": "TakeoffLearnWeb", "version": 1,
  "Ref":   [ { "Name": "A 무인기", "Weight": [...], "Temp": [...], "PAlt": [0],
               "Distance": [... 중량이 가장 빨리 바뀌는 순서, 중량 x 온도 x 고도 ...],
               "D15": [... Distance 와 같은 칸, 없으면 null ...], "VWeight": [...], "VLOF": [...] }, {...}, {...} ],
  "Tests": [ [ [18칸], ... ], [], [] ],
  "Info":  [ [ ["A-001", "2026-12-01", "1호기", "", "", ""], ... ], [], [] ],
  "Cfg":   { "MaxDistance": 450, ... },
  "UI":    { "ac": 0, "W": 1600, "T": 25, "PA": 0, "QNH": null, "RH": 0, "Slope": 0, "Wind": 0, "corrOn": true,
             "tail": "", "fontScale": 1.125 } }
```

`Cfg.CompareCurrent` 는 `"legacy"`(기존) 또는 `"hier"`(계층), `Cfg.Events` 는 정비 사건 `[["A", "1호기", "2026-03-01", "엔진 교체"], ...]` 입니다.
숫자는 그대로 적고, 무한대는 `"Inf"`·`"-Inf"`, 값 없음은 `null` 입니다.

예측 기록 파일 : `{ "format": "TakeoffLearnLog", "version": 1, "Log": [ {LogID, Issued, ..., PrevHash, Hash}, ... ] }`.
확인값(`Hash`)은 항목을 `이름=값` 줄로 이어(숫자 %.17g) SHA-256 한 값이라, 숫자를 반올림해 다시 쓰면 확인이 어긋납니다.
MATLAB 에서 옮길 때는 `tools/export_web_log.m` · `tools/import_web_log.m` 을 쓰세요.

## 6. 같은 사이트에 둘 때

브라우저 저장소 이름은 `TakeoffLearnWeb.v1`(자료), `TakeoffLearnWeb.v1.backups`(백업), `TakeoffLearnWeb.v1.log`(예측 기록),
`TakeoffLearnWeb.v1.log.prev`(바로 앞 예측 기록)입니다.
분석 프로그램이 같은 주소(같은 폴더·같은 사이트)에서 돌면 이 이름을 쓰지 마세요.

## 7. 검증 (합친 뒤 반드시)

Node.js 만 있으면 됩니다 (MATLAB·인터넷 불필요).

```
node tests/web_xc.js                                               # 파이썬판 대조 300사례
node tests/web_xc.js tests/web_xc_cases.json tests/web_xc_matlab.json  # 판정 전체 300사례
node tests/web_selftest_check.js                                   # 자체 점검 4사례
node tests/web_hier_xc.js tests/web_hier_matlab_full.json          # 계층 보정·방식 비교·예측 기록·기준자료 편집·판정표
```

네 줄 모두 "다름 0" 또는 "4개 중 4개 통과"가 나와야 합니다. 합친 화면에서도 [설정] > [자체 점검]이 "모두 통과"여야 합니다.
엔진 파일을 바꾸지 않았다면 결과가 같아야 정상이고, 다르면 엔진 파일이 바뀐 것입니다.

## 8. 보안

- 엔진과 화면에는 바깥으로 통신하는 코드가 없습니다. 합친 뒤에도 실제 시험 자료가 인터넷으로 나가지 않게 하세요.
- 묶음의 사례 파일은 모두 가상 자료입니다. 실제 시험 자료나 기준자료를 공개 저장소에 올리지 마세요.
