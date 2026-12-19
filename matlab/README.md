# 비행시험 결과분석 — MATLAB 연동 패키지

HTML 프로그램(`flight-test-analyzer-*.html`)이 내보낸 결과를 MATLAB 으로 읽어 **추가 분석·여러 비행 일괄 처리·재계산 확인**을 하는 패키지입니다.
HTML 프로그램은 그대로 쓰고, 이 패키지는 그 결과를 받아 씁니다.

> **파일 없이 바로 받기 (v0.34)**: 회사 문서 보안(DRM)이 내려받은 파일을 암호화해 MATLAB 이 못 읽는 경우,
> 파일을 거치지 않고 HTML → MATLAB 으로 바로 넘깁니다. 아래 0-1 장.

- **계산 규칙의 정본은 HTML 프로그램**입니다. 이착륙 지점(이륙시작·이륙·접지·활주 끝)은 HTML 이 찾은 것을 그대로 쓰고, MATLAB 은 그 사이 값을 같은 정의로 다시 계산해 **두 결과가 허용 범위 안에서 같은지** 확인합니다.
- 추가 도구상자(toolbox)가 필요 없습니다. 기본 MATLAB 만 씁니다.
- MATLAB R2019b 이상을 권합니다. `jsondecode` 는 R2016b 부터 있고, 결과를 표(table)로 돌려주는 부분에는 `struct2table` 을 씁니다.
- GNU Octave 8 에서도 돌아갑니다. 이 경우 표 대신 구조체 배열로 돌려줍니다.

## 0. 창 프로그램 (GUI) — `fta_app`

```matlab
cd <이 폴더>
fta_app                              % 창이 뜨면 '기록 열기…' 로 *_record.json 고르기
fta_app('FT-012_record.json')        % 바로 열기 (같은 폴더의 공통 시간축 CSV 도 자동)
fta_app                              % → [HTML 에서 받기] → HTML 'MATLAB 으로 바로 보내기' (파일 없음, 0-1 장)
```

| 영역 | 내용 |
|---|---|
| 위 | 기록 열기 · **HTML 에서 받기 · 붙여넣기**(파일 없이, 0-1 장) · 여러 비행(폴더) · 비교표 저장 · 화면 그림 저장 · **임무장비…**(임무장비 1~4 kg 입력, 0.91.1), 시험 번호·일자·기체·장소·목적 |
| 왼쪽 | 이착륙 목록(시각 순, 누르면 오른쪽이 바뀜), **종합 판정**(색), 판정별 개수, 판정 규칙 |
| [이착륙 성능] | 고른 이륙·착륙의 성능 표: 측정값 ± 95 % 불확도와 판정, MATLAB 재계산 값. 그래프 3개: 대지속도·높이–시간(이륙시작·이륙·이륙 완료 / 기준 높이·접지·활주 끝 표시), **대지속도–거리** |
| [그래프] | **HTML 주요 그래프 + 비행시험 이착륙 분석 그래프** (아래 '그래프' 표). 위 목록에서 고른 이착륙 기준. [새 창으로] 큰 창, [그림 저장…] PNG |
| [판정 요약] | HTML 개요 탭과 같은 판정 표 |
| [HTML ↔ MATLAB] | 핵심 값의 HTML 값 · MATLAB 재계산 · 차이 · 허용 범위 · 통과 여부 |
| [여러 비행] | 폴더의 모든 기록을 모은 요약표와 추세 그래프(지상활주 거리 ± U, 접지 강하율과 주의·부적합 선) |

- 이륙 성능 표: 이륙시작 기준, 이륙 시각, 지상활주 거리·시간(± U), 이륙 완료까지 거리, 이륙 GS·EAS, 평균 가속도, 이륙 지점, 최대 중심선 편차·측풍(기준·판정).
- 착륙 성능 표: 접지 시각, 접지 강하율(± U), 접지 GS·EAS, 접지점, 바운스, 착륙 지상활주 거리·시간(± U), 평균 감속도, 활주 끝까지 기록됐는지.
- **임무장비 (0.91.1)**: [임무장비…] 를 누르고 임무장비 1~4 (kg, 없는 장비는 0)를 넣으면, 이착륙 성능 표 아래에 '총 중량 = 기준중량 + 임무장비 + 연료 + 제빙액'과 항목별 값 · 최대이륙중량(설계착륙중량) 판정이 다시 나옵니다. 기준중량 · 한계 중량은 HTML 기체 제원 값, 연료 · 제빙액은 기록의 이륙 시작 · 접지 시각 값을 씁니다. 명령 창에서는 `[W, D] = fta_weight(D, 'Payload', [120 0 35 0])` (돌려받은 D 를 `fta_usar` · `fta_perf` · `fta_app(D)` 에 넘기면 같은 임무장비를 씀).
- 공통 시간축 CSV 가 없으면 표만 보이고, 그래프·재계산 탭은 안내 문구가 나옵니다.
- 코드로 만든 창(`figure` + `uicontrol`)입니다. 그래서 MATLAB 버전과 관계없이 열리고, Octave 에서도 같습니다. App Designer 파일(.mlapp)은 아닙니다.
- **MATLAB 없는 PC 용 실행 파일**: MATLAB Compiler 가 있으면 `mcc -m fta_app.m -a fta_*.m -a private -a fta_defaults.json -a fta_contract.json -a fta_runways.json` 로 만들 수 있습니다. 받는 PC 에는 무료 MATLAB Runtime 을 설치해야 합니다.

## 0-1. HTML 에서 파일 없이 바로 받기

내보내기 파일을 만들지 않으므로 **문서 보안(DRM) 프로그램의 파일 암호화와 이 앱의 '파일 암호'를 거치지 않습니다.**

**방법 1 — 바로 보내기 (권장)**

1. MATLAB 에서 `fta_app` 를 열고 **[HTML 에서 받기]** 를 누릅니다 (또는 명령 창에서 `D = fta_receive;`).
   - 버튼 글자가 '받기 그만' 으로 바뀌고 5분 동안 기다립니다.
2. HTML 에서 분석한 뒤 **내보내기 → 'MATLAB 으로 바로 보내기 (파일 없음)'** 를 누릅니다.
3. MATLAB 창에 바로 결과가 뜹니다. HTML 에는 "MATLAB 으로 보냈습니다 … 파일은 만들지 않았습니다" 가 나옵니다.

- 자료는 **이 PC 안(127.0.0.1, 포트 52790)** 에서만 오갑니다. 다른 PC 에서는 들어올 수 없고, 인터넷으로 나가지 않습니다.
- MATLAB 이 기다리는 동안에만 받고, 하나를 받으면 바로 닫습니다.
- 보내는 것: 분석 기록(시험 정보·이착륙 결과·판정)과 공통 시간축 자료 전체. 파일로 읽은 것과 같은 `D` 가 됩니다 (그래프·재계산·비교 모두 됨).
- 크기: 샘플(10분, 50 Hz, 신호 20개) 약 3 MB, 1초 안. 몇 시간 자료로 수백 MB 가 되면 MATLAB 의 Java 메모리를 늘리세요 (환경 설정 → 일반 → Java 힙 메모리).

**방법 2 — 클립보드** (방법 1 이 회사 보안 설정으로 막힐 때)

1. HTML 내보내기 → **'MATLAB 용 복사 (클립보드)'** (자료를 압축해 글자로 복사).
2. MATLAB `fta_app` 의 **[붙여넣기]** 또는 `D = fta_paste;`

**잘 안 될 때**

| 증상 | 할 일 |
|---|---|
| HTML: "MATLAB 이 받을 준비가 되어 있지 않습니다" | MATLAB 에서 먼저 [HTML 에서 받기] 를 누르고 5분 안에 다시 보내기 |
| MATLAB: "127.0.0.1:52790 을 열 수 없습니다" | 다른 MATLAB 창이 이미 기다리는 중. 그 창에서 '받기 그만' |
| 브라우저가 "로컬 네트워크 기기 접근" 허용을 물음 | 허용 (이 PC 안의 MATLAB 으로 보내는 것) |
| 회사 보안 프로그램이 127.0.0.1 연결을 막음 | 방법 2(클립보드) |

## 1. 처음 한 번: 자체 시험

```matlab
cd <이 폴더>          % 또는 addpath('<이 폴더>')
ok = fta_selftest()   % 261 항목 → '모두 통과' 가 나오면 정상 (창이 잠깐 열렸다 닫힘)
fta_selftest('cmdresp')   % 묶음 하나만 (이름은 fta_selftest('list'))
fta_demo              % 예제 자료로 한 바퀴
```

결과를 알려 주실 때는 아래처럼 돌려 생긴 `fta_check.txt` 를 보내 주세요 (MATLAB 판 · 툴박스 목록과 실패 항목 이름이 들어 있음).

```matlab
diary fta_check.txt; ver; ok = fta_selftest(); diary off
```

`fta_selftest` 는 다음을 확인합니다. 0.94.3 부터 묶음 11개(`private/selftest_*.m`: basic · compare · batch · graph · esicd · calc · cmdresp · plan · long · fuelrule · segments)로 나뉘어 묶음 하나만 돌릴 수 있고, 한 묶음이 오류로 멈춰도 다음 묶음은 돕니다(그 묶음은 '실행 오류' 로 실패에 셈). 끝에 실패한 항목 이름을 모아 보입니다.

1. 손으로 답을 아는 계산: GS 적분, 공백 잇기, 판정 규칙, 단위.
2. 예제 기록을 읽어 다시 계산한 값이 **Python 독립 구현 값**(`examples/sample_expected.json`)과 같은지.
3. 같은 값이 **HTML 결과와 허용 범위 안**인지.
4. 예전 기록(행 번호 없음)을 읽을 수 있는지, 일괄 처리·그림이 오류 없이 도는지.
5. 창 프로그램: 목록, 성능 표, 판정 표, 비교 결과, 이착륙 바꿔 고르기, 여러 비행, 그림·비교표 저장.
6. 파일 없이 받은 자료(HTML 'MATLAB 으로 바로 보내기'·'MATLAB 용 복사' 꼴)를 풀어 파일로 읽은 것과 같은지, 잘린 자료는 오류로 알리는지.
7. 강하율 판정 기준이 기록의 기준 세트를 따르는지(Part 2 = 2.13 m/s · FAA = 3.05 m/s), 이중 계통 기록(v0.40, `examples/red_record.json`)을 읽어 HTML 과 같은 결과인지.
8. v0.74 연료 소모 (`fta_fuel`): HTML `fuel.js` 로 만든 예제(`examples/fuel_record.json` · `fuel_grid.csv`, `tests/make_fuel.js`)를 다시 계산해 기록과 29 항목이 허용 범위 안인지, 지상 점검 때 켠 자동이륙을 비행 전체에 넣지 않는지, 360 L/h · 35 °C 손계산.
9. v0.75 비행 성능 (`fta_perf`): HTML `perf.js` 로 만든 예제(`examples/perf_record.json` · `perf_grid.csv`, `tests/make_perf.js` — EAS 만 · 수직 속도 없음 · 외기 · 중량 환산)를 다시 계산해 기록과 85 항목이 허용 범위 안인지, 손계산(상승률 5 − 0.002h → 실용 상승한도 2246 m · 절대 2500 m, 보정 회전수 2000 · 보정 토크 100), 표 출력 · 그래프 4칸(`fta_plot_perf`).
10. v0.78 GNSS 품질 (`fta_gnss`): HTML `gnss.js` 로 만든 예제(`examples/gnss_record.json` · `gnss_grid.csv`, `tests/make_gnss.js`)를 다시 계산해 기록과 24 항목이 허용 범위 안인지, 한 칸(0.5 s) 짜리는 구간이 아닌지, 활주 중 위치 σ 손계산(1.5 × 1.4 · 1.5 × 3.2), 열 없음 → `[]`, HDOP 열만 있을 때.
11. v0.79 시험 계획 (`fta_plan` · `fta_plot_plan`): HTML `plan.js` 로 만든 예제(`examples/plan_record.json` · `plan_grid.csv`, `tests/make_plan.js` — 조종방식 조건 · 부족 · 읽기 오류 줄)를 다시 계산해 기록과 43 항목이 허용 범위 안인지, `'Plan'` 글로 바꿔 넣기, 계획 없음 → `[]`, 그림 파일.
12. 0.89.1 긴 샘플 (모든 열): HTML '긴 샘플 (모든 열)' 버튼으로 분석한 약 76분 비행(`examples/long_record.json` · `long_grid_5Hz.csv`, `tests/make_long.js`)을 읽어 이착륙 · 연료 · 비행 성능 · GNSS · 조종방식 전환 478 항목이 HTML 기록과 허용 범위 안인지, 기록 약속 필드가 빠짐없는지.
13. 0.94.1 명령 오차 · 조종방식 전환 (`fta_cmdresp` · `fta_plot_cmdresp`): HTML `cmdresp.js` 로 만든 예제(`examples/cmdresp_record.json` · `cmdresp_grid.csv`, `tests/make_cmdresp.js` — 고도 · 속도 · 방위 · 피치 명령, 조종방식 전환 4번, 다음 전환에서 끊긴 창, 피치 상한 부적합)를 다시 계산해 기록과 80 항목이 허용 범위 안인지, 방위 오차 ±180°, 정착 시간 손계산, 명령 열 없음 → 오차 0 · 전환만, 둘 다 없음 → `[]`, 그림(허용 띠 4) · 전환 표.
14. 연료 탱크 규칙 (`private/fueltanks.m`): HTML `params.js fuelTanksOn` 결과 352가지(`examples/fueltanks_rule.json`, `tests/make_fueltanks.js`)와 한 줄씩 같은지, 전체 합계 열(TOTAL FUEL QTY)을 동체 탱크로 옮기지 않는지.

긴 샘플을 MATLAB 에서 바로 보려면 다음과 같이 하세요.

```matlab
D = fta_read('examples/long_record.json', 'auto');   % 같은 폴더의 long_grid_5Hz.csv 도 함께 읽음
C = fta_recompute(D);  fta_compare(D, C);            % HTML 결과와 비교 표
fta_app('examples/long_record.json');                % 창으로 보기
```

HTML 원본(20 Hz)을 그대로 쓰려면 HTML 에서 '긴 샘플 (모든 열)' → 분석 → 'MATLAB 으로 바로 보내기' 를 쓰거나, '분석 기록 저장' · '공통 시간축 CSV' 로 내보낸 두 파일을 `fta_read` 로 읽으세요. 예제는 파일이 커지지 않게 공통 시간축을 5 Hz 로 줄였습니다.

## 2. HTML 에서 파일로 내보내기 (파일을 쓸 수 있을 때)

| 파일 | HTML 버튼 | 내용 |
|---|---|---|
| `<이름>_record.json` | 분석 기록 저장 | 시험 정보, 설정, 이착륙 결과(불확도 포함), 판정 요약, 비행시간, 품질 |
| `<이름>_grid_<Hz>Hz.csv` | 공통 시간축 CSV | 모든 신호를 같은 시간축에 맞춘 자료 (재계산·그림에 필요) |

- 두 파일을 **같은 폴더**에 두면 `fta_read(기록, 'auto')` 가 CSV 를 찾아 함께 읽습니다.
- 설정에서 '파일 암호'를 켜고 저장한 기록이나 문서 보안이 암호화한 파일은 읽을 수 없습니다. → 0-1 장(파일 없이 받기)을 쓰세요.
- v0.33.1 부터 기록에 공통 시간축의 **행 번호**와 **열 이름표**가 들어갑니다. 그 전 기록은 시각과 열 이름으로 찾습니다(결과는 같음).

## 2-1. 그래프

`fta_app` 의 [그래프] 탭, 또는 명령으로 `fta_plot(D, 종류, 'to'/'ld', 번호)` (`fta_plot(D, 'all', '', 1, 'Png', 폴더)` 는 모두 PNG 로).
공통 시간축 자료(`fta_read(기록, 'auto')`, `fta_receive`, `fta_paste`)가 있어야 합니다.

| 종류 | 그림 | HTML 의 어디 |
|---|---|---|
| `'overview'` | 비행경로(비행 구간 색, 활주로, ◆ 이륙 · × 접지) · 고도–시간 · 속도–시간 | 개요 탭 지도·시간 그래프 |
| `'side'` | 평면 경로(활주로 기준, 진행 방향 왼쪽→오른쪽, 중심선 편차) (0.87.0: 위에서 내려다본 그림이 되게 세로축을 뒤집음. 진행 방향 오른쪽(+) = 아래) + 높이–진행 거리. v0.50: 구간 = 이륙 **이륙대기(브레이크 해제) → 반대쪽 EOR + 216 m**, 착륙 **진입 EOR − 216 m → 정지**(활주로가 없으면 높이 15 m), 높이는 **RALT** 와 **AGL**(WGS84 고도 − 활주로 중앙점 WGS84 고도, `fta_agl`)만, 활주로 양 끝 점선 · 착륙 활공각 | 이착륙 탭 경로 · 높이 변화 |
| `'wind'` | 정풍·측풍 성분–시간 (**m/s**, 0.92.2 부터 (0.86.0~0.92.1 은 km/h). 대기속도는 **오른쪽 축 km/h** 값 그대로, 착륙에 RALT 가 있으면 아래 칸 오른쪽 축 = RALT m. **보조선 1 s**. 10 m 높이 보정. 바람 제한치도 0.86.1 부터 km/h, 그보다 앞 기록 · 프로필(cfgVer 7 이하)의 m/s 제한치는 × 3.6), **FAA AC 25-7D 평균 구간**(띠)·평균 선·돌풍(3 s 가운데 이동평균). 풍속·풍향 열 → 기체 계산 바람 → TAS − GS 순. v0.50~0.92.1: 두 칸에 대기속도 ÷ 10, 착륙은 RALT ÷ 10 (0.92.2 에 오른쪽 축으로 바꿈), 분석 설정의 **바람 제한치**(`wlHead` 정풍 · `wlTail` 배풍 · `wlCross` ± 측풍, 기록 · 프로필 값은 km/h, 그림에는 m/s 로 바꿔 그림, 0 = 없음. HTML 입력 칸은 0.92.4 부터 m/s) **빨간 선** | 이착륙 탭 바람 |
| `'time'` | 대지속도·높이(RALT · AGL)–시간, 대지속도–거리 | 이착륙 탭 시간 그래프 |
| `'evtts'` | **이착륙 시간 그래프** (v0.77): 속도(GS · EAS) · 높이(RALT · 해발 고도, 오른쪽 축 수직속도) · 피치(오른쪽 받음각) · 바퀴 WOW(오른쪽 브레이크) · 조종방식 · 활주로 시단 거리(오른쪽 중심선 편차, 활주로가 없으면 GS 적분 이동거리). 없는 신호의 칸은 뺌. 지점 선 + 바퀴 떨어짐/접지 선(회색) | 이착륙 탭 시간 그래프 (같은 칸 배치) |
| `'seg'` | **구간 시간 그래프** (0.90.6): `R = fta_segments(D, 'Sys', '임무', 'Mode', '자동임무')` 로 고른 구간. `fta_plot(D, 'seg', R(3))` = 구간 하나로 확대, `fta_plot(D, 'seg', R)` = 고른 조합 전체(처음~끝, 고른 조합 자료만), 넷째 인자 0 이면 구간 안 자료 모두. 고도 · 속도 · 수직 속도 · 자세 · 바퀴 · 조종방식 · 체계모드 · 총 연료량 8칸, 세로축 제목 = 신호 이름 + [단위] | 시간 그래프 '구간 고르기 (체계모드 → 조종방식 → 구간)' |
| `'evtmap'` | **구간 위치도** (v0.77): 그림 구간의 위도·경도 경로(비행 구간 색) · 활주로 · 지점(이륙시작 · 이륙 · 이륙완료 / 접근 기준높이 · 접지 · 활주 끝) · 바퀴별 떨어짐/접지 점(○ 전륜 · ◁ 좌 · ▷ 우) | 이착륙 탭 구간 위치 |
| `'dispersion'` | 접지점 분산: 시단 거리 × 중심선 편차, 목표 상자, 평균·2σ 타원. `{D1, D2, …}` 로 여러 비행 | 분석 도구 접지점 분산 |
| `'perf'` 이륙 | **이륙 성능 해석 6칸** (비행시험 보고서에서 흔히 쓰는 그림, 0.97.0 부터 HTML 이착륙 탭 '성능 해석' 에도 같은 그림): 속도–시간(Vr 회전 · Vlof 이륙) · 피치각/피치 속도(회전 시점·회전 속도, 이륙 피치) · 높이–거리(지상·공중 거리) · 가속도–속도(직선 맞춤 = 잉여 추력 경향) · 거리–시간 · 바람 | — (MATLAB 에 새로) |
| `'perf'` 착륙 | **착륙 성능 해석 6칸**: 접근 경로(높이–시단 거리, 활공각 대비 편차 RMS) · 강하율–시간(플레어, 주의·부적합 선) · 속도–시간(Vtd) · 피치각(nz 열이 있으면 수직 하중, 접지 최대는 기록의 원본 샘플 값 `nzPeak`)–시간 · 감속도–속도(제동) · 바람. 기준높이~접지 공중 거리 + 착륙활주 = 착륙 거리 | — (MATLAB 에 새로) |

- 회전 시점: 이륙 10 s 전 ~ 이륙 사이에서 피치 속도(0.3 s 평활)가 처음 2 °/s 를 넘고 그 뒤 0.5 s 동안 1 °/s 이상인 점. Vr = 그때의 EAS(없으면 GS).
- 활주로 기준 좌표(`fta_frame`)는 HTML 과 같은 정의입니다(분석 설정의 활주로, 진행 방향 시단이 0). 예제에서 HTML 기록의 지점 값과 차이 0.0001 m 미만.
- **바람 (FAA AC 25-7D Chg 1 9.5.2.3)**: 평균 구간은 이륙 = 브레이크 해제 → 50 ft, 착륙 = 50 ft → 시험 끝(완전 정지, 없으면 착륙활주 끝). 평균 = ∫V dt ÷ 유효 자료 시간, 돌풍 = 3 s(설정 `gustSec`) 가운데 이동평균의 최대. 모든 바람은 10 m 로 보정 V × (10/H)^(1/7) (H = 풍속계 높이 `windH`, 기체 계산 바람은 기체 높이 + `windAdsH`, 5 ft 미만은 5 ft). 설정은 HTML 분석 설정 '바람 (AC 25-7D)' 에서 정하면 기록에 함께 옵니다. HTML 기록·Python 독립 구현과 소수 넷째 자리까지 같음(자체 시험).
- **이착륙 공통 시간축 (v0.77, `fta_evtaxis`)**: 한 이착륙의 모든 시간 그래프(`'perf'` 의 시간 칸 · `'wind'` · `'time'` · `'evtts'`, 창 [이착륙 성능] 탭)가 같은 가로축입니다. ① 범위 = 그림 구간(경로 · 높이 그림과 같음: 이륙 자동이륙 시작 → 반대쪽 EOR + 216 m, 착륙 진입 EOR − 216 m → 정지), ② 0 = 이륙시작(없으면 이륙) / 접지, 이름 '이륙시작 기준 시간 [s]' · '접지 기준 시간 [s]', ③ 눈금 간격 = 0.5 · 1 · 2 · 5 · 10 · 15 · 30 · 60 · 120 · 300 … s 중 (구간 ÷ 간격) ≤ 9 인 가장 작은 값, 0 을 지나는 배수, 글자 10. HTML 이착륙 탭 시간 · 바람 그래프도 같은 규칙(`evtgeom.js evtT0On · timeStepOf · relTickVals`)이라 HTML 과 MATLAB 그림의 눈금이 같습니다. `fta_plot_event` 의 `'Before'` · `'After'` 를 주면 그 범위(눈금 규칙은 같음).
- **신호 색 = HTML (0.77.2, 0.77.4 색약 구분 색)**: 같은 신호는 HTML 그래프와 같은 색입니다 (해발 고도 남색 · RALT 초록 · WGS-84 보라 · GS 장밋빛 빨강 · EAS 갈색 · TAS 청록 · CAS 황토 · AGL 자주 · 피치 남색 · 정풍 남색 · 측풍 장밋빛 빨강). 같은 칸에 함께 그리는 신호끼리는 적록 색약에서도 구분되는 색이고, 같은 칸 2번째 선부터 점선 · 긴 점선 · 일점쇄선입니다 (HTML 과 같은 차례). 색 표는 `fta_style.json` — HTML `cfg.js SIG_COLOR` 에서 `node scripts/matlab-defaults.js` 로 만듭니다 (손으로 고치지 마세요).
- **범례 자리 (0.77.0 + MATLAB 범례)**: 범례는 축 안에서 선 · 점 · 이름표를 가리지 않는 자리(위 오른쪽 → 위 왼쪽 → 위 가운데 → 아래)에 놓이고, 빈 자리가 없으면 세로 범위 위쪽을 늘려 빈 띠에 둡니다 (자료 · 눈금 그대로). 바람 · 이착륙 시간 그래프는 축 오른쪽 바깥. `private/ftlegend.m`, 자체 시험이 모든 그림을 검사합니다.
- **알아보기 쉽게 (v0.76.0 + MATLAB)**: ① 모든 그림 맨 위 **머리줄** = 시험 번호 · 일자 · 기체 │ 무슨 그림(예: '착륙 #1 · 시간 그래프'), 오른쪽에 기록 파일 · 만든 시각 — PNG 를 따로 돌려도 어느 시험 그림인지 압니다. ② **창 제목**도 시험 번호 · 이착륙 · 그림 이름, `'Png'` 폴더 저장 파일 이름은 `시험번호_01_overview.png` 처럼 시험 번호로 시작. ③ **같은 신호 = 같은 색** (0.77.2 부터 HTML 과 같은 표 — 위 '신호 색 = HTML', `private/ftstyle.m`). ④ 이벤트 세로선(이륙시작 초록 · 이륙 주황 · 이륙 완료 황토 · 접지 빨강 · 활주 끝 회색)에 **흰 바탕 이름표**, 가까운 이름표는 줄을 나눠 겹치지 않게. 대지속도–거리 점에는 이름 + 거리 m. ⑤ 선 굵기 1.6 · 축 글자 10 · 범례 9. ⑥ MATLAB 에서는 데이터 팁에 신호 이름 · 축 이름 · 값이 같이 나옴(Octave 는 기본 팁). ⑦ `fta_app` 이착륙 목록 앞에 판정 기호 **✔ 적합 · ● 주의 · ✖ 부적합 · ◐ 보류**, 확인할 것이 있으면 '(확인 n)', 성능 제목에 판정을 판정 색으로.
- 그림에서 구한 값은 `[fig, info] = fta_plot(...)` 의 `info` 로 받습니다(회전 시점·속도, 이륙 피치, 공중 거리, 가속도 맞춤, 접지 피치, 감속도 평균·최대, 착륙 거리, 활공각 편차 등).

## 3. 함수

| 함수 | 하는 일 |
|---|---|
| `D = fta_receive` | **HTML 에서 파일 없이 받기** (0-1 장). `'Timeout', 600` 으로 기다릴 시간(초) |
| `D = fta_paste` | HTML 'MATLAB 용 복사' 한 자료를 클립보드에서 받기 |
| `D = fta_read(기록, 'auto')` | 기록 + 공통 시간축 읽기. `D.testInfo`, `D.cfg`, `D.takeoffs`, `D.landings`, `D.verdict`, `D.flights`, `D.grid` |
| `C = fta_recompute(D)` | 지상활주 거리(GS 적분), 이륙 완료까지 거리, 활주 시간, 접지 강하율, 판정을 MATLAB 으로 다시 계산 |
| `[ok, T] = fta_compare(D, C)` | HTML 값과 MATLAB 값 비교표. `'Csv', '비교.csv'` 로 저장 |
| `S = fta_batch(폴더)` | 폴더 안 모든 `*_record.json` → 이착륙 한 줄씩 요약표(`fta_batch_summary.csv`)와 추세 그림 |
| `fta_app` | **창 프로그램** (위 0장). `fta_app(D)` 로 받은 D 를 바로 보기 |
| `[fig, info] = fta_plot(D, 'perf', 'ld', 1)` | **그래프 창** (2-1 장의 종류). `'all'` 이면 모두, `'Png', 파일` 로 저장 |
| `X = fta_evtaxis(D, 'to', 1)` | 이착륙 공통 시간축 (v0.77): 기준 시각 `t0` (이륙시작 · 접지), 그림 구간 `i0 i1`, 범위 `xr`, 눈금 간격 `step` · `ticks` — HTML 이착륙 탭과 같은 규칙 |
| `info = fta_draw_graph(부모, D, 종류, 'to', 1)` | 그림·uipanel 안에 그래프 그리기 (`fta_plot`·`fta_app` 이 씀) |
| `W = fta_acwind(D, 'to', 1)` | **이착륙 바람 (FAA AC 25-7D Chg 1 9.5.2.3)**: 구간(이륙 브레이크 해제 → 50 ft, 착륙 50 ft → 완전 정지), 10 m 보정, 정풍·측풍 평균(`W.headMean`·`W.crossMean`), 돌풍(`W.gust`), 행마다 성분 |
| `F = fta_frame(D, 'ld', 1)` | 활주로 기준 좌표: 진행 거리 `F.along` · 중심선 편차 `F.cross` (행마다), 활주로 길이·진행 방위 |
| `fta_plot_event(D, 'ld', 1)` | 이륙·착륙 하나의 그래프 창: 대지속도·높이–시간, 대지속도–거리 |
| `T = fta_esicd('ESICD.xlsx', 'resolution_table.csv')` | v0.51 **ESICD 정리 (한 번만)**: ICD 표(**Access .accdb · .mdb**(Windows MATLAB + Access Database Engine), CSV · TXT · Excel, 제목 줄이 위에 있어도 됨)에서 Field Name · Resolution(LSB) · 단위 · 오프셋 · 최소 · 최대 · 메시지만 뽑아 작은 CSV 로. 분해능 1 · 빈칸 · 글자는 뺌, 같은 이름이 메시지마다 분해능이 다르면 표에 넣지 않고 `*_conflicts.csv` 로(사람이 확인). 이 CSV 를 HTML 열 지정 탭 **'분해능 표 가져오기'** 로 넣으면 기체 프로필에 같이 저장 → 다음 비행부터 ESICD 없이 같은 분해능 |
| `[P, D2] = fta_profile('aircraft_profile.json', D)` | v0.51 **HTML 기체 프로필 읽기**: 이름 · 판 번호(`P.rev`, 저장할 때마다 +1) · 분석 설정 `P.cfg` · 분해능 표 `P.res`. D 를 주면 기록을 분석할 때 쓴 프로필(이름 · 판)과 비교(`P.sameRev`), 설정 차이 `P.diff`, 분해능이 다른 열 `P.resDiff`, `D2.cfg` = 프로필 설정(그래프 제한선 등). 암호 걸린 프로필은 못 읽음 |
| `A = fta_agl(D, 'to', 1)` | v0.50 AGL: `A.h` = WGS84 고도 − 활주로 중앙점 WGS84 고도(행마다), `A.elev`·`A.src` — 기록의 `agl.elev`(HTML 활주로 설정 입력 또는 추정), 예전 기록은 지상 활주 중 WGS84 − RALT 중앙값 |
| `fta_gs_distance(gs, dt, a, b, bridge)` | GS 적분 거리 (HTML 과 같은 정의) |
| `[lim, basis] = fta_sink_limit(cfg)` | 강하율 부적합 기준 (m/s): 기준 세트 Part 2(USAR) → `sinkUsar`(2.13 = 7 ft/s), FAA 또는 기준 세트가 없는 예전 기록(≤ v0.37) → `sinkWarn`(3.05). `fta_recompute`·그래프·일괄 처리 추이 그림이 이 값을 씀 |
| `fta_verdict_upper(값, U95, 기준, 규칙)` | 상한 기준 판정 (적합·판정 보류·부적합) |
| `L = fta_usar_limits(ac)` | **Part 2 (USAR = STANAG 4671) 기준 속도** (기록 단위, v0.43 부터 km/h): `ac.engines` 'single'/'multi', `ac.VS0`·`VS1`·`VMC` → `L.vr`(51(a)) · `L.v15`(51(b)) · `L.vref`(73) · `L.xw`(233(a) 0.2 VS0) |
| `[W, D] = fta_weight(D, 'Payload', [p1 p2 p3 p4])` | **총 중량 다시 계산 (0.91.1)**: 이착륙마다 기준중량 + 임무장비 1~4 + 연료 좌 · 우 · 동체 + 제빙액 (0.92.0: 기록 중량 항목에 조종사가 넣은 임무장비 자료 값 `pay1`~`pay4` 가 있으면 그 칸은 입력 값을 빼고 자료 값만), 최대이륙중량 · 설계착륙중량 판정 (HTML 과 같은 식). 'Payload' 를 빼면 기록에 든 임무장비. 넣은 값은 D(설정 · 기체 제원)에 저장 |
| `[same, T] = fta_usar('분석기록.json')` | 분석 기록(v0.38~)의 USAR 판정(51(a)(b) · 73 · 75(a) · 233(a) · 473(d), v0.39 중량 = 기준중량 + 임무장비 1~4 (0.91.0) + 연료 좌·동체(중앙)·우 (좌 · 우 탱크가 있으면 '연료량' 열은 동체 탱크로 읽음, 총 연료량 = 좌 + 우 + 동체 합성, 0.90.6) + 제빙액)을 기체 제원과 측정 속도로 **다시 계산해 HTML 판정과 비교**. `T` = 줄마다 구분·항목·값·기준·HTML 판정·다시 계산 |
| `[same, R] = fta_usar2('examples/usar2_case.json', 'examples/usar2_grid.csv')` | v0.60 **v0.52 판정 독립 확인**: 이륙 포기(U1490(e) · U1492: 시작 · 결심 · 정지 · 가속-정지 거리 · 감속도) · 복행(U1490(f) · USAR 77: 최저 높이 · 상승 구배) · 착륙 퍼포이징 · 지상 루프(USAR 75(c))를 공통 시간축에서 **따로 다시 계산해 HTML 결과와 비교**. `R = fta_usar2(G, cfg, landing)` 은 계산만. 활주로는 HTML 설정에 입력한 양 끝 위경도(`cfg.runways`)로 — 남은 활주로 · 최대 중심선 편차 · 복행 최저점 시단 거리 · 편차 · 착륙 활주로 방위 차까지 다시 계산 |
| `S = fta_speeds(D, 'to', 1)` | v0.60 이착륙 속도: VR(피치가 활주 자세 + `vrPitch`° 를 넘는 점, HTML 과 같은 규칙) · VLOF · V15m · 가속도 / 착륙 접지 속도 · 감속도. `fta_recompute` · 그래프가 씀 |
| `[R, T] = fta_runways(D)` | v0.63 **활주로 — HTML 과 연동**: HTML 활주로 칸의 값(측량값으로 고친 값 포함)은 분석 기록 설정에 같이 와서 `fta_receive` · `fta_read` · `fta_profile` 결과(또는 기록 · 프로필 파일 이름)로 꺼냄. `T` = 내장 활주로와 양 끝 · 길이 · 방위 차이. `R = fta_runways()` = **내장 논산 · 포천** (포천 G-217 04/22 · 논산 G-536 11L/29R (0.84.1 11R 뺌), HTML '논산 · 포천 활주로 넣기' 와 같은 값 — `fta_runways.json` 은 HTML core.js 에서 `node scripts/matlab-defaults.js` 로 만듦, 공개 자료 약 ±10 m). `D = fta_runways(D, 'add')` = 기록에 없는 내장 활주로만 더함. 출력 없이 부르면 표. 창(`fta_app`) 위 막대에도 받은 활주로 이름 |
| `R = fta_verdict_table(D, 'ld', 1)` | v0.60 이착륙 하나의 성능 · 판정 표(창 [이착륙] 탭과 같음)를 창 없이 n×3 셀로 |
| `F = fta_fuel(D)` | v0.74 **연료 소모율 (JP-8)**: 공통 시간축의 연료 유량(L/h) · 연료 온도로 kg/h, 비행 전체 · 체계모드별 평균 kg/h · 소모량 · 좌우 연료량 감소 · 차이, 연료량으로 본 15 °C 밀도 (HTML `fuel.js` 와 같은 정의, 4장). `'Rho15', 820` 으로 15 °C 밀도 바꿔 보기. `fta_recompute` 가 `C.fuel` 로 넣고 `fta_compare` 가 기록 `results.fuel` 과 줄마다 비교 |
| `P = fta_plan(D)` · `fta_plot_plan(P, 'D', D)` | v0.79 **시험 계획 대비 실적**: 계획(기록 설정 `testPlan`, 또는 `'Plan', 'plan.csv'`) 시험점마다 공중에서 허용 상자 안 가장 긴 유지 구간 → 완료 · 부족 · 미실시, 가장 가까이 간 정도 k (HTML `plan.js` 와 같은 정의). `fta_plot_plan` = 표 + 비행 범위 그림 (속도 – 고도, 상자 완료 실선 · 부족 파선 · 미실시 점선). `fta_recompute` 가 `C.plan` 로 넣고 `fta_compare` 가 기록 `results.plan` 과 비교 |
| `R = fta_cmdresp(D)` · `fta_plot_cmdresp(R, 'D', D)` | 0.94.1 **명령 오차 · 조종방식 전환 과도응답**: 명령과 같은 양의 응답이 있으면 오차(응답 − 명령, 방위는 ±180° 감음)와 공중 RMS · 최대 · 허용 안 %, 조종방식이 바뀐 시각마다 살펴볼 창(기본 30 s) 안 최대 변화(수직 가속도 · 피치 · 롤 · 고도 · 속도 · 방위) · 피치 · 롤 정착 시간 · 적합 · 부적합 (HTML `cmdresp.js` 와 같은 정의, 기준 10o). `fta_plot_cmdresp` = 오차 칸마다 허용 ± 초록 띠 · 전환 시각 점선 + 명령 창에 전환 표. `fta_recompute` 가 `C.cmdresp` 로 넣고 `fta_compare` 가 기록 `results.cmdresp` 와 비교. 명령 → 응답 짝 표는 `fta_cmdpairs.json` (HTML `cmdresp.js` 에서 `node scripts/matlab-defaults.js` 로 만듦, 손으로 고치지 마세요) |
| `R = fta_segments(D, 'Sys', .., 'Mode', ..)` | 0.90.6 **구간 고르기**: 체계모드 · 조종방식이 바뀌지 않는 연속 구간 목록(값 또는 이름으로 고름). 명령 창에 고른 조합 전체 · 조종방식별 · 구간 하나씩 표 (HTML 시간 그래프 '구간 고르기' 목록과 같음). `fta_plot(D, 'seg', R(k))` 로 그림 |
| `Q = fta_gnss(D)` | v0.78 **GNSS 품질**: 위성 수 < `gnssMinSat` 또는 HDOP > `gnssMaxHdop` 인 칸이 `gnssMinDur` 초 이상 이어진 구간 · 최소 위성 · 최대 · 평균 HDOP, 이착륙 활주 중 위치 σ = `uPos` × max(1, 최대 HDOP) (HTML `gnss.js` 와 같은 정의). `fta_recompute` 가 `C.gnss` 로 넣고 `fta_compare` 가 기록 `results.gnss` · 이착륙 `gnss` 와 비교 (두 열 모두 없으면 `[]`) |
| `P = fta_perf(D)` | v0.75 **비행 성능**: ① 대기 상태(표준대기 온도 차 · 밀도비 σ · 밀도고도) ② 순항 구간 비항속거리(공기 · 땅) · 남은 연료로 항속 시간 · 거리 ③ 고도 칸별 표준일 · 중량 환산 상승률, 직선 맞춤 실용 · 절대 상승한도, 하강률 · 활공비 ⑥ 스로틀 고정 칸별 보정 회전수 N/√θ · 보정 토크 Q/δ (HTML `perf.js` 와 같은 정의, 4장). `fta_recompute` 가 `C.perf` 로 넣고 `fta_compare` 가 기록 `results.perf` 와 구간 · 칸마다 비교 |
| `fta_plot_fuel(F, 'D', D)` | v0.88 연료 표(구간 · 시간 · 소모 kg · 비율 · 평균 kg/h · 평균 L/h, 체계모드 합계)를 명령 창에 쓰고 체계모드별 막대 2칸(평균 kg/h + 비행 전체 평균 점선 · 소모 kg + 비율). `'Png'` · `'Visible'` · `'Quiet'` 선택지 |
| `fta_plot_perf(P)` | v0.75 비행 성능 표를 명령 창에 쓰고 그래프 4칸(비항속거리 – TAS · 고도 – 상승률 + 맞춤선 · 회전수 / 토크 – 스로틀). `'Png', 'perf.png'` 로 저장, `'Quiet', true` 면 표 없이 |
| `[x, 단위] = fta_si(D.grid, 'gs')` | 신호를 SI 단위로 (km/h·kt·mph → m/s, ft → m) |

**행 번호**: `D.takeoffs(1).liftoff.i` 같은 지점의 `i` 는 `D.grid` 의 행 번호이며 MATLAB 방식(1부터)입니다.

```matlab
D = fta_read('FT-012_record.json', 'auto');
e = D.landings(1);
seg = e.touchdown.i : e.rollEnd.i;              % 착륙활주 구간
[gs, u] = fta_si(D.grid, 'gs');                 % m/s
decel = -gradient(gs(seg), D.grid.dt);          % 감속도 [m/s^2]
fprintf('평균 감속도 %.2f m/s^2\n', mean(decel, 'omitnan'));
```

## 4. 계산 정의 (HTML 과 같음)

- **지상활주 거리**: 대지속도[m/s] 사다리꼴 적분 `Σ (gs(p)+gs(i))/2 · dt · (i−p)`.
  - 공백(NaN)이 `gsBridge` 초 이하면 앞뒤 값을 직선으로 잇습니다.
  - 공백이 그보다 길면 그 구간은 0 입니다.
- **접지 강하율**: `(h(D−k) − h(D)) / (k·dt)`, `k = max(1, round(sinkWin/dt))`.
  - `h` 는 레이더 고도를 씁니다. 없으면 해발 고도, 그것도 없으면 WGS 고도를 씁니다.
- **판정**(`accRule`):
  - `guard`(ISO 14253-1 방식): 측정값 + U ≤ 기준 → 적합, 측정값 − U > 기준 → 부적합, 그 사이 → 판정 보류.
  - `simple`: 측정값만 비교합니다.
  - 강하율은 '적합'이어도 주의 기준(`sinkCaution`)을 넘으면 '주의'로 바꿉니다.
  - 착륙활주가 자료 끝에서 끊기면 '주의'입니다.

- **연료 소모율** (v0.74, `fta_fuel`): 밀도 ρ(T) = ρ15 · exp(−α·ΔT·(1 + 0.8·α·ΔT)), α = 594.5418 / ρ15², ΔT = 연료 온도 − 15 °C (ASTM D1250 / API MPMS 11.1 표 54B 꼴, 온도 빈칸은 15 °C). kg/h = L/h × ρ / 1000, 소모량 = 사다리꼴 적분(양 끝 중 하나라도 빈 칸이면 그 칸 뺌).
  - 비행 전체: 첫 이륙에 이어진 자동이륙 구간 시작 ~ 마지막 착륙에 이어진 자동착륙 구간 끝 (이착륙 탭과 같은 방식). 자동이륙 · 자동착륙 값은 설정 `atoMode` · `aldMode`, 비었으면 HTML 이 기록에 남긴 값.
  - 연료량 감소: 구간 시작 · 끝 ± `fuelGaugeWin` 초 탱크 합 중앙값의 차.
- **비행 성능** (v0.75, `fta_perf`, 정의는 HTML 판정 기준서 10l): 고도 열 = 기압고도로 봄. 표준대기 δ = (1 − 2.25577e-5 h)^5.25588, θ = T외기/288.15, σ = δ/θ, 밀도고도 = (1 − σ^(1/4.25588))/2.25577e-5. TAS 열이 없으면 EAS(또는 CAS) ÷ √σ, 수직 속도 열이 없으면 기압고도 ±1 s 미분.
  - 공중 = 공통 시간축 구간(phase)이 이륙 상승 · 비행 · 최종 접근 (HTML 지상/공중 상태와 같음).
  - 순항: |상승률| ≤ `cruVs` · TAS 폭 ≤ `cruDv` · 고도 폭 ≤ `cruDh` 가 `cruMin` 초 넘게. 비항속거리 = TAS ÷ kg/h (kg/h = `fta_fuel` 칸마다 값), 항속 = 구간 끝 탱크 합 ÷ kg/h.
  - 상승: 상승률 > `clbMin` 이 `clbDur` 초 넘게, `clbBin` m 칸마다 표준일 = 테이프라인 × T표준/T시험 (`perfWref` > 0 이면 × W/W기준), 칸 시간 가중 직선 맞춤 → 실용(0.508 m/s) · 절대(0) 상승한도.
  - 엔진: 스로틀이 ±1 s 동안 `engBin`/2 안인 칸을 round(스로틀/`engBin`) 로 묶음, 보정 회전수 N/√θ · 보정 토크 Q/δ.
  - 중량은 공통 시간축 보간 (HTML 은 원본 샘플) — 비교하지 않음.

**비교 허용 범위**(`fta_compare`):

| 항목 | 허용 범위 |
|---|---|
| 거리 | 0.1 m + 0.1 % |
| 시간 | 2·dt + 0.01 s (이륙시작·접지 시각은 HTML 이 원본 샘플로 다듬어 공통 시간축과 조금 다름) |
| 강하율 | 0.005 m/s |
| 판정 | 같은 글자 |
| 연료 비행 전체 (v0.74) | 시작 · 끝 · 시간 0.01 s, kg/h · 소모량 · 연료량 감소 0.01 + 0.01 % |
| 연료 체계모드 (v0.74) | HTML 은 원본 샘플, MATLAB 은 공통 시간축에서 구간을 나눠 끝이 한 칸 안에서 다름: 시간 2·구간 수·dt + 0.01 s, 소모량 · 감소 0.01 + 0.1 % + 최대 kg/h × 2·구간 수·dt |
| 비행 성능 (v0.75) | 순항 · 상승 · 칸 · 하강 · 엔진 개수는 같아야 함. 시각 2·dt + 0.01 s, 표준대기 온도 차 0.01 °C, 밀도고도 0.5 m, 비항속거리 · 항속 · 상승률 · 활공비 · 보정 회전수 · 토크 0.001 + 0.2 %, 상승한도 1 m + 0.5 % (같은 공통 시간축 · 같은 식, 차이는 기록 4자리 · 전송 float32 정도) |

## 5. 폴더

```
matlab/
  fta_app.m               창 프로그램 (GUI)
  fta_receive.m           HTML 에서 파일 없이 받기 (127.0.0.1)
  fta_paste.m             클립보드로 받기
  fta_decode.m            받은 자료(FTA1) 풀기
  fta_plot.m              그래프 창 (fta_draw_graph 로 그림, fta_frame 은 활주로 기준 좌표)
  fta_*.m                 함수
  fta_demo.m              빠른 시작
  fta_defaults.json       설정 기본값 (HTML cfg.js 에서 만듦: node scripts/matlab-defaults.js) — 기록에 없는 설정은 여기서
  fta_contract.json       MATLAB 이 이름으로 읽는 기록 필드 · 판정 항목 목록 (HTML 시험이 확인)
  fta_runways.json        내장 활주로 논산 · 포천 (HTML core.js RWY_PRESET 에서 만듦: node scripts/matlab-defaults.js)
  private/                fta_*.m 끼리 같이 쓰는 도움 함수 (cfgv 설정 값 · fnum · fstr · iff · 판정 종합 등)
  private/fg_*.m          fta_draw_graph 의 그림 종류별 파일 (fg_overview · fg_side (0.85.0: 15 m 선 · EOR ± 216 m 선 · AGL 추정 경고, 기록 side 와 대조 fg_sideCheck) · fg_wind · fg_rollOnRwy (0.85.1: 이륙 그림 시작이 활주로 밖이면 GS 기준 이륙시작, HTML 과 같은 규칙) · fg_perf · fg_evtts · fg_evtmap · fg_disp) 과 그 그림들이 같이 쓰는 도움 함수 (fg_mkAxes · fg_evTitle · fg_pts …). fta_draw_graph 는 종류를 고르기만 함. 새 그림 = fg_새이름.m 하나 + fta_draw_graph switch 한 줄
  examples/
    sample_record.json    HTML 내장 샘플을 분석한 기록 (시험 정보·합격 기준 넣음)
    sample_grid.csv       같은 분석의 공통 시간축 CSV (50 Hz)
    sample_expected.json  Python 독립 구현(tests/reference.py)이 계산한 기대값
    usar2_case.json       v0.52 판정 예제: 설정 + HTML 결과 (이륙 포기 1 · 복행 2 · 퍼포이징 · 지상 루프)
    usar2_grid.csv        같은 예제의 공통 시간축 (10 Hz, 손으로 만든 비행, 북쪽 3000 m 활주로 위 위경도 포함)
    fuel_record.json      v0.74 연료 예제: HTML fuel.js 결과(results.fuel) · 이착륙 지점 · 열 이름만 담은 기록
    fuel_grid.csv         같은 예제의 공통 시간축 (2 Hz, 유량 · 연료 온도 · 좌우 연료량 · 조종방식 · 체계모드)
    perf_record.json      v0.75 비행 성능 예제: HTML perf.js 결과(results.perf) · 열 이름 · 설정만 담은 기록
    perf_grid.csv         같은 예제의 공통 시간축 (2 Hz, 고도 · 외기 · EAS · GS · 스로틀 · 회전수 · 토크 · 연료, 비행 구간)
    long_record.json      0.89.1 긴 샘플 (모든 열, 약 76분) 을 HTML 로 분석한 기록 (이륙 · 복행 · 착륙 · 연료 · 성능 · GNSS)
    long_grid_5Hz.csv     같은 분석의 공통 시간축 CSV (원본 20 Hz 를 5 Hz 로, 53 신호)
  tests/
    reference.py          같은 계산의 Python 구현 (MATLAB 결과 검증용)
    link_e2e.js           HTML → MATLAB 바로 보내기 종단 시험 (브라우저 → Octave 창)
    make_sample.js        예제(sample_record.json · sample_grid.csv)를 지금 HTML 로 다시 만들기 (난수 고정)
    make_usar2.js         v0.52 판정 예제(usar2_case.json · usar2_grid.csv)를 HTML usar2.js 로 만들기 (--check 는 비교만)
    make_fuel.js          v0.74 연료 예제(fuel_record.json · fuel_grid.csv)를 HTML fuel.js 로 만들기 (--check 는 비교만)
    make_perf.js          v0.75 비행 성능 예제(perf_record.json · perf_grid.csv)를 HTML perf.js 로 만들기 (--check 는 비교만)
    make_long.js          0.89.1 긴 샘플 예제(long_record.json · long_grid_5Hz.csv)를 HTML '긴 샘플' 버튼으로 만들기 (--check 는 비교만)
    usar2_check.py        v0.52 판정의 Python 독립 구현 (fta_usar2 와 따로)
```

## 6. 검증 상태

- 이 패키지는 **GNU Octave 8.4 에서 실행해 시험**했습니다. 자체 시험은 218/218 통과했습니다(창 프로그램·그래프·AC 25-7D 바람 포함, 가상 화면). 그래프는 PNG 로 그려 눈으로도 확인했습니다. GitHub Actions 에서도 변경마다 돌립니다.
- **파일 없이 보내기**는 실제 브라우저(Chromium, `file://` 로 연 HTML)에서 Octave 창(`fta_app` 'HTML 에서 받기')으로 보내 목록·재계산 비교까지 확인했습니다(`tests/link_e2e.js`, 9/9 — v0.74 연료 · v0.75 비행 성능 재계산 비교 포함). MATLAB 본체의 Java 로도 같은 함수(`javaObject`·`javaMethod`)를 쓰지만 아직 실행해 보지 않았습니다. 회사 PC 에서 한 번 해 보시고 안 되면 알려 주세요. 안 될 때는 클립보드(방법 2)를 쓰시면 됩니다.
- **MATLAB 본체**: 사용자 PC 의 MATLAB 에서 `fta_selftest` 가 정상 동작함을 확인했습니다(2026-12-07). 그 과정에서 새 MATLAB 이 단추·표가 있는 창의 `print` 를 거부하는 문제를 찾아 `fta_app` 창 그림 저장을 `exportapp` 로 바꿨습니다. 다른 버전에서 실패 항목이 나오면 그 줄을 알려 주세요.
- **MATLAB R2025a (Windows 10, 2026. 12. 18.)**: 187 항목 중 7 항목 실패를 받아 0.94.12 에서 고쳤습니다. Octave 만 받아 주는 문법(`[..](..)` 바로 색인)과 예약어 `end` 기록 이름 처리입니다. 같은 일이 없도록 `scripts/matlab-lint.js` 가 Octave 전용 문법을 미리 찾습니다. 그래프 묶음의 '좌표 크기' 오류는 Octave 에서 재현되지 않아, 다시 돌리면 실패 줄에 오류 자리(`@ 파일:줄`)가 같이 나옵니다.
- MATLAB 과 Octave 가 다른 곳은 코드에서 나눠 처리합니다: 표(table) 반환, 글자 인코딩(BOM), 숨긴 그림 저장, 한글 글자 수(Octave 는 바이트 단위).
