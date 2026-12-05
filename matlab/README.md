# 비행시험 결과분석 — MATLAB 연동 패키지

HTML 프로그램(`flight-test-analyzer-*.html`)이 내보낸 결과를 MATLAB 으로 읽어 **추가 분석·여러 비행 일괄 처리·재계산 확인**을 하는 패키지입니다.
HTML 프로그램은 그대로 쓰고, 이 패키지는 그 결과를 받아 씁니다.

- **계산 규칙의 정본은 HTML 프로그램**입니다. 이착륙 지점(이륙시작·이륙·접지·활주 끝)은 HTML 이 찾은 것을 그대로 쓰고, MATLAB 은 그 사이 값을 같은 정의로 다시 계산해 **두 결과가 허용 범위 안에서 같은지** 확인합니다.
- 추가 도구상자(toolbox)가 필요 없습니다. 기본 MATLAB 만 씁니다.
- MATLAB R2019b 이상을 권합니다. `jsondecode` 는 R2016b 부터 있고, 결과를 표(table)로 돌려주는 부분에는 `struct2table` 을 씁니다.
- GNU Octave 8 에서도 돌아갑니다. 이 경우 표 대신 구조체 배열로 돌려줍니다.

## 0. 창 프로그램 (GUI) — `fta_app`

```matlab
cd <이 폴더>
fta_app                              % 창이 뜨면 '기록 열기…' 로 *_record.json 고르기
fta_app('FT-012_record.json')        % 바로 열기 (같은 폴더의 공통 시간축 CSV 도 자동)
```

| 영역 | 내용 |
|---|---|
| 위 | 기록 열기 · 여러 비행(폴더) · 비교표 저장 · 화면 그림 저장, 시험 번호·일자·기체·장소·목적 |
| 왼쪽 | 이착륙 목록(시각 순, 누르면 오른쪽이 바뀜), **종합 판정**(색), 판정별 개수, 판정 규칙 |
| [이착륙 성능] | 고른 이륙·착륙의 성능 표: 측정값 ± 95 % 불확도와 판정, MATLAB 재계산 값. 그래프 3개: 대지속도·높이–시간(이륙시작·이륙·이륙 완료 / 기준 높이·접지·활주 끝 표시), **대지속도–거리** |
| [판정 요약] | HTML 개요 탭과 같은 판정 표 |
| [HTML ↔ MATLAB] | 핵심 값의 HTML 값 · MATLAB 재계산 · 차이 · 허용 범위 · 통과 여부 |
| [여러 비행] | 폴더의 모든 기록을 모은 요약표와 추세 그래프(지상활주 거리 ± U, 접지 강하율과 주의·부적합 선) |

- 이륙 성능 표: 이륙시작 기준, 이륙 시각, 지상활주 거리·시간(± U), 이륙 완료까지 거리, 이륙 GS·EAS, 평균 가속도, 이륙 지점, 최대 중심선 편차·측풍(기준·판정).
- 착륙 성능 표: 접지 시각, 접지 강하율(± U), 접지 GS·EAS, 접지점, 바운스, 착륙 지상활주 거리·시간(± U), 평균 감속도, 활주 끝까지 기록됐는지.
- 공통 시간축 CSV 가 없으면 표만 보이고, 그래프·재계산 탭은 안내 문구가 나옵니다.
- 코드로 만든 창(`figure` + `uicontrol`)입니다. 그래서 MATLAB 버전과 관계없이 열리고, Octave 에서도 같습니다. App Designer 파일(.mlapp)은 아닙니다.
- **MATLAB 없는 PC 용 실행 파일**: MATLAB Compiler 가 있으면 `mcc -m fta_app.m -a fta_*.m` 로 만들 수 있습니다. 받는 PC 에는 무료 MATLAB Runtime 을 설치해야 합니다.

## 1. 처음 한 번: 자체 시험

```matlab
cd <이 폴더>          % 또는 addpath('<이 폴더>')
ok = fta_selftest()   % 42 항목 → '모두 통과' 가 나오면 정상 (창이 잠깐 열렸다 닫힘)
fta_demo              % 예제 자료로 한 바퀴
```

`fta_selftest` 는 다음을 확인합니다.

1. 손으로 답을 아는 계산: GS 적분, 공백 잇기, 판정 규칙, 단위.
2. 예제 기록을 읽어 다시 계산한 값이 **Python 독립 구현 값**(`examples/sample_expected.json`)과 같은지.
3. 같은 값이 **HTML 결과와 허용 범위 안**인지.
4. 예전 기록(행 번호 없음)을 읽을 수 있는지, 일괄 처리·그림이 오류 없이 도는지.
5. 창 프로그램: 목록, 성능 표, 판정 표, 비교 결과, 이착륙 바꿔 고르기, 여러 비행, 그림·비교표 저장.

## 2. HTML 에서 내보내기

| 파일 | HTML 버튼 | 내용 |
|---|---|---|
| `<이름>_record.json` | 분석 기록 저장 | 시험 정보, 설정, 이착륙 결과(불확도 포함), 판정 요약, 비행시간, 품질 |
| `<이름>_grid_<Hz>Hz.csv` | 공통 시간축 CSV | 모든 신호를 같은 시간축에 맞춘 자료 (재계산·그림에 필요) |

- 두 파일을 **같은 폴더**에 두면 `fta_read(기록, 'auto')` 가 CSV 를 찾아 함께 읽습니다.
- 설정에서 '파일 암호'를 켜고 저장한 기록은 읽을 수 없습니다. 암호를 끄고 다시 저장하세요.
- v0.33.1 부터 기록에 공통 시간축의 **행 번호**와 **열 이름표**가 들어갑니다. 그 전 기록은 시각과 열 이름으로 찾습니다(결과는 같음).

## 3. 함수

| 함수 | 하는 일 |
|---|---|
| `D = fta_read(기록, 'auto')` | 기록 + 공통 시간축 읽기. `D.testInfo`, `D.cfg`, `D.takeoffs`, `D.landings`, `D.verdict`, `D.flights`, `D.grid` |
| `C = fta_recompute(D)` | 지상활주 거리(GS 적분), 이륙 완료까지 거리, 활주 시간, 접지 강하율, 판정을 MATLAB 으로 다시 계산 |
| `[ok, T] = fta_compare(D, C)` | HTML 값과 MATLAB 값 비교표. `'Csv', '비교.csv'` 로 저장 |
| `S = fta_batch(폴더)` | 폴더 안 모든 `*_record.json` → 이착륙 한 줄씩 요약표(`fta_batch_summary.csv`)와 추세 그림 |
| `fta_app` | **창 프로그램** (위 0장) |
| `fta_plot_event(D, 'ld', 1)` | 이륙·착륙 하나의 그래프 창: 대지속도·높이–시간, 대지속도–거리 |
| `fta_gs_distance(gs, dt, a, b, bridge)` | GS 적분 거리 (HTML 과 같은 정의) |
| `fta_verdict_upper(값, U95, 기준, 규칙)` | 상한 기준 판정 (적합·판정 보류·부적합) |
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

**비교 허용 범위**(`fta_compare`):

| 항목 | 허용 범위 |
|---|---|
| 거리 | 0.1 m + 0.1 % |
| 시간 | 2·dt + 0.01 s (이륙시작·접지 시각은 HTML 이 원본 샘플로 다듬어 공통 시간축과 조금 다름) |
| 강하율 | 0.005 m/s |
| 판정 | 같은 글자 |

## 5. 폴더

```
matlab/
  fta_app.m               창 프로그램 (GUI)
  fta_*.m                 함수
  fta_demo.m              빠른 시작
  examples/
    sample_record.json    HTML 내장 샘플을 분석한 기록 (시험 정보·합격 기준 넣음)
    sample_grid.csv       같은 분석의 공통 시간축 CSV (50 Hz)
    sample_expected.json  Python 독립 구현(tests/reference.py)이 계산한 기대값
  tests/
    reference.py          같은 계산의 Python 구현 (MATLAB 결과 검증용)
```

## 6. 검증 상태

- 이 패키지는 **GNU Octave 8.4 에서 실행해 시험**했습니다. 자체 시험은 42/42 통과했습니다(창 프로그램 포함, 가상 화면). GitHub Actions 에서도 변경마다 돌립니다.
- **MATLAB 본체에서는 아직 실행해 보지 않았습니다.** 회사 PC 에서 `fta_selftest` 를 한 번 실행해 '모두 통과'를 확인해 주세요. 실패 항목이 있으면 그 줄을 알려 주시면 고치겠습니다.
- MATLAB 과 Octave 가 다른 곳은 코드에서 나눠 처리합니다: 표(table) 반환, 글자 인코딩(BOM), 숨긴 그림 저장, 한글 글자 수(Octave 는 바이트 단위).
