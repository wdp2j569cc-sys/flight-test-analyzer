// @ts-check
'use strict';
/* ==================== 설정 표 (v0.57, 구조 정리 안 C) ====================
 * 설정 키마다 한 줄: d 기본값 · e 고를 수 있는 값 · r [최소, 최대] · n 글자 수 상한(기본 500) · l 이름(기본값과 다른 설정 목록 · 사용성 기록)
 *   view 1 = 결과에 영향 없는 표시용 (분석 기록 비교에서 뺌) · live 1 = 바꾸면 다시 분석 없이 바로 반영 · vd 1 = 바꾸면 판정 요약 다시 그림
 * 예전에 따로 있던 DEF_CFG · CFG_ENUM · CMP_SKIP · CFG_LABEL(valid.js) · cleanCfg 범위 줄 · modea.js 정규식 두 개를 모두 이 표에서 만든다.
 * 새 설정은 여기 한 줄만 넣으면 됨 (화면 칸은 index.html 에 data-cfg="키"). 화면(DOM)을 안 건드림. */
// 흰 바탕·검은 바탕 모두에서 잘 보이는 색만 (v0.27: 연한 하늘색·노랑 → 청록·황토로), 이웃한 색은 색상이 멀게
// 0.77.4 그래프 선 색: 같은 칸에 그리는 신호끼리(고도 · 속도 · 자세 · 바람, SIG_COLOR) 어느 두 색이든 색약 구분 ΔE ≥ 8 · 정상 시각 ΔE ≥ 15,
// 8색 모두 정상 시각 ΔE ≥ 12 · 밝기 · 채도 · 바탕 대비 3:1 (라이트 #ffffff · 다크 #262628 각자). tests/unit/run.js 가 검사 — 색을 바꾸면 거기서 확인.
// 남색 → 초록 → 보라 → 장밋빛 빨강 → 청록 → 황토 → 자주 → 갈색. 다크는 같은 색상각을 다크 바탕에 맞춘 밝기
/* 0.80.1 선 굵기 3단계 (HTML px · MATLAB pt 는 ftstyle.m): 자료 · 기준/한계/맞춤 · 보조(이벤트 세로선 · 0선) · 강조 */
const LINE_W = Object.freeze({ data: 2, ref: 1.25, aux: 1, emph: 3, path3d: 5, band: 15 });      // 0.94.14: 3D 경로 · 시간 띠(조종방식 · 비행구간 막대)도 표에서
/* 0.94.14 그래프 글자 크기 (HTML px, 공통 양식): 그래프 제목 · 강조 이름표(커서) · 축 이름 · 범례 · 이름표 · 눈금 · 보조 글(평균값 · 한계 이름) · 출처 글.
 * MATLAB ftstyle.m 은 pt (제목 11 · 글 10): 화면 px 와 인쇄 pt 의 비율이 달라 숫자는 다르지만 단계는 같음. 그래프 코드에 글자 크기 숫자를 직접 쓰지 않음 (정적 시험 11) */
const FIG_FONT = Object.freeze({ title: 13, emph: 12, label: 11, tick: 10, note: 10, small: 9 });
const SERIES_COLORS = { light: ['#005094', '#2b890b', '#823bcc', '#c14657', '#179998', '#ab7e00', '#920c68', '#7b4703'],
  dark: ['#4ba1fe', '#2f9c06', '#9d59ea', '#e66776', '#10b3b3', '#c49106', '#d9389d', '#99632a'] };
/* 조종방식 구간 색 (0.77.5): 그래프 선 색과 따로 — 구간 바탕 · 타임라인 띠 · 경로 색 · 이착륙 구간 막대가 신호 선과 헷갈리지 않게.
 * 구간끼리 어느 둘이든 정상 시각 ΔE ≥ 15 · 색약 ΔE ≥ 6 (이름표 · 범례가 같이 있음), 그래프 선 8색과 정상 시각 ΔE ≥ 12, 바탕 대비 2:1 (굵은 선 · 면).
 * 라이트 · 다크 각자 검사 (tests/unit/run.js). 9번째 구간부터는 MODE_EXTRA (회색 계열, 이름표로 구분) */
const MODE_COLORS = { light: ['#8c5c92', '#2ac1fd', '#0f82d3', '#3acc76', '#cba90c', '#fe83c9', '#ff5144', '#4d05ba'],
  dark: ['#ac7ab3', '#71d0fd', '#0764a5', '#57e38c', '#efcd48', '#fe95cf', '#b4010a', '#622fdd'] };
const MODE_EXTRA = ['#8e8e93', '#636366', '#aeaeb2', '#48484a'];
/* 신호별 고정 색 (0.77.2): 같은 신호 = 어느 그래프 · HTML · MATLAB 에서나 같은 색. 값 = SERIES_COLORS 의 자리 (라이트 · 다크 각자 검사한 색).
 * 자주 같이 그리는 고도 · 속도 여덟 신호는 서로 다른 색. 한 그래프에 같은 색 신호가 둘이면 뒤 것은 남은 색 (plot.js stackPlot).
 * MATLAB 은 scripts/matlab-defaults.js 가 만든 matlab/fta_style.json 을 읽음 (private/ftstyle.m) — 여기만 고치고 다시 만들 것 */
const SIG_COLOR = { alt_msl: 0, radalt: 1, alt_wgs: 2, gs: 3, tas: 4, cas: 5, agl: 6, eas: 7, pitch: 0, roll: 3, hdg: 2, q: 7, head: 0, cross: 3 };
const WIND_HMIN = 1.524;     // 5 ft (AC 25-7D 3.1.5.2: 이보다 낮은 높이는 1/7 제곱 보정에 쓰지 않음)
const CFG_SPEC = {
  enc: { d: 'utf-8', e: ['utf-8', 'euc-kr', 'utf-16le', 'utf-16be', 'windows-1252', 'shift_jis'], view: 1 },
  headerRow: { d: 1 },
  skipRows: { d: 0 },
  tUnit: { d: 1, l: '숫자 시간 단위' },
  timeDisp: { d: 'clock', e: ['clock', 'hms', 'elapsed'], view: 1 },
  tOffset: { d: 0, l: '시각 보정(초)' },
  dayAlign: { d: true, l: '자정 넘김 자동 맞춤' },
  concatSame: { d: true, l: '같은 열 구성 파일 이어 붙이기' },
  tReverse: { d: true, l: '시간 역순 샘플 정리' },
  gridHz: { d: 0, l: '공통 시간축(Hz, 0 = 자동)' },
  maxGap: { d: 0, l: '보간 최대 공백(초)' },
  dedupe: { d: false, l: '같은 값 반복 제외' },
  posFill: { d: 'auto', e: ['auto', 'off'], l: '성긴 위경도 채우기' },
  wowGround: { d: 1, l: 'WOW 접지 값' },
  debounce: { d: 1, l: '상태 변화 유지시간(초)' },
  rollGs: { d: 30, l: 'GS 기준값(km/h)' },
  toRef: { d: 'radalt', e: ['radalt', 'alt'], l: '이륙완료 높이 기준' },
  toHeight: { d: 15, l: '이륙완료 높이(m)' },
  ldHeight: { d: 15, l: '착륙 접근 기준 높이(m)' },
  stopGs: { d: 30, l: '착륙활주 끝 GS(km/h)' },
  sinkWin: { d: 1, l: '접지 강하율 구간(초)', vd: 1 },
  sinkCaution: { d: 1.83, l: '강하율 주의(m/s)', vd: 1 },
  sinkWarn: { d: 3.05, l: '강하율 경고(m/s)', vd: 1 },
  nzHard: { d: 1.7, l: '하드랜딩 의심 nz(g)', vd: 1 },
  fullStopGs: { d: 5, l: '완전 정지 GS(km/h)' },
  winBefore: { d: 15 },
  winAfter: { d: 15 },
  rollRef: { d: 'brake', e: ['brake', 'mode', 'gs'], l: '지상활주 시작 기준' },
  brakeRel: { d: 1, l: '브레이크 해제 값' },
  gsAngle: { d: 3 },
  gsAim: { d: 300, vd: 1 },
  atoMode: { d: '', l: '자동이륙 방식 값' },
  tdRef: { d: 'mainAny', e: ['mainAny', 'mainBoth', 'any'], l: '접지 판정' },
  bounceWin: { d: 3, l: '바운스 확인 구간(초)' },
  wowGlitch: { d: 0.1, l: 'WOW 떨림 무시(초)' },
  bounceMinAir: { d: 0.1, l: '바운스 최소 공중시간(초)' },
  gsBridge: { d: 10, l: 'GS 공백 보간 최대(초)' },
  runways: { d: [] },
  cfgVer: { d: 9, view: 1 },
  icdScale: { d: false, l: 'ICD LSB·오프셋 적용' },
  maSettle: { d: 10, view: 1 },
  holdAlt: { d: 15, view: 1 },
  holdSpd: { d: 5, view: 1 },
  holdAng: { d: 5, view: 1 },
  tdBoxAlong: { d: 150, view: 1, vd: 1 },
  tdBoxCross: { d: 10, view: 1, vd: 1 },
  linkGap: { d: 1, view: 1 },
  gcsLat: { d: '', view: 1 },
  gcsLon: { d: '', view: 1 },
  mapBg: { d: 'on', e: ['on', 'off'], view: 1 },
  mapOpacity: { d: 1, view: 1 },
  rwyWidth: { d: 45, view: 1 },
  rwyAuto: { d: true, l: '활주로 추정 표시', view: 1 },
  legendPos: { d: 'tr', e: ['tr', 'tl', 'out'], l: '범례 위치', view: 1 },
  yZero: { d: true, view: 1 },
  airspaces: { d: [], view: 1 },
  tileUrl: { d: TILE_PRESETS[0][1], view: 1 },
  tileAttr: { d: '', view: 1 },
  // 합격 기준 (0 = 기준 없음, v0.33)
  accToRoll: { d: 0, l: '합격 기준: 이륙 지상활주 상한(m)', view: 1, live: 1, vd: 1 },
  accLdRoll: { d: 0, l: '합격 기준: 착륙 지상활주 상한(m)', view: 1, live: 1, vd: 1 },
  accCross: { d: 0, l: '합격 기준: 중심선 편차 상한(m)', view: 1, live: 1, vd: 1 },
  accBounce: { d: 0, l: '합격 기준: 허용 바운스(회)', view: 1, live: 1, vd: 1 },
  accXwind: { d: 0, l: '합격 기준: 측풍 상한(풍속 단위 설정)', view: 1, live: 1, vd: 1 },
  accRule: { d: 'guard', e: ['guard', 'simple'], l: '판정 규칙', view: 1, live: 1, vd: 1 },
  critSet: { d: 'usar', e: ['usar', 'faa'], view: 1, live: 1, vd: 1 },
  acEng: { d: 'single', e: ['single', 'multi'], view: 1, live: 1, vd: 1 },
  acMtow: { d: 0, view: 1, live: 1, vd: 1 },
  acMlw: { d: 0, view: 1, live: 1, vd: 1 },
  acWingS: { d: 0, view: 1, live: 1, vd: 1 },
  acVs0: { d: 0, view: 1, live: 1, vd: 1 },
  acVs1: { d: 0, view: 1, live: 1, vd: 1 },
  acVmc: { d: 0, view: 1, live: 1, vd: 1 },
  acVref: { d: 0, view: 1, live: 1, vd: 1 },
  acDh: { d: 0, view: 1, live: 1, vd: 1 },
  acBaseW: { d: 0, view: 1, live: 1, vd: 1 },
  acPay1: { d: 0, view: 1, live: 1, vd: 1 }, acPay2: { d: 0, view: 1, live: 1, vd: 1 }, acPay3: { d: 0, view: 1, live: 1, vd: 1 }, acPay4: { d: 0, view: 1, live: 1, vd: 1 },      // 0.91.0 임무장비 1~4 (kg, 비행마다 정해진 값)
  redRule: { d: '', n: 2000 },
  valAct: { d: 'drop', e: ['drop', 'mark'] },
  valOk: { d: '', n: 2000 },
  frzSec: { d: 5 },
  frzAct: { d: 'mark', e: ['mark', 'drop'] },
  raMax: { d: 610, r: [0, 10000] },
  wlCross: { d: 0, r: [0, 360] },                // 이착륙 바람 제한치 km/h (0.86.1, 예전 m/s 는 migrateCfg 가 × 3.6). 0.92.4: 입력 칸은 m/s (data-cfgx, 저장은 km/h 그대로)
  wlHead: { d: 0, r: [0, 360] },
  wlTail: { d: 0, r: [0, 360] },
  resIcd: { d: false },
  // 풍속 표시·입력 단위 (kmh · ms) · 기체 제원 속도가 km/h 인 설정 표시 (v0.43, 없으면 예전 kt 값 → km/h 로 바꿈)
  windUnit: { d: 'ms', e: ['ms', 'kmh'], vd: 1 },      // 0.92.6: 기본 m/s (이착륙 바람 그래프 · 제한치와 같게, 사용자 요청)
  acSpdKmh: { d: true, live: 1, vd: 1 },
  // 기수 방위 보정(자편각 °, 동 +) · 이착륙 자세 기준(°, 빈칸 = 없음) · 한계 초과 목록 (v0.42)
  hdgVar: { d: 0, live: 1, vd: 1 },
  loPitchMax: { d: '', live: 1, vd: 1 },
  loRollMax: { d: '', live: 1, vd: 1 },
  tdPitchMin: { d: '', live: 1, vd: 1 },
  tdPitchMax: { d: '', live: 1, vd: 1 },
  tdRollMax: { d: '', live: 1, vd: 1 },
  tdCrabMax: { d: '', live: 1, vd: 1 },
  excTable: { d: '', n: 4000, live: 1, vd: 1 },
  // 유효 비트 (무효 샘플 빼기/표시만, 유효 값 JSON) · 값 고정 (초, 0 = 끔; 표시만/빼기) (v0.41) · 기준 세트 · 기체 제원 (v0.38, 0 = 입력 안 함, 속도 km/h CAS — v0.43 부터)
  sinkUsar: { d: 2.13, view: 1, live: 1, vd: 1 },
  vrPitch: { d: 1, view: 1, live: 1, vd: 1 },
  apprWin: { d: 5, view: 1, live: 1, vd: 1 },
  // 대기속도 위치오차 교정 완료 (USAR 1323, v0.52) — 판정 근거 표시만
  asCal: { d: true, live: 1, vd: 1 },
  // 이륙 포기 · 복행 (U1490(e)(f) · U1492 · USAR 77, v0.52)
  rtoMode: { d: '' },
  rtoGs: { d: 60, r: [0, 10000] },
  accAsd: { d: 0, r: [0, 10000], live: 1, vd: 1 },
  gaMode: { d: '' },
  gaMaxH: { d: 60, r: [0, 10000] },
  gaClimb: { d: 30, r: [0, 10000] },
  gaGrad: { d: 3.3, r: [0, 10000], live: 1, vd: 1 },
  gaMinH: { d: 0, r: [0, 10000], live: 1, vd: 1 },
  // 착륙 퍼포이징 · 지상 루프 (USAR 75(c), v0.52)          // USAR 473(d) 설계 제한 강하속도(m/s, 7 ft/s) · 기수 들기 = 활주 피치 + °· 접근 속도 최소를 보는 시간(s)
  porpAmp: { d: 2, r: [0, 10000], live: 1, vd: 1 },
  porpCyc: { d: 2, r: [0, 10000], live: 1, vd: 1 },
  gloopRate: { d: 10, r: [0, 10000], live: 1, vd: 1 },
  gloopHdg: { d: 15, r: [0, 10000], live: 1, vd: 1 },
  // 바람 (AC 25-7D 9.5.2.3, v0.35): 풍속계 높이(m) · 기체 대기자료 센서의 지상 높이(m) · 돌풍 가운데 이동평균(s)
  windH: { d: 10, r: [WIND_HMIN, 300], l: '바람: 풍속계 높이(m)', vd: 1 },
  windAdsH: { d: 2, r: [0, 50], l: '바람: 기체 대기자료 센서 지상 높이(m)', vd: 1 },
  gustSec: { d: 3, r: [1, 30], l: '바람: 돌풍 가운데 이동평균(s)', vd: 1 },
  // 연료 소모 (v0.73, fuel.js): JP-8 15 °C 밀도 · 연료량 감소를 볼 때 앞뒤 중앙값 창 · 자동착륙 방식 값 · 연료량으로 본 밀도 쓰기
  fuelRho15: { d: 800, r: [700, 900], l: '연료: 15 °C 밀도(kg/m³)' },
  fuelGaugeWin: { d: 5, r: [0, 120], l: '연료: 연료량 중앙값 창(s)' },
  // 비행 성능 (v0.75, perf.js): 바꾸면 분석을 다시 돌리지 않고 바로 다시 계산
  cruVs: { d: 0.5, r: [0.05, 5], l: '성능: 순항 |상승률| 상한(m/s)', live: 1 },
  cruDv: { d: 5, r: [0.5, 50], l: '성능: 순항 TAS 폭(km/h)', live: 1 },
  cruDh: { d: 30, r: [1, 500], l: '성능: 순항 고도 폭(m)', live: 1 },
  cruMin: { d: 60, r: [5, 3600], l: '성능: 순항 최소 시간(s)', live: 1 },
  clbMin: { d: 1, r: [0.1, 20], l: '성능: 상승 · 하강 상승률 기준(m/s)', live: 1 },
  clbDur: { d: 30, r: [5, 3600], l: '성능: 상승 · 하강 최소 시간(s)', live: 1 },
  clbBin: { d: 150, r: [10, 2000], l: '성능: 상승률 고도 칸(m)', live: 1 },
  perfWref: { d: 0, r: [0, 1e6], l: '성능: 상승률 기준 중량(kg, 0 = 환산 안 함)', live: 1 },
  engBin: { d: 5, r: [0.1, 100], l: '성능: 엔진 스로틀 묶음 폭', live: 1 },
  // 0.94.0 명령 추종 허용 오차 (시간 그래프 오차 칸의 허용 띠 · 명령 추종 성능 표의 띠 폭) · 조종방식 전환 과도응답 (cmdresp.js)
  cmdTolAlt: { d: 15, r: [0, 1000], l: '명령 추종: 고도 허용 오차(m)', live: 1 },
  cmdTolSpd: { d: 5, r: [0, 200], l: '명령 추종: 속도 허용 오차(km/h)', live: 1 },
  cmdTolVs: { d: 1, r: [0, 50], l: '명령 추종: 수직속도 허용 오차(m/s)', live: 1 },
  cmdTolHdg: { d: 3, r: [0, 90], l: '명령 추종: 방위 허용 오차(°)', live: 1 },
  cmdTolAtt: { d: 1, r: [0, 45], l: '명령 추종: 피치 · 롤 허용 오차(°)', live: 1 },
  cmdTolThr: { d: 1, r: [0, 100], l: '명령 추종: 스로틀 허용 오차', live: 1 },
  cmdTolSurf: { d: 1, r: [0, 45], l: '명령 추종: 조종면 허용 오차(°)', live: 1 },
  mtWin: { d: 30, r: [5, 300], l: '조종방식 전환: 살펴볼 시간(s)', live: 1 },
  mtMin: { d: 2, r: [0, 60], l: '조종방식 전환: 이보다 짧게 바뀐 값은 무시(s)', live: 1 },
  mtNz: { d: 0, r: [0, 10], l: '조종방식 전환: 수직 가속도 변화 상한(g, 0 = 기준 없음)', live: 1 },
  mtPitch: { d: 0, r: [0, 90], l: '조종방식 전환: 피치 변화 상한(°, 0 = 기준 없음)', live: 1 },
  mtRoll: { d: 0, r: [0, 180], l: '조종방식 전환: 롤 변화 상한(°, 0 = 기준 없음)', live: 1 },
  aldMode: { d: '', l: '자동착륙 방식 값' },
  fuelRhoGauge: { d: false, l: '연료: 연료량으로 본 밀도 쓰기' },
  // 불확도: 센서 정확도(1σ) — 기체 센서 사양으로 바꿀 것
  uGs: { d: 0.36, l: 'GS 센서 정확도(km/h, 1σ)' },
  uHt: { d: 0.15, l: '높이 센서 정확도(m, 1σ)' },
  uPos: { d: 1.5, l: '위치 정확도(m, 1σ, HDOP 1 기준)' },
  // GNSS 품질 (v0.78.0, gnss.js): 위성 수가 적거나 HDOP 가 큰 구간 = 나쁨. 위치 불확도는 uPos × max(1, 그 구간 최대 HDOP)
  gnssMinSat: { d: 6, r: [3, 30], l: 'GNSS 최소 위성 수' },
  gnssMaxHdop: { d: 2, r: [0.5, 50], l: 'GNSS 최대 HDOP' },
  gnssMinDur: { d: 1, r: [0, 60], l: 'GNSS 나쁜 구간 최소 길이(s)' },
  // 시험 계획 대비 실적 (v0.79.0, plan.js): 계획 CSV 글 · 시험점마다 비우면 쓰는 허용 · 최소 시간 · 속도 신호
  testPlan: { d: '', n: 20000, l: '시험 계획 (CSV)' },
  planAltTol: { d: 30, r: [0.1, 5000], l: '시험 계획: 고도 허용(± m)' },
  planSpdTol: { d: 5, r: [0.1, 500], l: '시험 계획: 속도 허용(± km/h)' },
  planMinDur: { d: 10, r: [0, 3600], l: '시험 계획: 최소 유지 시간(s)' },
  planSpd: { d: 'auto', e: ['auto', 'eas', 'cas', 'tas'], l: '시험 계획: 속도 신호' },
  valUtime: { d: 0.05 },
  valUdist: { d: 5 },
  valUsink: { d: 0.1 },
  valUdur: { d: 0.1 },
  // 이름표 (줄마다 "값 이름") · 내보내는 그림 글자 크기(pt)
  modeTable: { d: '0x10 점검\n0x20 노브\n0x30 점항법\n0x40 카메라 유도\n0x50 활주이동\n0x51 고속활주\n0x52 자동이륙\n0x53 자동착륙\n0x54 복행\n0x55 자동임무\n0x56 자동귀환\n0x57 활주중지\n0x58 이륙중지\n0x59 비행종료\n0x60 지상대기', l: '비행조종방식 이름표', view: 1 },
  // 검증: 기존 방법 값의 불확도(95 %) 기본
  sysTable: { d: '000 대기\n001 지상\n010 이륙\n011 임무\n100 착륙', l: '체계모드 이름표', view: 1 },
  figPt: { d: 9, r: [6, 40], l: '그림 글자 크기(pt)', view: 1 },
};
const DEF_CFG = Object.fromEntries(Object.entries(CFG_SPEC).map(([k, s]) => [k, s.d]));
const CFG_ENUM = Object.fromEntries(Object.entries(CFG_SPEC).filter(([, s]) => s.e).map(([k, s]) => [k, s.e]));
const CFG_LABEL = Object.fromEntries(Object.entries(CFG_SPEC).filter(([, s]) => s.l).map(([k, s]) => [k, s.l]));
const CMP_SKIP = [...Object.keys(CFG_SPEC).filter(k => CFG_SPEC[k].view), 'theme', 'maKeys'];     // 모드 분석 · 분산 · 끊김 화면 설정 (기록 결과에 안 들어감)
const WIND_LIM = Object.fromEntries(['windH', 'windAdsH', 'gustSec'].map(k => [k, CFG_SPEC[k].r]));
const cfgLive = k => !!(CFG_SPEC[k] && CFG_SPEC[k].live);     // 합격 기준 · 기준 세트 · 기체 제원 · 자세 · 한계 초과: 분석을 다시 돌리지 않음
const cfgVd = k => !!(CFG_SPEC[k] && CFG_SPEC[k].vd);
const OLD_MODE_TABLE = String(DEF_CFG.modeTable).replace('0x10 점검\n', '');
/* 설정 정리: 저장된 값·가져온 프로파일·분석 기록의 설정을 그대로 믿지 않음
 * (숫자 칸에 글자가 오면 계산이 '글자 이어붙이기'가 되고, 이름에 HTML 이 있으면 화면에 들어감) */
function cleanCfg(c0) {
  const c = Object.assign({}, DEF_CFG, c0 && typeof c0 === 'object' ? c0 : {});
  const name = v => String(v ?? '').replace(/[<>"&]/g, '').slice(0, 60), numTxt = v => String(v ?? '').replace(/[^0-9.+\-eE]/g, '').slice(0, 30);
  const num = (v, d) => { const x = typeof v === 'string' && v.trim() === '' ? NaN : +v; return isFinite(x) ? x : d; };
  for (const [k, d] of Object.entries(DEF_CFG)) {
    if (typeof d === 'number') c[k] = num(c[k], d);
    else if (typeof d === 'boolean') c[k] = !!c[k];
    else if (typeof d === 'string') c[k] = String(c[k] ?? d).slice(0, CFG_SPEC[k].n || 500);
  }
  for (const [k, list] of Object.entries(CFG_ENUM)) if (!list.includes(c[k])) c[k] = DEF_CFG[k];
  for (const k of ['atoMode', 'aldMode', 'rtoMode', 'gaMode']) { const am = String(c[k] ?? '').trim();      // 0x52 처럼 16진으로 넣어도 됨
    c[k] = am === '' ? '' : /^0x[0-9a-f]+$/i.test(am) ? String(parseInt(am, 16)) : String(num(am, '')).slice(0, 12); }
  for (const [k, s] of Object.entries(CFG_SPEC)) if (s.r) c[k] = Math.min(s.r[1], Math.max(s.r[0], c[k]));     // 범위 (표의 r: 이륙 포기 · 복행 · 그림 글자 · 레이더 고도 상한 · 바람 제한치 · 바람 높이)
  for (const k of ['loPitchMax', 'loRollMax', 'tdPitchMin', 'tdPitchMax', 'tdRollMax', 'tdCrabMax']) c[k] = numTxt(c[k]);
  c.hdgVar = 0;                                   // 기수 방위는 진북 기준 (v0.44.1 칸 숨김, v0.44.3 예전 값도 0)
  if (c0 && typeof c0 === 'object' && c0.acSpdKmh === undefined)        // v0.42 이전 설정: 기체 제원 속도가 kt → km/h
    for (const k of ['acVs0', 'acVs1', 'acVmc', 'acVref']) if (c[k] > 0) c[k] = +(c[k] * 1.852).toFixed(1);
  c.acSpdKmh = true;
  for (const k of ['modeTable', 'sysTable', 'testPlan']) c[k] = c[k].replace(/[<>&"]/g, '');
  if (!/^https?:\/\/[^\s"<>]+$/.test(c.tileUrl)) c.tileUrl = /^\s*$/.test(c.tileUrl) ? '' : DEF_CFG.tileUrl;
  c.tileAttr = name(c.tileAttr).slice(0, 200);
  c.gcsLat = numTxt(c.gcsLat); c.gcsLon = numTxt(c.gcsLon);
  if (c.maKeys !== undefined) c.maKeys = (Array.isArray(c.maKeys) ? c.maKeys : []).map(String).filter(k => /^[\w:.가-힣-]{1,80}$/.test(k)).slice(0, 30);
  c.runways = (Array.isArray(c.runways) ? c.runways : []).filter(r => r && typeof r === 'object').slice(0, 50)
    .map(r => ({ name: name(r.name), lat1: numTxt(r.lat1), lon1: numTxt(r.lon1), lat2: numTxt(r.lat2), lon2: numTxt(r.lon2), n1: name(r.n1), n2: name(r.n2), elev: numTxt(r.elev), width: numTxt(r.width) }));     // v0.74.1: 폭(v0.64)이 빠져 다시 열면 사라지던 것 고침
  c.airspaces = (Array.isArray(c.airspaces) ? c.airspaces : []).map(cleanAirspace).filter(Boolean);
  if (c.formulas !== undefined) c.formulas = (Array.isArray(c.formulas) ? c.formulas : []).filter(x => x && typeof x === 'object').slice(0, 200)
    .map(x => ({ name: String(x.name ?? '').replace(/[^\w가-힣]/g, '_').slice(0, 40), unit: name(x.unit).slice(0, 20), expr: String(x.expr ?? '').slice(0, 1000), on: x.on !== false }));
  if (c.corr !== undefined) c.corr = Object.fromEntries(Object.entries(c.corr && typeof c.corr === 'object' ? c.corr : {}).map(([k, v]) => [k, v === '' ? '' : num(v, '')]));
  if (c.steady !== undefined) { const t = c.steady && typeof c.steady === 'object' ? c.steady : {};
    c.steady = { crit: (Array.isArray(t.crit) ? t.crit : []).map(x => ({ k: String(x && x.k || ''), tol: num(x && x.tol, 0), on: !!(x && x.on) })), minDur: num(t.minDur, 10), air: t.air !== false, sameMode: !!t.sameMode,
      out: (Array.isArray(t.out) ? t.out : []).map(String) }; }
  if (c.trackPairs !== undefined) c.trackPairs = (Array.isArray(c.trackPairs) ? c.trackPairs : []).filter(x => x && typeof x === 'object')
    .map(x => ({ cmd: String(x.cmd || ''), act: String(x.act || ''), band: num(x.band, 0), stepMin: x.stepMin === '' || x.stepMin === undefined ? '' : num(x.stepMin, ''), wrap: !!x.wrap, air: x.air !== false, mode: x.mode === '' || x.mode === undefined ? '' : String(num(x.mode, '')) }));
  return c;
}


/* 예전 설정 고치기: 저장된 cfgVer 이 없으면 0 으로 보고 단계마다 한 번만. 시작할 때와 설정 묶음을 불러올 때 같이 씀 */
function migrateCfg(c) {
  c = Object.assign({}, c && typeof c === 'object' ? c : {});
  const v = +c.cfgVer || 0;
  if (v < 2) c.tReverse = true;
  if (v < 3 && c.gridHz === 10) c.gridHz = 0;
  if (v < 4) { if (c.rwy1Lat && !(Array.isArray(c.runways) && c.runways.length)) c.runways = [{ name: '', lat1: c.rwy1Lat, lon1: c.rwy1Lon, lat2: c.rwy2Lat, lon2: c.rwy2Lon, n1: c.rwy1Name || '', n2: c.rwy2Name || '' }];
    for (const k of ['rwy1Lat', 'rwy1Lon', 'rwy2Lat', 'rwy2Lon', 'rwy1Name', 'rwy2Name']) delete c[k]; }
  if (v < 5 && typeof c.modeTable === 'string') {
    if (c.modeTable === OLD_MODE_TABLE) c.modeTable = DEF_CFG.modeTable;      // 0.21.0 기본표 → 0x10 점검 추가
    else if (!/^\s*(0x0*10|16)[\s=:,]/im.test(c.modeTable)) c.modeTable = '0x10 점검\n' + c.modeTable;   // 직접 고친 표에도 한 번 넣음 (그 뒤 지우면 그대로)
  }
  if (v < 6 && +c.sinkWin === 2) c.sinkWin = 1;                         // 0.31.0: 접지 강하율 구간 2 s → 1 s (접지 직전 1 s 평균)
  if (v < 7 && Array.isArray(c.runways)) c.runways = dropRetiredRunways(c.runways).list;      // 0.84.1: 내장 논산 11R 뺌 (사용자: 11L 만 씀)
  if (v < 8) for (const k of ['wlCross', 'wlHead', 'wlTail']) if (+c[k] > 0) c[k] = +(c[k] * 3.6).toFixed(1);      // 0.86.1: 바람 제한치 m/s → km/h (사용자 요청)
  if (v < 9 && c.windUnit !== 'ms') {      // 0.92.6: 풍속 단위 기본 km/h → m/s (사용자 요청). 측풍 상한은 같은 세기로 ÷ 3.6 (한 번만)
    if (+c.accXwind > 0) c.accXwind = +(c.accXwind / 3.6).toFixed(4);
    c.windUnit = 'ms';
  }
  c.cfgVer = DEF_CFG.cfgVer;
  return c;
}
