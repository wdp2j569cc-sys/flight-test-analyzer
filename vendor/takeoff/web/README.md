# 이륙거리 판정 HTML판

MATLAB판(TakeoffLearn 1.5.0, `gui/TakeoffGUI.m`)과 같은 계산으로 이륙거리를 판정하는 웹 화면입니다.
파일 하나(`TakeoffLearn_web.html`)를 브라우저(Edge, Chrome, Safari 등)로 열면 됩니다.
MATLAB을 설치하거나 인터넷에 연결할 필요가 없습니다.

## 쓰는 법

1. `TakeoffLearn_web.html` 파일을 두 번 누르면 브라우저에서 열립니다.
2. 화면은 다섯 쪽입니다 (MATLAB판 화면 네 쪽 + `easy/before_flight`·`after_flight` 를 한 쪽으로).
   - **이륙거리 판정** : 중량·기온·당일 조건을 넣으면 바로 판정합니다(만족/초과, 판정 거리, 여유, 추천 중량, 가속-정지, 15 m 참고값, 운용 한계, 기온별 그래프).
     계층 보정 방식이면 **호기**를 고릅니다. [판정표 저장]은 중량 × 기온 판정 거리 표(CSV)를 만듭니다.
   - **비행시험** : 실측 지상활주 거리를 기록합니다. 기록하면 실측 보정에 바로 반영됩니다.
   - **비행 전 예측·기록** : 예정 비행을 예측해 기록하고(몬테카를로, 확인값 SHA-256 으로 이어 붙임), 비행 뒤 실측과 비교합니다(치우침 경보 CUSUM).
   - **기준자료** : 무인기별 거리 표, 15 m 표, 실속속도 표를 고칩니다. 표 크기, 고도별 표 추가·변경·삭제, 엑셀(CSV) 내보내기·불러오기, A 무인기 값 복사, 처음 값 복원.
   - **설정** : 허용 거리·가속-정지, 보정 방식(기존·계층), 정비 사건, 글씨 크기, 방식 비교, 자료 파일 저장·불러오기, 백업, 자체 점검.
3. 자료는 **그 브라우저 안에만** 저장되고 인터넷으로 보내지 않습니다(바깥 통신 코드 없음).
   브라우저 기록을 지우면 자료도 함께 지워지므로 **[설정] > [자료 파일로 저장]** 으로 JSON 파일을 만들어 두세요.

## MATLAB판 자료 옮기기

MATLAB(또는 Octave)에서 다음을 실행합니다.

```matlab
addpath('tools');
export_web_json('gui/takeoff_data.mat')      % 자료      -> gui/takeoff_data_web.json
export_web_log('gui/prediction_log.mat')     % 예측 기록 -> gui/prediction_log_web.json
```

자료는 HTML판 **[설정] > [자료 파일 불러오기]**, 예측 기록은 **[비행 전 예측·기록] > [기록 파일 불러오기]** 에서 고릅니다.
기준자료, 비행시험, 시험 기록, 설정(보정 방식·정비 사건 포함), 마지막 입력(호기·글씨 크기 포함)이 옮겨집니다.
숫자는 값 그대로(%.17g) 옮기므로 예측 기록의 확인값도 HTML판에서 그대로 맞습니다.

HTML판에서 한 예측을 MATLAB판으로 가져가려면 [기록 파일로 저장]한 JSON 을 `import_web_log('기록.json')` 으로 바꿉니다
(기존 `gui/prediction_log.mat` 은 `.bak`·날짜별 백업에 남고, 바꾼 뒤 확인값을 다시 확인해 알려 줌).

## MATLAB판과 같은 점·다른 점

| 항목 | HTML판 |
|---|---|
| 기준모델(곡면 + 표 값 그대로), 표준대기·QNH·습도 | 같음 |
| 시험 환산, 이상값 제외, 실측 보정(기존 방식), 다른 무인기 보정 전달 | 같음 |
| 판정 거리(95 % 신뢰), 바람·경사, 추천·최대 중량, 최고 기온 | 같음 |
| 가속-정지, 15 m 높이 참고값, 보고서 글, 판정표 CSV | 같음 |
| 외삽 경고 ("기준자료 범위 밖(외삽) 조건") | 같음 |
| 계층 보정 (호기·회차·정비 사건·시간 변화), 호기 고르기, 보정 방식 바꾸기 (확인 창 글 같음) | 같음 (아래 "최적화" 참고) |
| 방식 비교 (compareMethods : 사전 예측·짝비교·결론) | 같음 ([설정] > [방식 비교 실행], 약 1초) |
| 비행 전 예측 (predictPlan, 몬테카를로 Park-Miller 난수까지 같은 값) | 같음 |
| 예측 기록 확인값 (SHA-256 이어 붙이기), 실측 짝짓기·평가·요약·CUSUM 경보, 기록 표 CSV | 같음 |
| 기준자료 편집 규칙과 알림 글 (표 크기, 고도별 표, 실속속도, 칸 검사, CSV 불러오기·내보내기) | 같음 (RefTable 과 같은 글) |
| 정비 사건 표 (무인기 A/B/C·날짜 검사), 글씨 크기 (작게·보통·크게) | 같음 |
| 날짜별 백업 (바뀌기 직전 상태, 10분 간격, 최근 30개, [설정]에서 되돌리기) | 같음 (브라우저 안에 저장) |
| 엑셀 파일(.xlsx) 직접 읽기 | 없음 : 엑셀에서 CSV 로 저장해 불러옴 (Octave판과 같음) |
| 자체 점검 | 미리 계산해 둔 MATLAB 사례 4건과 비교 (MATLAB판 selfTest 는 계산 자체를 점검) |
| 연습 모드 (`easy/` 의 가상 자료) | 없음 |

**최적화** : 계층 보정은 산포를 fminsearch 로 찾습니다. HTML판은 MATLAB 의 fminsearch 와 같은 방법(Nelder-Mead, 같은 계수·종료 조건)을 옮겼고,
Rosenbrock 시험에서 MATLAB 문서와 같은 값·같은 계산 횟수를 냅니다. 저장소 검증에 쓰는 Octave 는 fminsearch 방법이 조금 달라,
Octave 와는 계층 판정 거리가 최대 0.03 m 차이 났습니다(허용 0.5 m, `matlab_check` 의 계층 허용치와 같음).
같은 산포를 넣었을 때의 식은 상대 차이 3×10⁻¹² 안에서 같습니다.

**예측 기록 저장** : 예측 기록은 자료와 따로 그 브라우저 안(`TakeoffLearnWeb.v1.log`)에 저장되고, 바로 앞 기록 하나가 `.prev` 로 남습니다.
저장된 기록을 읽지 못하면 새 예측을 덧붙이지 않습니다(덮어쓰지 않게). [기록 파일로 저장]도 함께 해 두세요.

**백업** : 백업도 그 브라우저 안에만 있으므로, 브라우저 기록을 지우면 함께 지워집니다. 자료 파일 저장을 함께 하세요.

## 검증

- `node tests/web_xc.js` : 원래 파이썬판 대조 사례 300건을 MATLAB 결과와 비교합니다. 상대 차이는 1.3×10⁻¹⁰ 이하입니다.
- `node tests/web_xc_gen.js`, Octave `web_xc_runner`, `node tests/web_xc.js tests/web_xc_cases.json tests/web_xc_matlab.json` :
  판정 한 건 전체(표 값 그대로, QNH, 습도, 가속-정지, 최대 중량·기온, 화면 글) 300건을 비교합니다. 숫자 34,669개가 일치했습니다.
- Octave `web_hier_runner('tests/web_hier_matlab_full.json')` 뒤 `node tests/web_hier_xc.js tests/web_hier_matlab_full.json` :
  계층 보정(가상 자료 세 벌, 판정 108건), 방식 비교, 몬테카를로, 비행 전 예측, 예측 기록 확인값·평가·요약·CSV, 기준자료 편집 규칙과 알림 글,
  판정표 글을 비교합니다. 숫자·글 3,691개가 모두 같았습니다(계층 판정 거리는 최적화 차이로 최대 0.027 m).
- `node tests/web_log_roundtrip.js` (Octave 필요) : 예측 기록 HTML → MATLAB → HTML 왕복에서 확인값이 그대로인지,
  MATLAB 자료(계층 보정·정비 사건)를 옮긴 뒤 HTML판 판정이 MATLAB판과 0.5 m 안인지 확인합니다.
- `node tests/web_selftest_check.js` : 화면의 [자체 점검] 사례(MATLAB 값)를 확인합니다.
- `python3 tools/make_web.py && node tests/web_ui_test.js` : 한 파일을 만들고 Chromium으로 화면 85개 항목을 점검합니다
  (호기·계층 판정, 판정표, 정비 사건, 글씨 크기, 방식 비교, 기준자료 편집·CSV, 비행 전 예측·기록·확인값, 백업, 바깥 통신 없음 포함).

## 파일

| 파일 | 내용 |
|---|---|
| `web/takeoff_engine.js` | 계산 엔진 (TakeoffLearn.m 판정·계층 보정·방식 비교·예측 기록, RefTable.m 편집 규칙을 옮김) |
| `web/app.html` | 화면(개발용, 엔진을 따로 읽음) |
| `web/selftest_cases.json` | 자체 점검 사례(Octave `tests/web_selftest.m` 로 만듦, 처음 제공값과 가상 시험) |
| `tools/make_web.py` | 한 파일 `build/TakeoffLearn_web.html` 만들기 (`--kit` : 다른 프로그램에 넘길 묶음 `build/TakeoffLearn_web_kit.zip`) |
| `web/INTEGRATION.md` | 다른 프로그램(비행시험 데이터 분석 등)에 합칠 때의 방법·자료 형식·검증 |
| `tools/export_web_json.m` | MATLAB 자료 파일 → HTML판 자료 파일 |
| `tools/export_web_log.m`, `tools/import_web_log.m` | 예측 기록 MATLAB ↔ HTML판 (확인값 그대로) |
| `tools/web_json_text.m` | 위 도구가 쓰는 JSON 쓰기 (숫자 %.17g) |
