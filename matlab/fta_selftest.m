function ok = fta_selftest()
%FTA_SELFTEST  MATLAB 패키지 자체 시험. 회사 PC 에서 처음 한 번 실행해 보세요.
%
%   ok = fta_selftest()
%
%   1) 손으로 답을 아는 계산 (GS 적분·공백 잇기·판정 규칙)
%   2) 예제 기록(examples/sample_*)을 읽어 재계산 → Python 독립 구현 값(sample_expected.json)과 같음
%   3) HTML 결과와 허용 범위 안 (fta_compare)
%   4) 일괄 처리·그림이 오류 없이 돎
%   5) 창 프로그램   6) 파일 없이 받은 자료(HTML 'MATLAB 으로 바로 보내기' 꼴) 풀기
%   7) 그래프 (fta_draw_graph · fta_plot · fta_frame · 창의 [그래프] 탭), 바람 AC 25-7D 구간 평균 · 돌풍 (fta_acwind)
%   8) v0.50 이착륙 그림 (EOR ± 216 m · RALT · AGL · 바람 km/h · 제한선), v0.51 ESICD 정리 (fta_esicd) · 기체 프로필 (fta_profile)
%   2b) Part 2 (USAR) 기준 속도 · 판정 다시 계산 (fta_usar_limits · fta_usar, 예제 usar_record.json)
here = fileparts(mfilename('fullpath'));
ex = fullfile(here, 'examples');
n = 0; bad = 0;

% --- 1) 손 계산 -------------------------------------------------------------
dt = 0.1; gs = 10 * ones(101, 1);                       % 10 m/s 로 10 s → 100 m
check('GS 적분: 10 m/s × 10 s = 100 m', fta_gs_distance(gs, dt, 1, 101, 0), 100, 1e-9);
g2 = gs; g2(40:44) = NaN;                               % 0.5 s 공백, 잇기 1 s → 그대로 100 m
check('공백 0.5 s 를 잇기 1 s 로 이음 → 100 m', fta_gs_distance(g2, dt, 1, 101, 1), 100, 1e-9);
[d3, lost] = fta_gs_distance(g2, dt, 1, 101, 0.2);      % 잇기 0.2 s → 공백 0.6 s 구간 빠짐
check('공백이 잇기보다 길면 그 구간은 0 → 94 m', d3, 94, 1e-9);
check('이어 주지 못한 시간 0.5 s', lost, 0.5, 1e-9);
g4 = (0:100)' * 0.1;                                    % 0 → 10 m/s 등가속, 10 s → 50 m
check('등가속 0→10 m/s, 10 s → 50 m (사다리꼴 정확)', fta_gs_distance(g4, dt, 1, 101, 0), 50, 1e-9);
check('값 없음 → NaN', fta_gs_distance(NaN(10, 1), dt, 1, 10, 0), NaN, 0);
same('판정: 380 ± 4 ≤ 400 → 적합', fta_verdict_upper(380, 4, 400, 'guard'), '적합');
same('판정: 398 ± 4 걸침 → 판정 보류', fta_verdict_upper(398, 4, 400, 'guard'), '판정 보류');
same('판정: 405 ± 4 > 400 → 부적합', fta_verdict_upper(405, 4, 400, 'guard'), '부적합');
same('판정: 측정값만 비교 398 ≤ 400 → 적합', fta_verdict_upper(398, 4, 400, 'simple'), '적합');
same('판정: 기준 0 → 기준 없음', fta_verdict_upper(398, 4, 0, 'guard'), '기준 없음');
[x, u] = fta_si(struct('v', struct('a', 36), 'unit', struct('a', 'km/h')), 'a');
check('단위: 36 km/h = 10 m/s', x, 10, 1e-12); same('단위 이름 m/s', u, 'm/s');

% --- 2) 예제 읽기 · 재계산 ---------------------------------------------------
D = fta_read(fullfile(ex, 'sample_record.json'), 'auto');
same('예제: 시험 번호 읽음 (한글 포함 UTF-8)', D.testInfo.no, 'FT-SAMPLE-01');
same('예제: 기체 이름 한글', D.testInfo.ac, '시제 1호기');
check('예제: 이륙 1 · 착륙 1', [numel(D.takeoffs), numel(D.landings)], [1 1], 0);
check('예제: 공통 시간축 50 Hz', D.grid.hz, 50, 0);
check('예제: 공통 시간축 행 수 = 기록', D.grid.N, D.gridInfo.points, 0);
check('예제: 행 번호(1부터) 의 시각 = 기록 시각', D.grid.t(D.takeoffs(1).rollStart.i), D.takeoffs(1).rollStart.t, 0.011);
C = fta_recompute(D);
X = jsondecode(fta_readtext(fullfile(ex, 'sample_expected.json')));
check('재계산 = Python: 이륙 지상활주', C.takeoffs(1).rollGS, X.takeoffs(1).rollGS, 1e-6);
check('재계산 = Python: 이륙 완료까지', C.takeoffs(1).totalGS, X.takeoffs(1).totalGS, 1e-6);
check('재계산 = Python: 이륙 시간', C.takeoffs(1).rollTime, X.takeoffs(1).rollTime, 1e-9);
check('재계산 = Python: 착륙 지상활주', C.landings(1).rollGS, X.landings(1).rollGS, 1e-6);
check('재계산 = Python: 접지 강하율', C.landings(1).sink, X.landings(1).sink, 1e-9);
same('재계산 = Python: 이륙 판정', C.takeoffs(1).verdict, X.takeoffs(1).verdict);
same('재계산 = Python: 강하율 판정', C.landings(1).sinkVerdict, X.landings(1).sinkVerdict);
same('재계산 = Python: 착륙 활주 판정', C.landings(1).rollVerdict, X.landings(1).rollVerdict);

% 예전 기록(행 번호·열 이름표 없음)도 시각·열 이름으로 읽음
old = regexprep(fta_readtext(fullfile(ex, 'sample_record.json')), '"i": \d+,', '');
old = regexprep(old, '"columns": \{[^}]*\}', '"columns": null');
tmp0 = tempname; mkdir(tmp0);
fid = fopen(fullfile(tmp0, 'old_record.json'), 'w', 'n', 'UTF-8'); fprintf(fid, '%s', old); fclose(fid);
Do = fta_read(fullfile(tmp0, 'old_record.json'), fullfile(ex, 'sample_grid.csv'));
check('예전 기록: 행 번호를 시각으로 찾음', [Do.takeoffs(1).liftoff.i, Do.landings(1).touchdown.i], [D.takeoffs(1).liftoff.i, D.landings(1).touchdown.i], 1);
Co = fta_recompute(Do);
check('예전 기록: 열 이름으로 GS·레이더 고도 찾아 같은 결과', [Co.takeoffs(1).rollGS, Co.landings(1).sink], [C.takeoffs(1).rollGS, C.landings(1).sink], 0.5);
try, rmdir(tmp0, 's'); catch, end %#ok<NOCOM>

% --- 2a) 설정 기본값 = HTML (v0.60: fta_defaults.json = cfg.js DEF_CFG, private/cfgv) ---------------
check('설정 읽기: 글자 숫자 ''5'' → 5 · 없으면 HTML 기본값 gsBridge 10 · 숫자 아닌 값은 기본값', [cfgv(struct('gsBridge', '5'), 'gsBridge') cfgv(struct(), 'gsBridge') cfgv(struct('gsBridge', 'x'), 'gsBridge') cfgv(struct('gsBridge', 1), 'gsBridge', 3)], [5 10 10 1], 0);
same('설정 읽기: 글자 설정 accRule 기본값 guard', cfgv(struct('accRule', 3), 'accRule'), 'guard');
Dn = D; Dn.cfg = rmfield(D.cfg, 'gsBridge'); Cn = fta_recompute(Dn);
check('기록에 gsBridge 가 없어도 HTML 기본값(10 s)으로 같은 결과 (예전엔 0 s 로 계산)', [Cn.takeoffs(1).rollGS Cn.landings(1).rollGS], [C.takeoffs(1).rollGS C.landings(1).rollGS], 1e-9);

% --- 2b) Part 2 (USAR) 기준 속도 · 판정 (v0.38) ----------------------------------
Ls = fta_usar_limits(struct('engines', 'single', 'VS0', 55, 'VS1', 60, 'VMC', 0));
check('USAR 단발 VS1 60: VR ≥ 60 · V15m ≥ 72 · VREF ≥ 1.3×55 = 71.5 · 측풍 0.2×55 = 11', [Ls.vr Ls.v15 Ls.vref Ls.xw], [60 72 71.5 11], 1e-9);
Lm = fta_usar_limits(struct('engines', 'multi', 'VS0', 55, 'VS1', 60, 'VMC', 70));
check('USAR 다발 VMC 70: VR ≥ max(73.5, 66) · V15m ≥ max(77, 72) · VREF ≥ max(70, 71.5)', [Lm.vr Lm.v15 Lm.vref], [73.5 77 71.5], 1e-9);
check('USAR 다발 VMC 없음 → VR·V15m 기준 없음(NaN)', isnan([fta_usar_limits(struct('engines', 'multi', 'VS1', 60)).vr fta_usar_limits(struct('engines', 'multi', 'VS1', 60)).v15]), [1 1], 0);
[su, Tu] = fta_usar(fullfile(ex, 'usar_record.json'), true);
check('USAR 예제 기록: HTML 판정 11개를 MATLAB 으로 다시 계산해 모두 같음', [su size(Tu, 1)], [1 11], 0);
same('USAR 예제: 다발 VR 71.92 < 73.5 → 부적합', Tu{strcmp(Tu(:, 2), 'USAR 51(a) VR'), 6}, '부적합');
same('USAR 예제: 강하율 3 m/s > 7 ft/s → 부적합', Tu{strcmp(Tu(:, 2), 'USAR 473(d) 강하율'), 6}, '부적합');
Rb = jsondecode(fta_readtext(fullfile(ex, 'usar_record.json'))); Rb.criteria.aircraft.VMC = 60;   % 기체 제원을 바꾸면 기록 판정과 달라짐을 잡아냄
check('USAR: 기체 제원이 기록과 다르면 다름을 찾음', fta_usar(Rb, true), 0, 0);
[sw, Tw] = fta_usar(fullfile(ex, 'weight_record.json'), true);
iw = find(strcmp(Tw(:, 2), 'USAR 25 이륙 중량')); il = find(strcmp(Tw(:, 2), 'USAR 473(b) 착륙 중량'));
check('중량: 1000 + 연료 99.4×2 + 50 + 제빙액 19.7 = 1268.5 · 접지 1260, HTML 판정과 같음', [sw Tw{iw, 3} Tw{il, 3}], [1 1268.5 1260], 1e-6);
same('중량: 이륙 1268.5 > 최대이륙중량 1250 → 부적합', Tw{iw, 6}, '부적합');
same('중량: 착륙 1260 > 설계착륙중량 1255 → 주의', Tw{il, 6}, '주의');
Rp = jsondecode(fta_readtext(fullfile(ex, 'weight_record.json'))); Rp.criteria.aircraft.payload = [20; 0; 7.5; 5];      % 0.91.0 임무장비 1~4 (옛 기록에는 없음 = 0)
[sp, Tp] = fta_usar(Rp, true);
check('0.91.0 중량: 임무장비 20 + 7.5 + 5 를 더함 (이륙 1268.5 + 32.5 = 1301, 착륙 1260 + 32.5 = 1292.5)', [Tp{iw, 3} Tp{il, 3}], [1301 1292.5], 1e-6);
% --- 0.91.1: MATLAB 에서 임무장비 1~4 입력 (fta_weight · fta_app '임무장비…')
Dw = fta_read(fullfile(ex, 'weight_record.json'));
W0 = fta_weight(Dw, 'Quiet', true);
check('0.91.1 fta_weight: 임무장비 없음 = HTML 기록 값 (이륙 1268.5 · 착륙 1260)', [W0.w], [1268.5 1260], 1e-6);
[W1, Dw1] = fta_weight(Dw, 'Payload', [20 0 7.5 5], 'Quiet', true);
check('0.91.1 fta_weight: 임무장비 20 · 0 · 7.5 · 5 → 1301 · 1292.5 kg, 임무장비 합 32.5', [W1.w W1(1).payloadSum], [1301 1292.5 32.5], 1e-6);
same('0.91.1 fta_weight: 판정 (이륙 1301 > 1250 부적합 · 착륙 1292.5 > 1255 주의)', strjoin({W1.verdict}, ','), '부적합,주의');
check('0.91.1 fta_weight: D 에 저장 (설정 acPay1~4 · 기록 기체 제원 payload)', [Dw1.cfg.acPay1 Dw1.cfg.acPay2 Dw1.cfg.acPay3 Dw1.cfg.acPay4 reshape(Dw1.record.criteria.aircraft.payload, 1, [])], [20 0 7.5 5 20 0 7.5 5], 0);
W2 = fta_weight(Dw1, 'Quiet', true); [~, Tq] = fta_usar(Dw1, true);
check('0.91.1 fta_weight: 다시 부르면 저장한 임무장비 · fta_usar 와 같은 값', [W2.w Tq{strcmp(Tq(:, 2), 'USAR 25 이륙 중량'), 3}], [1301 1292.5 1301], 1e-6);
try, fta_weight(Dw, 'Payload', [1 2 3], 'Quiet', true); eb = ''; catch err, eb = err.message; end
same('0.91.1 fta_weight: 임무장비는 4개 (아니면 알림)', iff(isempty(strfind(eb, '4개')), eb, '4개'), '4개');
% --- 0.92.0: 조종사가 넣은 임무장비 무게가 자료 열(pay1~4)로 기록의 중량 항목에 있으면 그 칸은 설정 값을 빼고 자료 값만 (두 번 더하지 않음)
Rq = Dw1.record;
for f = {'takeoffs', 'landings'}
  L = Rq.results.(f{1});
  if iscell(L), for j = 1:numel(L), L{j}.speeds.weight.parts.pay1 = 30; end, else, for j = 1:numel(L), L(j).speeds.weight.parts.pay1 = 30; end, end
  Rq.results.(f{1}) = L;
end
Dw3 = Dw1; Dw3.record = Rq; W3 = fta_weight(Dw3, 'Quiet', true); [~, Tq3] = fta_usar(Rq, true);
check('0.92.0 임무장비 자료 열 1번 30 kg: 설정 1번 20 대신 → 1268.5 + 12.5 + 30 = 1311 · 착륙 1302.5, 설정 합 12.5, fta_usar 같음', ...
  [W3.w W3(1).payloadSum Tq3{strcmp(Tq3(:, 2), 'USAR 25 이륙 중량'), 3}], [1311 1302.5 12.5 1311], 1e-6);
Fp = fueltanks({'fuel_l', 'fuel_r', 'pay3', 'pay1'});
same('0.92.0 fueltanks: 중량 항목에 임무장비 자료 열 (번호 차례)', strjoin(Fp.names, ','), '연료 좌,연료 우,임무장비 1 (자료),임무장비 3 (자료)');
check('0.92.5 payuse: 임무장비 규칙 한 곳 (자료 열 칸 0 · 음수 · NaN 0 · 옛 기록 빈 값 · 논리값)', [payuse([45 -1 NaN 8], struct('pay1', 50)), sum(payuse([], struct('pay2', 1))), payuse([10 20 30 40], [false true false true]), payuse([10 20 30 40], [])], [0 0 0 8, 0, 10 0 30 0, 10 20 30 40], 0);

% --- 3) HTML 과 비교 --------------------------------------------------------
[okc, T] = fta_compare(D, C, 'Quiet', true);
if istable_(T), np = height(T); else, np = numel(T); end
check(sprintf('HTML 결과와 허용 범위 안 (%d 항목)', np), double(okc), 1, 0);

% --- 3b) 강하율 기준 = 기준 세트 (v0.38~) · 이중 계통 기록 (v0.40) -----------------
check('강하율 기준: 기준 세트 없음(≤v0.37) 3.05 · faa 3.05 · usar 2.13', [fta_sink_limit(struct('sinkWarn', 3.05)) fta_sink_limit(struct('critSet', 'faa', 'sinkWarn', 3.05, 'sinkUsar', 2.13)) fta_sink_limit(struct('critSet', 'usar', 'sinkWarn', 3.05, 'sinkUsar', 2.13))], [3.05 3.05 2.13], 1e-9);
Dr = fta_read(fullfile(ex, 'red_record.json'), 'auto'); Cr2 = fta_recompute(Dr);
okr = fta_compare(Dr, Cr2, 'Quiet', true);
check('이중 계통 기록(v0.40, Part 2): HTML 결과와 허용 범위 안 (강하율 판정 포함)', double(okr), 1, 0);
G2 = Dr.grid; tr = G2.t - G2.t(1);
check('이중 계통: 합친 EAS 150 s = #1 144 · 250 s = #2 147, 원본 #1·#2 열 따로', [interp1(tr, G2.v.eas, 150) interp1(tr, G2.v.eas, 250) isfield(G2.v, 'c1_eas') isfield(G2.v, 'c2_eas')], [144 147 1 1], 0.05);

% --- 3c) v0.44 기록: 속도 km/h · 풍속 단위 m/s · 레이더 고도 원시 카운트 × 분해능 0.25 (공통 시간축 CSV 는 이미 곱한 값) ----
D4 = fta_read(fullfile(ex, 'v44_record.json'), 'auto'); C4 = fta_recompute(D4);
check('v0.44 기록: HTML 결과와 허용 범위 안', double(fta_compare(D4, C4, 'Quiet', true)), 1, 0);
check('v0.44 기록: MATLAB 속도(fta_speeds) = HTML: VR 133.2 · VLOF 144 · V15m 144 km/h', [C4.takeoffs(1).vr C4.takeoffs(1).vlof C4.takeoffs(1).v15], [133.2 144 144], 0.5);
% 손 계산 VR (v0.60, fta_speeds): CAS = 10·t m/s, 피치 0° → 10 s 부터 2 °/s, 이륙 15 s
%   앞쪽 절반(0~7.5 s) 피치 중앙값 0 + vrPitch 1° = 1° 를 넘는 점 = 10.5 s (행 사이 보간) → VR = 105 m/s = 378 km/h
th = (0:0.1:20)'; Gh = struct('N', numel(th), 'dt', 0.1, 't', th, 'hz', 10);
Gh.v = struct('cas', th * 36, 'gs', th * 36, 'pitch', max(0, 2 * (th - 10))); Gh.unit = struct('cas', 'km/h', 'gs', 'km/h', 'pitch', 'deg');
pt = @(i) struct('i', i, 't', th(i)); eh = struct('k', 1, 'rollStart', pt(1), 'liftoff', pt(151), 'complete', pt(171));
Dh = struct('grid', Gh, 'cfg', struct(), 'takeoffs', eh, 'landings', struct([]));
Sh = fta_speeds(Dh, 'to', 1);
check('손 계산 VR: 10.5 s · 378 km/h · 기준 피치 1° · VLOF 540 · V15m 612 km/h', [Sh.tR Sh.vr Sh.thr Sh.vlof Sh.v15], [10.5 378 1 540 612], 1e-6);
Dh.grid.v.pitch = min(Dh.grid.v.pitch, 0.5); Sh2 = fta_speeds(Dh, 'to', 1);
check('피치가 이륙 순간에도 기준(중앙값 + 1°)을 안 넘으면 VR 없음 (HTML 과 같음)', double(isnan(Sh2.vr)), 1, 0);
% --- v0.63 활주로 (내장 논산 · 포천 · HTML 에서 온 활주로) -----------------------------
Rb = fta_runways();
same('내장 활주로 = HTML 논산 · 포천 (이름)', strjoin({Rb.label}, '|'), '포천 G-217 04/22|논산 G-536 11L/29R');
check('내장 활주로 길이 · 방위 = HTML 단위 시험 값 (1082 · 1199 m, 35 · 103°, 0.84.1 논산 11R 뺌)', [round([Rb.len]) round([Rb.hdg])], [1082 1199 35 103], 0);
Dr = D; Dr.cfg.runways = struct('name', '포천 G-217', 'lat1', '37.8627', 'lon1', '127.1710', 'lat2', '37.8705', 'lon2', '127.1780', 'n1', '04', 'n2', '22', 'elev', '125');
[Hr, Tr] = fta_runways(Dr);
check('HTML 에서 고친 활주로(1번 끝 위도 +0.0002°)를 꺼내 내장과 비교: 1번 끝 22.3 m · 2번 끝 0 m · 중앙 고도 125', [numel(Hr) Tr.d1 Tr.d2 Hr.elev], [1 22.26 0 125], 0.05);
same('HTML 활주로 출처 · 맞춘 내장 활주로', [Hr.src ' ' Tr.builtin], 'HTML 포천 G-217 04/22');
Da = fta_runways(Dr, 'add'); La = fta_runways(Da);
same('기록에 없는 내장 활주로만 더함 (기록 값이 먼저)', sprintf('%d %s %.4f', numel(La), La(1).src, La(1).lat1), sprintf('%d HTML 37.8627', numel(Rb)));   % 0.84.2: 개수는 내장 활주로 수
same('분석 기록 파일에서 바로 (예제: 샘플 활주로)', strjoin({fta_runways(fullfile(ex, 'sample_record.json')).label}, '|'), '샘플 03/21');

% --- v0.60 M3 · M5 · M6 ----------------------------------------------------------------
K = jsondecode(fta_readtext(fullfile(here, 'fta_contract.json'))); Kt = fta_readtext(fullfile(here, 'fta_contract.json')); miss = {};
for f = {'sample_record.json', 'v44_record.json', 'usar_record.json', 'weight_record.json', 'red_record.json'}     % v0.69: 경로 · 생긴 버전 (재귀)
  Rw = jsondecode(fta_readtext(fullfile(ex, f{1})));
  miss = [miss, strcat(f{1}, ':', contract_missing(Rw, Kt))]; %#ok<AGROW>
end
same('M3 · v0.69 예제 기록 5개에 그 버전까지 생긴 fta_contract.json 경로가 모두 있음 (안쪽 칸까지)', strjoin(miss, ' '), '');
Rw = jsondecode(fta_readtext(fullfile(ex, 'v44_record.json'))); Rw.appVersion = '0.69.0';
same('v0.69 같은 기록을 0.69.0 이라 하면 그 뒤 생긴 칸만 빠짐 (missing · takeoffInfo · plotRange)', strjoin(sort(contract_missing(Rw, Kt)), ' '), ...
  'missing results.landings[].plotRange results.takeoffs[].plotRange results.takeoffs[].takeoffInfo');
Rw.results.takeoffs(1).plotRange = struct('from', 'a', 'to', 'b', 'i0', 1, 'i1', 2, 't0', 0, 't1', 1, 'runway', []);
same('v0.69 plotRange.runway = null 이면 그 아래는 안 봄 · 다른 칸은 그대로 빠짐', strjoin(sort(contract_missing(Rw, Kt)), ' '), ...
  'missing results.landings[].plotRange results.takeoffs[].takeoffInfo');
Rw = jsondecode(fta_readtext(fullfile(ex, 'sample_record.json')));
same('v0.65 예제 기록 이착륙마다 plotRange 6칸', strjoin([setdiff({'from'; 'to'; 'i0'; 'i1'; 't0'; 't1'}, fieldnames(Rw.results.takeoffs(1).plotRange))', setdiff({'from'; 'to'; 'i0'; 'i1'; 't0'; 't1'}, fieldnames(Rw.results.landings(1).plotRange))'], ' '), '');
Rm = jsondecode(fta_readtext(fullfile(ex, 'sample_record.json'))); Rm.missing = struct('field', {'results.takeoffs[0].wind'}, 'error', {'x is undefined'});
fm = [tempname() '_record.json']; fid = fopen(fm, 'w'); fwrite(fid, jsonencode(Rm)); fclose(fid); lastwarn('');
Dm = fta_read(fm, ''); [wm, wid] = lastwarn(); delete(fm);
same('v0.69 기록 missing 이 있으면 fta_read 가 경고 fta:missing (칸 이름과 오류)', sprintf('%s %d %d', wid, ~isempty(strfind(wm, 'results.takeoffs[0].wind (x is undefined)')), numel(Dm.takeoffs)), 'fta:missing 1 1');
[s5, R5] = fta_usar2(fullfile(ex, 'usar2_case.json'), fullfile(ex, 'usar2_grid.csv'), true);
check('M5 v0.52 판정 독립 확인 (fta_usar2): 이륙 포기 · 복행 · 퍼포이징 · 지상 루프 · 판정 = HTML', double(s5), 1, 0);
check('M5 손계산: 가속-정지 600 m · 정지 거리 200 m · 감속 4 m/s² · 복행 #1 최저 25 m 구배 6.67 % · 퍼포이징 2주기 · 지상 루프 8 °/s', ...
  [R5.rto(1).accelStop R5.rto(1).stopDist R5.rto(1).decel R5.ga(1).hMin R5.ga(1).gradient R5.dynamics.porpoise.cycles R5.dynamics.groundLoop.maxRate], [600 200 4 25 20/3 2 8], 0.5);
C5 = jsondecode(fta_readtext(fullfile(ex, 'usar2_case.json'))); C5.cfg.accAsd = 700; C5.cfg.porpAmp = 4;
f5 = [tempname '.json']; fid = fopen(f5, 'w', 'n', 'UTF-8'); fprintf(fid, '%s', jsonencode(C5)); fclose(fid);
[s5b, ~, b5] = fta_usar2(f5, fullfile(ex, 'usar2_grid.csv'), true);
check('M5 설정이 다르면(가속-정지 기준 700 m · 퍼포이징 4°) HTML 결과와 다름을 알림', double(~s5b && numel(b5) >= 2), 1, 0);
check('M5 활주로 손계산 (북쪽 3000 m): 남은 활주로 2300 m · 최대 중심선 편차 4 m · 복행 #1 시단 1000 m 편차 −6 m · #2 편차 2 m · 착륙 방위 차 30°', ...
  [R5.rto(1).remain abs(R5.rto(1).maxCross) R5.ga(1).along R5.ga(1).cross R5.ga(2).cross R5.dynamics.groundLoop.maxDev], [2300 4 1000 -6 2 30], 0.3);
C5 = jsondecode(fta_readtext(fullfile(ex, 'usar2_case.json'))); C5.cfg.runways.lat2 = C5.cfg.runways.lat2 + 50 / 111320;
fid = fopen(f5, 'w', 'n', 'UTF-8'); fprintf(fid, '%s', jsonencode(C5)); fclose(fid);
[s5c, R5c, b5c] = fta_usar2(f5, fullfile(ex, 'usar2_grid.csv'), true); delete(f5);
check('M5 활주로 2번 끝을 50 m 더 멀리 입력하면 남은 활주로가 그만큼 바뀌고 다름을 알림', double(~s5c && any(cellfun(@(x) ~isempty(strfind(x, 'remain')), b5c)) && abs(R5c.rto(1).remain - 2350) < 0.3), 1, 0);
T6 = fta_verdict_table(D, 'ld', 1); i6 = find(strcmp(T6(:, 1), '접지 강하율'));
v6 = D.verdict(strcmp({D.verdict.ev}, '착륙 #1') & strncmp({D.verdict.item}, '접지 강하율', 6));
same('M6 fta_verdict_table: 착륙 #1 표 (3열) · 접지 강하율 판정 = 판정 요약', sprintf('%d %s', size(T6, 2), T6{i6, 3}), sprintf('3 %s', v6(1).verdict));
T6t = fta_verdict_table(D, 'to', 1);
same('M6 fta_verdict_table: 이륙 #1 첫 줄 이륙시작 기준 · 지상활주 거리 판정', strjoin(T6t([1 3], 1)', '|'), '이륙시작 기준|지상활주 거리 (GS 적분)');
check('v0.44 기록: USAR 판정 다시 계산이 같음 (km/h 제원)', double(fta_usar(fullfile(ex, 'v44_record.json'), true)), 1, 0);
same('v0.44 기록: 속도 단위 · 풍속 단위', [D4.record.criteria.speedUnit ' ' D4.record.criteria.windUnit], 'km/h m/s');
G4 = D4.grid; t4 = G4.t - G4.t(1);
check('v0.44 기록: 레이더 고도 = 원시 카운트 × 0.25 (130 s 250 m, 다시 곱하지 않음)', interp1(t4, G4.v.radalt, 130), 250, 0.5);
ok4 = 0; try, fta_read_grid(fullfile(ex, 'v44_grid.csv'), struct('dt', 1)); catch e4, ok4 = double(strcmp(e4.identifier, 'fta:griddt')); end
check('공통 시간축 CSV 간격이 기록과 다르면 오류 (다른 실행의 파일)', ok4, 1, 0);

vis4 = iff(exist('OCTAVE_VERSION', 'builtin') > 0, 'on', 'off'); n4 = 0; m4 = '';
for g4 = {'perf', 'wind', 'side'}
  for ty4 = {'to', 'ld'}
    try, f4 = figure('Visible', vis4); I4 = fta_draw_graph(f4, D4, g4{1}, ty4{1}, 1); close(f4); n4 = n4 + 1; if strcmp(g4{1}, 'perf') && strcmp(ty4{1}, 'to'), r4 = I4.rotation; end
    catch e5, m4 = [m4 g4{1} '/' ty4{1} ': ' e5.message ' ']; end %#ok<AGROW>
  end
end
if ~isempty(m4), fprintf('  %s\n', m4); end
check('v0.44 기록 그림: 성능·바람·측면 × 이륙·착륙 6개 오류 없음 · 기수 들기 = HTML VR 133.2 km/h (CAS 없으면 EAS)', [n4, r4.v], [6, 133.2], 1.5);

% --- 4) 일괄 처리 · 그림 ------------------------------------------------------
tmp = tempname; mkdir(tmp);
copyfile(fullfile(ex, 'sample_record.json'), fullfile(tmp, 'a_record.json'));
txt = fta_readtext(fullfile(ex, 'sample_record.json'));
fid = fopen(fullfile(tmp, 'b_record.json'), 'w', 'n', 'UTF-8'); fprintf(fid, '%s', strrep(txt, 'FT-SAMPLE-01', 'FT-SAMPLE-02')); fclose(fid);
S = fta_batch(tmp, 'Plot', true, 'Png', fullfile(tmp, 'trend.png'));
if istable_(S), nr = height(S); else, nr = numel(S); end
check('일괄 처리: 기록 2개 → 이착륙 4줄', nr, 4, 0);
check('일괄 처리: 요약 CSV · 추세 그림 파일', double([exist(fullfile(tmp, 'fta_batch_summary.csv'), 'file') > 0, exist(fullfile(tmp, 'trend.png'), 'file') > 0]), [1 1], 0);
vis = iff(exist('OCTAVE_VERSION', 'builtin') > 0, 'on', 'off');   % Octave 는 숨긴 그림을 파일로 못 쓰는 경우가 있음
fta_plot_event(D, 'ld', 1, 'Visible', vis, 'Png', fullfile(tmp, 'ld1.png'));
fta_plot_event(D, 'to', 1, 'Visible', vis, 'Png', fullfile(tmp, 'to1.png'));
check('이륙·착륙 그림 파일', double([exist(fullfile(tmp, 'to1.png'), 'file'), exist(fullfile(tmp, 'ld1.png'), 'file')] > 0), [1 1], 0);
% --- 5) 창 프로그램 (fta_app) ------------------------------------------------
% 0.91.1: '임무장비…' (app.payload) → 이륙 성능 표에 총 중량 · 임무장비 줄
appW = fta_app(fullfile(ex, 'weight_record.json'), 'Visible', vis); appW.payload([20 0 7.5 5]); stW = appW.state();
iW = find(strncmp(stW.perf(:, 1), '총 중량', numel('총 중량')), 1);
same('0.91.1 창: 임무장비 넣으면 이륙 성능 표에 총 중량 1301.0 kg · 부적합', iff(isempty(iW), '(줄 없음)', [stW.perf{iW, 2} ' / ' stW.perf{iW, 3}]), '1301.0 kg / ✖ 부적합');
check('0.91.1 창: 임무장비 줄 (넣은 칸만: 1 · 3 · 4)', double(sum(strncmp(stW.perf(:, 1), '└ 임무장비', numel('└ 임무장비')))), 3, 0);
close(appW.fig);
app = fta_app(fullfile(ex, 'sample_record.json'), 'Visible', vis);
st = app.state();
check('창: 이착륙 목록 2개 · 이륙 성능 표 10줄 이상', [numel(st.events), size(st.perf, 1) >= 10], [2 1], 0);
same('창: 처음 고른 것은 이륙 #1', iff(strncmp(st.title, '이륙 #1', numel('이륙 #1')), '이륙 #1', st.title), '이륙 #1');
check('창: 판정 요약 표 = 기록의 판정 수', size(st.verdict, 1), numel(D.verdict), 0);
check('창: HTML ↔ MATLAB 비교 모두 통과', double(~isempty(strfind(st.cmpText, '9 항목 중 9 통과'))), 1, 0);
app.select(2); st = app.state();
same('창: 착륙 #1 고르면 성능 표가 착륙으로', iff(strncmp(st.title, '착륙 #1', numel('착륙 #1')), '착륙 #1', st.title), '착륙 #1');
check('창: 착륙 표에 강하율 판정', double(any(strcmp(st.perf(:, 1), '접지 강하율'))), 1, 0);
nLines = numel(findall(app.fig, 'Type', 'line', 'LineStyle', '--'));
app.select(1); app.select(2);
check('창: 이착륙을 바꿔 골라도 지점 선이 쌓이지 않음', numel(findall(app.fig, 'Type', 'line', 'LineStyle', '--')), nLines, 0);
app.batch(tmp); st = app.state();
check('창: 여러 비행 표 4줄', size(st.batch, 1), 4, 0);
app.snap(fullfile(tmp, 'app.png')); app.saveCompare(fullfile(tmp, 'cmp.csv'));
check('창: 화면 그림 · 비교표 파일', double([exist(fullfile(tmp, 'app.png'), 'file'), exist(fullfile(tmp, 'cmp.csv'), 'file')] > 0), [1 1], 0);
close(app.fig);

% --- 6) 파일 없이 받기 (HTML 'MATLAB 으로 바로 보내기' · 'MATLAB 용 복사' 와 같은 자료 꼴) -----
b = encodeFTA1(fta_readtext(fullfile(ex, 'sample_record.json')), D.grid);
R = fta_decode(b);
check('받은 자료(FTA1): 이착륙 · 행 수 · 신호 수 = 파일로 읽은 것', [numel(R.takeoffs), numel(R.landings), R.grid.N, numel(R.grid.keys)], ...
  [numel(D.takeoffs), numel(D.landings), D.grid.N, numel(D.grid.keys)], 0);
check('받은 자료: 시각(double) 그대로 · GS(single) 차이 1e-5 이하 · 행 번호 같음', ...
  [max(abs(R.grid.t - D.grid.t)), max(abs(R.grid.v.gs - D.grid.v.gs) ./ max(1, abs(D.grid.v.gs))) <= 1e-5, R.landings(1).touchdown.i - D.landings(1).touchdown.i], [0 1 0], 0);
same('받은 자료: 구간 이름 · 시각 글자', [R.grid.phase{1} ' ' R.grid.time{1}], [D.grid.phase{1} ' ' D.grid.time{1}]);
Cr = fta_recompute(R);
check('받은 자료로 재계산 = 파일로 읽어 재계산 (지상활주·강하율)', [Cr.takeoffs(1).rollGS, Cr.landings(1).sink], [C.takeoffs(1).rollGS, C.landings(1).sink], 1e-3);
R2 = fta_decode(clipText(b));
check('클립보드 글자(FTA1Z) → 같은 자료', double(isequal(R2.grid.v.gs(isfinite(R2.grid.v.gs)), R.grid.v.gs(isfinite(R.grid.v.gs)))), 1, 0);
bad1 = false; try, fta_decode(b(1:200)); catch, bad1 = true; end %#ok<NOCOM>
bad2 = false; try, fta_decode('아무 글자'); catch, bad2 = true; end %#ok<NOCOM>
check('잘린 자료 · 다른 글자 → 오류로 알림', double([bad1 bad2]), [1 1], 0);
app = fta_app(R, 'Visible', vis); st = app.state();
check('창: 받은 자료 D 로 바로 열기 (목록 2 · 비교 통과)', [numel(st.events), double(~isempty(strfind(st.cmpText, '9 항목 중 9 통과')))], [2 1], 0);
close(app.fig);
same('받은 자료: HTML 의 w:ws 같은 이름 → MATLAB 필드 w_ws', strjoin(sort(R.grid.keys(strncmp(R.grid.keys, 'w_', 2))), ','), ...
  strjoin(sort(D.grid.keys(strncmp(D.grid.keys, 'w_', 2))), ','));

% --- 7) 그래프 ---------------------------------------------------------------
Ft = fta_frame(D, 'to', 1); Fl = fta_frame(D, 'ld', 1);
check('활주로 기준 좌표 = HTML 기록의 지점 (시단 거리·편차 차이 1 m 이하)', double([Ft.check, Fl.check] < 1), [1 1], 0);
same('활주로 기준: 진행 방향 시단', Fl.name, '활주로 03 시단');
[figs, I] = fta_plot(D, 'all', '', 1, 'Visible', vis, 'Png', fullfile(tmp, 'graphs'));
np = numel(dir(fullfile(tmp, 'graphs', '*.png')));
check('그래프 모두 (개요·분산·이착륙마다 성능·측면·바람·시간 그래프·구간 위치도 = 12장) 파일', [numel(I), np], [12 12], 0);
pn = dir(fullfile(tmp, 'graphs', '*.png')); no0 = D.testInfo.no;
nst = 0; for q = 1:numel(figs), sa = findall(figs(q), 'type', 'axes', 'tag', 'ftstamp'); tx = findall(sa, 'type', 'text');
  if numel(sa) == 1 && any(~cellfun(@isempty, strfind(get(tx, 'String'), no0))) && ~isempty(strfind(get(figs(q), 'Name'), no0)), nst = nst + 1; end, end
check('v0.76 식별: 그림 파일 이름 · 창 제목 · 맨 위 머리줄에 시험 번호 (12장)', [sum(strncmp({pn.name}, [no0 '_'], numel(no0) + 1)), nst], [12 12], 0);
% v0.77 공통 시간축: 이착륙마다 모든 시간 그래프 축이 같은 범위 · 같은 눈금 (HTML evtgeom.js 와 같은 표 — tests/unit 도 같은 값)
check('v0.77 눈금 간격 표 (HTML timeStepOf 와 같음): 4 · 9 · 9.1 · 30 · 39.44 · 71.1 · 100 · 400 · 2000 s', arrayfun(@(v) fttick([0 v]), [4 9 9.1 30 39.44 71.1 100 400 2000]), [0.5 1 2 5 5 10 15 60 300], 0);
[~, tk1] = fttick([-11.6 59.5]); [~, tk2] = fttick([-28.86 10.58]);
check('v0.77 눈금 (HTML relTickVals 와 같음): [−11.6 59.5] → −10:10:50, [−28.86 10.58] → −25:5:10', [tk1 tk2], [-10:10:50 -25:5:10], 1e-9);
Xt = fta_evtaxis(D, 'to', 1); Xl = fta_evtaxis(D, 'ld', 1);
same('v0.77 기준: 이륙 = 이륙시작 · 착륙 = 접지', [Xt.label ' / ' Xl.label], '이륙시작 기준 시간 [s] (− 이전 · + 이후) / 접지 기준 시간 [s] (− 이전 · + 이후)');
check('v0.77 기준 시각 = 기록 rollStart.t · touchdown.t, 구간 = HTML 기록 plotRange (1.5 표본 안)', [Xt.t0 - D.takeoffs(1).rollStart.t, Xl.t0 - D.landings(1).touchdown.t, ...
  abs(Xt.xr + Xt.t0 - [D.takeoffs(1).plotRange.t0 D.takeoffs(1).plotRange.t1]) <= 1.5 * D.grid.dt, abs(Xl.xr + Xl.t0 - [D.landings(1).plotRange.t0 D.landings(1).plotRange.t1]) <= 1.5 * D.grid.dt], [0 0 1 1 1 1], 1e-9);
nx = [0 0]; badq = {};
for q = [3 5 6 8 10 11]
  XQ = I{q}.xaxis; A = findobj(figs(q), 'type', 'axes', '-not', 'tag', 'legend', '-not', 'tag', 'ftright');
  for a = A'
    if ~isempty(strfind(get(get(a, 'XLabel'), 'String'), '기준 시간')) || isequal(get(a, 'XTick'), XQ.ticks)
      xl = get(a, 'XLim'); if isequal(get(a, 'XTick'), XQ.ticks) && max(abs(xl - XQ.xr)) < 1e-9, nx(1) = nx(1) + 1; else, nx(2) = nx(2) + 1; badq{end + 1} = sprintf('%d', q); end %#ok<AGROW>
    end
  end
end
if nx(2) > 0, fprintf('    (다른 축: 그림 %s)\n', strjoin(unique(badq), ' ')); end
check('v0.77 이착륙 시간 축 모두 (성능 · 바람 · 시간 그래프) = 같은 범위 · 같은 눈금, 축 24개 (성능 4+4 · 바람 2+2 · 시간 그래프 6+6, 예제에 수직 속도 없음), 다른 것 0', nx, [24 0], 0);
check('0.90.0 이착륙 시간 그래프: 칸 6 (속도 · 높이 · 자세 · 바퀴/브레이크 · 조종방식 · 시단 거리, 예제에 수직 속도 없음 → 칸 없음), 바퀴 떨어짐 3 · 접지 3', [numel(I{6}.panels), numel(I{11}.panels), numel(I{6}.wheels), numel(I{11}.wheels), isequal(I{6}.panels, [1 2 4 5 6 7])], [6 6 3 3 1], 0);
nR = 0; nRx = 0; nE = 0; nEx = 0; nM = 0; nRot = 0; nOv = 0;      % 0.90.0 그래프 읽기: 한 칸 한 단위 · 선 끝 이름 · 가로 이름표
for q = [6 11]
  for b = findobj(figs(q), 'type', 'axes', 'tag', 'ftright')', nR = nR + 1; dn = get(findobj(b, 'type', 'line'), 'DisplayName'); if ischar(dn), dn = {dn}; end, dn = dn(~cellfun(@isempty, dn)); nRx = nRx + any(~strncmp(dn, '중심선 편차(우+)', 10)); end
  for tq = findall(figs(q), 'type', 'text', 'tag', 'ftendlab')'
    if ~isempty(strfind(get(tq, 'UserData'), 'EAS')), nE = nE + 1; p0 = get(tq, 'Position'); xl = get(get(tq, 'Parent'), 'XLim'); nEx = nEx + (p0(1) >= xl(2)); end
  end
  for a = findobj(figs(q), 'type', 'axes')'
    T = findobj(a, 'type', 'text', 'tag', 'ftmark'); B = zeros(0, 4);
    for tq = T', nM = nM + 1; nRot = nRot + (get(tq, 'Rotation') ~= 0); B(end + 1, :) = get(tq, 'Extent'); end %#ok<AGROW>
    for i = 1:size(B, 1), for j = i + 1:size(B, 1)
      ox = min(B(i, 1) + B(i, 3), B(j, 1) + B(j, 3)) - max(B(i, 1), B(j, 1)); oy = min(B(i, 2) + B(i, 4), B(j, 2) + B(j, 4)) - max(B(i, 2), B(j, 2));
      nOv = nOv + (ox > 0.002 * diff(get(a, 'XLim')) && oy > 0.002 * diff(get(a, 'YLim')));
    end, end
  end
end
check('0.90.0 이착륙 시간 그래프: 오른쪽 축은 시단 거리 칸의 중심선 편차만 (2장 = 2), 다른 신호 0', [nR nRx], [2 0], 0);
check('0.90.0 선 끝 이름: 속도 칸 EAS 이름이 두 그림 모두 축 오른쪽 끝 바깥', [nE nEx], [2 2], 0);
check('0.90.0 사건 이름표: 가로(회전 0) · 서로 겹침 0', [nM > 0, nRot, nOv], [1 0 0], 0);
check('v0.77 구간 위치도: 지점 이륙 3 · 착륙 3, 바퀴 점 3 · 3', [I{7}.points, I{12}.points, I{7}.wheelPts, I{12}.wheelPts], [3 3 3 3], 0);
nlc = arrayfun(@(f) ftlegend('clash', f), figs);
if any(nlc), fprintf('    (범례가 가리는 그림: %s)\n', mat2str(find(nlc))); end
check('v0.77 범례: 그래프 12장 모두 범례가 선 · 점 · 이름표를 가리지 않음', sum(nlc), 0, 0);
STq = ftstyle(); ngs = 0; nbad = 0;
for f = figs(:)', for h = findobj(f, 'type', 'line')', dn = get(h, 'DisplayName'); if ischar(dn) && strcmp(dn, 'GS'), ngs = ngs + 1; nbad = nbad + any(abs(get(h, 'Color') - STq.sig.gs) > 1e-6); end, end, end
check('0.77.4 신호 고정 색 = HTML (fta_style.json): GS #c14657 · EAS #7b4703 · RALT #2b890b · 정풍 #005094, 그림 속 GS 선 모두 같은 색', [round(255 * [STq.sig.gs STq.sig.eas STq.sig.radalt STq.sig.head]), ngs > 0, nbad], [193 70 87 123 71 3 43 137 11 0 80 148 1 0], 0);
close(figs);
It = I{3}; Il = I{8};
R1 = It.rotation;
check('이륙: 회전 시점이 이륙시작과 이륙 사이 · 회전 속도 1~10 °/s', ...
  double([R1.i > D.takeoffs(1).rollStart.i, R1.i < D.takeoffs(1).liftoff.i, R1.rate > 1 && R1.rate < 10]), [1 1 1], 0);
check('이륙: 지상활주 거리 = 기록 · 공중 거리 = 기준높이까지 − 지상활주', [It.groundRoll, It.airDist], ...
  [D.takeoffs(1).rollGS, D.takeoffs(1).totalGS - D.takeoffs(1).rollGS], 1e-9);
check('이륙: 평균 가속도 = 이륙 GS / 지상활주 시간 (±10 %)', It.accMean / ((D.takeoffs(1).liftoff.gs - D.takeoffs(1).rollStart.gs) / 3.6 / D.takeoffs(1).rollTime), 1, 0.1);
check('착륙: 접지 강하율 = 기록 · 감속도 평균 > 0', [Il.sinkTd, Il.decMean > 0], [D.landings(1).sink, 1], 1e-9);
check('착륙: 착륙 거리 = 공중 거리 + 착륙 지상활주', Il.landingDist, Il.airDist + D.landings(1).rollGS, 1e-9);
check('착륙: 활공각 편차 RMS 구함', double(isfinite(Il.glideDev.rms)), 1, 0);
check('바람: 지점 3개마다 정풍·측풍 값', [numel(I{5}.wind), all(isfinite([I{10}.wind.head]))], [3 1], 0);
% --- 바람 (FAA AC 25-7D 9.5.2.3): 구간 · 10 m 보정 · 평균 · 돌풍 = HTML 기록 = Python 독립 구현
for ty = {'to', 'ld'}
  Wm = fta_acwind(D, ty{1}, 1);
  if strcmp(ty{1}, 'to'), Wh = D.record.results.takeoffs(1).wind; Wp = X.takeoffs(1).wind; nm = '이륙'; else, Wh = D.record.results.landings(1).wind; Wp = X.landings(1).wind; nm = '착륙'; end
  check(sprintf('AC 25-7D %s 바람 구간(행) = HTML = Python', nm), [Wm.i0, Wm.i1, Wm.i0, Wm.i1], [Wh.i0 + 1, Wh.i1 + 1, Wp.i0 + 1, Wp.i1 + 1], 0);
  check(sprintf('AC 25-7D %s 정풍·측풍 평균·돌풍 = HTML 기록 (±0.001 km/h)', nm), [Wm.headMean, Wm.crossMean, Wm.gust], [Wh.head, Wh.cross, Wh.gust], 1e-3);
  check(sprintf('AC 25-7D %s 정풍·측풍 평균·돌풍 = Python 독립 구현 (±1e-6)', nm), [Wm.headMean, Wm.crossMean, Wm.gust], [Wp.head, Wp.cross, Wp.gust], 1e-6);
end
same('AC 25-7D 구간 이름: 이륙 브레이크 해제 → 50 ft', [fta_acwind(D, 'to', 1).from ' → ' fta_acwind(D, 'to', 1).to], '브레이크 해제 (이륙시작) → 50 ft');
Dg = D; Wt = fta_acwind(D, 'to', 1); N = D.grid.N;               % 돌풍: 측정 열(풍속계 5 m) 측풍 20 km/h + 구간 가운데 4 s 동안 35 km/h
wsp = 20 * ones(N, 1); tm = (Wt.t0 + Wt.t1) / 2; pulse = abs(D.grid.t - tm) < 2 - 1e-9; wsp(pulse) = 35;
Dg.grid.v.wspd = wsp; Dg.grid.v.wdir = mod(Wt.hdg + 90, 360) * ones(N, 1); Dg.grid.unit.wspd = 'km/h'; Dg.grid.unit.wdir = '°';
Dg.grid.keys = [Dg.grid.keys, {'wspd', 'wdir'}]; Dg.cfg.windH = 5; kk = 2 ^ (1 / 7);
Wg = fta_acwind(Dg, 'to', 1); np = sum(pulse(Wg.i0:Wg.i1));
check('돌풍 시험: 측정 열 우선 · 평균 = (20 + 15·n·dt/T)·(10/5)^(1/7) · 돌풍 = 35·(10/5)^(1/7)', [double(strcmp(Wg.crossSrc, 'meas')), Wg.crossMean, Wg.gust], ...
  [1, (20 + 15 * np * D.grid.dt / (Wg.t1 - Wg.t0)) * kk, 35 * kk], 1e-6);
Dg.cfg.gustSec = 5; Wg5 = fta_acwind(Dg, 'to', 1);
check('돌풍 시험: 5 s 이동평균이면 (35·4 + 20)/5 × k', Wg5.gust, (35 * 4 + 20) / 5 * kk, 0.2);
same('창: 측풍 판정 항목을 새 이름(AC 25-7D)으로도 찾음', iff(any(strncmp({D.verdict.item}, '최대 측풍', numel('최대 측풍'))), 'ok', 'none'), 'ok');
Id = fta_draw_graph(figure('Visible', vis), {D, R}, 'dispersion'); close(gcf);
check('접지점 분산: 비행 2개 → 접지 2점', Id.n, 2, 0);
Bx = ftbox(struct('gsAim', 300, 'tdBoxAlong', 150, 'tdBoxCross', 10), [400 460 300], [5 0 -11]); B0 = ftbox(struct('gsAim', 300, 'tdBoxAlong', 0, 'tdBoxCross', 10), 300, 0);
check('v0.82.4 접지 목표 상자 ftbox (= HTML tdBoxOn): 안 · 밖 · 밖, 크기 0 → 상자 없음', [double(Bx.on), double(Bx.inside), double(B0.on), numel(B0.inside)], [1 1 0 0 0 0], 0);
D0 = D; D0.cfg.tdBoxAlong = 0; I0 = fta_draw_graph(figure('Visible', vis), {D0}, 'dispersion'); n0 = numel(findall(gcf, 'Type', 'patch')); close(gcf);
check('v0.82.4 상자 크기 0 → 분산 그림 상자 없음 · 안 비율 없음 (HTML 과 같음)', [n0, double(isnan(I0.inside))], [0 1], 0);
app = fta_app(D, 'Visible', vis); app.select(2); app.graph('perf'); st = app.state();
same('창: [그래프] 탭 · 착륙 성능 해석', [st.tab ' ' st.graph.kind], 'graph perf');
check('창: 그래프 탭 값 = fta_plot 값 (착륙 거리)', st.graph.landingDist, Il.landingDist, 1e-9);
app.graph('side'); st = app.state();
check('창: 측면 프로필로 바꿔도 오류 없음 (활주로 길이)', st.graph.len, Fl.len, 1e-9);
close(app.fig);

% --- v0.50: 이착륙 그림 구간 (EOR ± 216 m) · 높이 RALT · AGL · 바람 m/s · ÷10 선 · 제한 빨간 선 (HTML 과 같음)
fv = figure('Visible', vis);
Is = fta_draw_graph(fv, D, 'side', 'to', 1);
same('v0.63 이륙 그림 구간: 자동이륙 시작 → 반대쪽 EOR + 216 m', [Is.range.from ' → ' Is.range.to], '자동이륙 시작 → 반대쪽 EOR + 216 m');
mm = fta_si(D.grid, 'mode'); ato = cfgv(D.cfg, 'atoMode', NaN);
check('v0.63 이륙 그림 시작 = 자동이륙 방식이 처음 켜진 점 (앞 점은 다른 방식)', double(mm(Is.range.i0) == ato && mm(Is.range.i0 - 1) ~= ato), 1, 0);
check('v0.64 평면 경로 중심선 편차 축 ± 40 m 고정 · 활주로 폭 = 설정 rwyWidth (활주로에 폭 없음)', [Is.planY Is.width], [-40 40 cfgv(D.cfg, 'rwyWidth')], 0);
Dw = D; rw = Dw.cfg.runways; if iscell(rw), for q = 1:numel(rw), rw{q}.width = '30'; end, else, for q = 1:numel(rw), rw(q).width = '30'; end, end, Dw.cfg.runways = rw;
fw = figure('Visible', vis); Iw = fta_draw_graph(fw, Dw, 'side', 'to', 1); close(fw);
check('v0.64 활주로마다 폭 30 m → 그림 활주로 폭 30 m', Iw.width, 30, 0);
check('v0.65 이륙 그림 구간 = HTML 분석 기록 plotRange (이름 · 시각 대조 통과)', double(isequal(Is.rangeMatch, true)), 1, 0);
Do = D; Do.takeoffs = rmfield(Do.takeoffs, 'plotRange'); fo = figure('Visible', vis); Io = fta_draw_graph(fo, Do, 'side', 'to', 1); close(fo);
check('v0.65 옛 기록 (plotRange 없음) → 대조 안 함 (빈 값)', double(isempty(Io.rangeMatch)), 1, 0);
Do = D; Do.takeoffs(1).plotRange.t1 = Do.takeoffs(1).plotRange.t1 + 5; fo = figure('Visible', vis); lastwarn('');
Io = fta_draw_graph(fo, Do, 'side', 'to', 1); close(fo); [~, wid] = lastwarn();
check('v0.65 HTML 구간과 5 s 다르면 경고 (fta:plotRange) · rangeMatch = false', double(isequal(Io.rangeMatch, false) && strcmp(wid, 'fta:plotRange')), 1, 0);
check('v0.50 이륙 끝 = 활주로 길이 + 216 m 를 처음 넘는 점', double(Is.range.x1 >= Is.len + 216 && Is.range.x1 < Is.len + 216 + 5), 1, 0);
check('v0.50 AGL 기준 고도: 자료 추정 ≈ 175 m (HTML 174.91)', Is.agl.elev, 174.91, 0.05);
Da = D; Da.takeoffs(1).agl = struct('elev', 170.5, 'src', '활주로 설정'); Aa = fta_agl(Da, 'to', 1);
check('v0.50 AGL: 기록의 활주로 중앙 고도 170.5 m → AGL = WGS84 − 170.5', max(abs(Aa.h - (fta_si(D.grid, 'alt_wgs') - 170.5))), 0, 1e-9);
% 0.85.0 (§35 안 D): 그림 기준선 · 높이 기준 = HTML sideSpecOn (기록 side 와 대조)
check('0.85.0 이륙 그림 기준선 = 활주로 길이 + 216 m · 높이 기준선 15 m · RALT 있으면 AGL 추정 경고 없음', [Is.side.refX - Is.len, Is.side.h15, double(Is.side.warn)], [216 15 0], 1e-9);
check('0.85.0 옛 기록 (side 없음) → 대조 안 함 (빈 값)', double(isempty(Is.sideMatch)), 1, 0);
Ds = D; Ds.takeoffs(1).side = struct('refX', Is.side.refX, 'h15', 15, 'warn', false); fo = figure('Visible', vis); Id = fta_draw_graph(fo, Ds, 'side', 'to', 1); close(fo);
check('0.85.0 기록 side 와 같으면 sideMatch = true', double(isequal(Id.sideMatch, true)), 1, 0);
Ds.takeoffs(1).side.refX = Is.side.refX + 30; fo = figure('Visible', vis); lastwarn(''); Id = fta_draw_graph(fo, Ds, 'side', 'to', 1); close(fo); [~, wid] = lastwarn();
check('0.85.0 기준선이 HTML 과 30 m 다르면 경고 (fta:side) · sideMatch = false', double(isequal(Id.sideMatch, false) && strcmp(wid, 'fta:side')), 1, 0);
Dn = D; Dn.grid.v = rmfield(Dn.grid.v, 'radalt'); fo = figure('Visible', vis); In = fta_draw_graph(fo, Dn, 'side', 'to', 1); close(fo);
check('0.85.0 RALT 없고 AGL 자료 추정 → 경고 (그림 제목 ⚠ · side.warn)', double(In.side.warn && strncmp(In.side.note, '⚠ AGL 자료 추정', 6)), 1, 0);
% 0.85.1 (HTML 과 같은 규칙): 계류장 브레이크 풀림이 이륙시작으로 남은 예전 기록 — 방향 · 그림 시작 · AGL 추정 구간은 활주로 위 기준
rg = D.cfg.runways; if iscell(rg), rg = rg{1}; else, rg = rg(1); end
la1 = fnumT(rg.lat1); lo1 = fnumT(rg.lon1); ky = 111320; kx = ky * cosd(la1);
uE = (fnumT(rg.lon2) - lo1) * kx; uN = (fnumT(rg.lat2) - la1) * ky; Ln = hypot(uE, uN); uE = uE / Ln; uN = uN / Ln;
sA = 0.9 * Ln; xA = 1500;                          % 계류장: 시단에서 90 % 지점 옆 1.5 km (이륙 위치보다 앞쪽 → 예전 계산은 방향이 뒤집힘)
Dx = D; R0 = D.takeoffs(1).rollStart.i; ix = (1:10)';
Dx.grid.v.lat(ix) = la1 + (sA * uN - xA * uE) / ky; Dx.grid.v.lon(ix) = lo1 + (sA * uE + xA * uN) / kx;
Dx.grid.v.alt_wgs(1:R0 - 1) = Dx.grid.v.alt_wgs(1:R0 - 1) + 8;       % 유도로 · 계류장이 활주로보다 8 m 높음
Dx.takeoffs(1).rollStart.i = 3; Dx.takeoffs(1).agl = [];             % 예전 기록: 이륙시작 = 계류장 브레이크 풀림 · AGL 기준 고도 없음 (MATLAB 이 추정)
F0 = fta_frame(D, 'to', 1); Fx = fta_frame(Dx, 'to', 1);
same('0.85.1 이륙시작이 계류장이어도 이륙 방향 · 기준 시단 그대로 (이륙 직전 10 s 움직임)', Fx.name, F0.name);
[a2, mv] = fg_rollOnRwy(Dx, Dx.takeoffs(1), Fx, 3); wR = cfgv(D.cfg, 'rwyWidth');
check('0.85.1 계류장 시작 → GS 기준 이륙시작 (활주로 위 · 이륙 전)', double(mv && abs(Fx.cross(a2)) <= wR / 2 + 30 && a2 < Dx.takeoffs(1).liftoff.i && a2 > 10), 1, 0);
[a3, mv3] = fg_rollOnRwy(D, D.takeoffs(1), F0, R0);
check('0.85.1 활주로 위 이륙시작은 그대로', [a3 double(mv3)], [R0 0], 0);
Ax = fta_agl(Dx, 'to', 1);
check('0.85.1 AGL 기준 고도 추정에 계류장 · 유도로(+8 m)가 섞이지 않음 (≈ 175 m)', Ax.elev, 174.91, 0.3);
Is = fta_draw_graph(fv, D, 'side', 'ld', 1);
same('v0.50 착륙 그림 구간: 진입 EOR − 216 m 부터', Is.range.from, '진입 EOR − 216 m');
% v0.67 (검토 F3): 판정 활주로 없이 HTML 이 추정 활주로로 그린 착륙 — 기록 plotRange.runway 로 MATLAB 도 같은 활주로로 그림 · 바람은 활주 방향
Dr = D; Dr.landings(1).runway = []; rg = Dr.cfg.runways; if iscell(rg), rg = rg{1}; else, rg = rg(1); end
Dr.landings(1).plotRange.runway = struct('label', '03/21 (추정)', 'lat1', fnumT(rg.lat1), 'lon1', fnumT(rg.lon1), 'lat2', fnumT(rg.lat2), 'lon2', fnumT(rg.lon2), 'n1', '03', 'n2', '21', 'width', [], 'est', true);
Dr.cfg.runways = {};
Fj = fta_frame(Dr, 'ld', 1); Fd = fta_frame(Dr, 'ld', 1, 'draw'); fo = figure('Visible', vis); Ir = fta_draw_graph(fo, Dr, 'side', 'ld', 1); close(fo);
check('v0.67 F3: 판정 활주로 없음 → 판정 좌표는 활주로 없음 · 그림 좌표는 기록의 추정 활주로 (길이 = 원래 활주로)', [isnan(Fj.len), Fd.disp, Fd.est, Fd.len], [1 1 1 Fl.len], 1e-6);
check('v0.67 F3: 추정 활주로로 그린 착륙 구간 = 원래 구간 · HTML plotRange 대조 통과 (경고 없음)', [Ir.range.i0 Ir.range.i1 double(isequal(Ir.rangeMatch, true))], [Is.range.i0 Is.range.i1 1], 0);
Wr = fta_acwind(Dr, 'ld', 1);
check('v0.67 F1 · F3: 바람 기준 방위는 그림용 활주로가 아니라 활주 방향 (= fta_frame 판정 좌표)', Wr.hdg, Fj.hdg, 1e-9);
check('v0.65 착륙 그림 구간 = HTML 분석 기록 plotRange', double(isequal(Is.rangeMatch, true)), 1, 0);
check('v0.50 착륙 시작 진행 거리 −216 m 근처', double(Is.range.x0 >= -216 && Is.range.x0 < -211), 1, 0);
Dw = D; Dw.cfg.wlHead = 15; Dw.cfg.wlTail = 5; Dw.cfg.wlCross = 8;
Iw = fta_draw_graph(fv, Dw, 'wind', 'ld', 1);
check('0.86.0 바람 제한 빨간 선: 예전 기록(cfgVer 6) 설정 −8 −5 8 15 m/s → km/h (× 3.6) → 0.92.2 그림 m/s', Iw.limits, [-8 -5 8 15], 1e-9);
Dw8 = Dw; Dw8.cfg.cfgVer = 8; fw8 = figure('Visible', vis); Iw8 = fta_draw_graph(fw8, Dw8, 'wind', 'ld', 1);
check('0.86.1 바람 제한 빨간 선: 새 기록(cfgVer 8) 설정 −8 −5 8 15 km/h → 0.92.2 그림 m/s (÷ 3.6)', Iw8.limits, [-8 -5 8 15] / 3.6, 1e-9);
Ar = findall(fw8, 'Tag', 'ftright'); Am = findall(fw8, 'Tag', 'ftminor1s'); xm = cellfun(@(h) mean(get(h, 'XData')), num2cell(Am));
check('0.92.2 바람 그림: 오른쪽 눈금 축 2개 (음수 눈금 없음) · 보조선 = 정수 초 자리 (1 s 간격)', [numel(Ar), double(all(cellfun(@(t) all(t >= 0), get(Ar, 'YTick')))), double(numel(xm) > 10), double(all(abs(xm - round(xm)) < 1e-9))], [2 1 1 1], 0);
close(fw8);
Pc = findall(fv, 'Tag', 'ftcrit'); yc = cell2mat(arrayfun(@(h) [min(get(h, 'YData')) max(get(h, 'YData'))], Pc(:), 'UniformOutput', false));
check('v0.80.2 바람 기준 띠 4개 · 각각 제한선에서 바깥쪽 (|안쪽 끝| = 제한, 0.92.2 그림 m/s)', [numel(Pc), sort(min(abs(yc), [], 2))'], [4 5 8 8 15], 1e-9);
check('v0.81 공문서 날짜 표기 (= HTML ofcDate): 2026. 12. 4. · 24시각제 · 날짜 아닌 글 그대로', double([strcmp(ftdate('2026-12-04'), '2026. 12. 4.'), strcmp(ftdate(datenum(2026, 1, 5, 9, 5, 0), true), '2026. 1. 5. 09:05'), strcmp(ftdate('2026-12-04T13:07', true), '2026. 12. 4. 13:07'), strcmp(ftdate('12월 첫 주'), '12월 첫 주')]), [1 1 1 1], 0);
check('v0.66 착륙 바람 그림 구간 = 경로 · 높이 그림 구간 (진입 EOR − 216 m → 끝) · HTML plotRange 대조 통과', [Iw.range.i0 Iw.range.i1 double(isequal(Iw.rangeMatch, true))], [Is.range.i0 Is.range.i1 1], 0);
check('v0.66 착륙 바람 그림 가로 범위 = 그 구간 (접지 기준 s)', Iw.xrange, D.grid.t([Is.range.i0 Is.range.i1])' - D.grid.t(D.landings(1).touchdown.i), 1e-9);
fw = figure('Visible', vis); Iwt = fta_draw_graph(fw, D, 'wind', 'to', 1); Ist = fta_draw_graph(figure('Visible', vis), D, 'side', 'to', 1); close all;
check('v0.66 이륙 바람 그림 구간 = 자동이륙 시작 → 반대쪽 EOR + 216 m (경로 그림과 같음)', [Iwt.range.i0 Iwt.range.i1 double(isequal(Iwt.rangeMatch, true))], [Ist.range.i0 Ist.range.i1 1], 0);
fv = figure('Visible', vis);
same('0.92.2 착륙 바람 오른쪽 축: 위 칸 대기속도 km/h · 아래 칸 RALT m (예전 ÷ 10 없음)', strjoin({Iw.legend{1}{end}, Iw.legend{2}{end}, Iw.right{1}.name, Iw.right{2}.name}, '|'), ...
  '대기속도 (EAS, km/h, 오른쪽 축)|RALT (m, 오른쪽 축)|대기속도 (EAS, km/h, 오른쪽 축)|RALT (m, 오른쪽 축)');
Iw = fta_draw_graph(fv, D, 'wind', 'to', 1);
check('v0.50 이륙 바람: RALT 없음 (두 칸 오른쪽 축 = 대기속도) · 제한 0 이면 선 없음', [any(strcmp([Iw.legend{:}], 'RALT (m, 오른쪽 축)')), numel(Iw.limits), double(strcmp(Iw.right{2}.name, Iw.right{1}.name))], [0 0 1], 0);
close(fv);

% --- v0.51: ESICD → 분해능 표 (fta_esicd) · 기체 프로필 읽기 · 기록과 비교 (fta_profile)
fi = fullfile(tmp, 'esicd.csv'); fid = fopen(fi, 'w', 'n', 'UTF-8');
fprintf(fid, 'ESICD rev C\n\nMessage,Field Name,Resolution,Units,Offset,Min,Max\nM1,RAD_ALT,0.25,m,0,0,1000\nM1,EAS,1,km/h,0,0,500\nM2,PITCH,0.01,deg,0,-90,90\nM3,PITCH,0.02,deg,0,-90,90\nM4,"FUEL, L",0.5,kg,10,0,2000\nM5,RAD_ALT,0.25,m,0,0,1000\nM5,BAD,x,,,,\n');
fclose(fid);
fo = fullfile(tmp, 'resolution_table.csv');
Te = fta_esicd(fi, fo);
same('v0.51 ESICD: 제목 줄 건너 머리줄 · 이름 열 · 분해능 열', [Te.nameCol ' / ' Te.kCol], 'Field Name / Resolution');
same('v0.51 ESICD: 분해능 표 = FUEL, L · RAD_ALT (중복은 한 줄, 분해능 1 · 글자 뺌)', strjoin(sort({Te.list.name}), '|'), 'FUEL, L|RAD_ALT');
check('v0.51 ESICD: 분해능 값 · 오프셋 · 최대', [Te.list(strcmp({Te.list.name}, 'RAD_ALT')).res, Te.list(strcmp({Te.list.name}, 'FUEL, L')).offset, Te.list(strcmp({Te.list.name}, 'RAD_ALT')).max], [0.25 10 1000], 0);
check('v0.51 ESICD: 메시지마다 다른 PITCH → 충돌 목록 · 뺀 줄 수 (1 · 글자)', [numel(Te.conflicts), Te.conflicts(1).res, Te.one, Te.bad], [1 0.01 0.02 1 1], 0);
tx = fta_readtext(fo); tc = fta_readtext(fullfile(tmp, 'resolution_table_conflicts.csv'));
same('v0.51 ESICD 저장: 머리줄 (HTML 분해능 표 가져오기와 같은 이름) · 따옴표 · 충돌 파일', iff(strncmp(tx, 'Field Name,Resolution,', 22) && ~isempty(strfind(tx, '"FUEL, L",0.5,kg,10')) && ~isempty(strfind(tc, 'PITCH,0.01/0.02,M2|M3')), 'ok', tx), 'ok');
pj = fullfile(tmp, 'aircraft_profile.json'); fid = fopen(pj, 'w', 'n', 'UTF-8');
fprintf(fid, '{"type":"flight-test-analyzer-profile","name":"시험기","rev":3,"saved":"2026-12-08T10:00:00Z","appVersion":"0.51.0","cfg":{"wlCross":8,"wlHead":15,"wlTail":5,"toHeight":15},"mapping":{"res":{"RAD_ALT":0.25,"rad_alt (m)":0.5,"Q\\"X":2}}}');
fclose(fid);
fi2 = fullfile(tmp, 'esicd2.csv'); fid = fopen(fi2, 'w', 'n', 'UTF-8'); fprintf(fid, 'Mnemonic\tLSB\nA\t1/1024\nB\t2^-7\nC\t180/2^15\nD\t0,5\n'); fclose(fid);
T2 = fta_esicd(fi2);
check('v0.51.1 ESICD 분해능 글자 해석 (HTML 과 같음): 1/1024 · 2^-7 · 180/2^15 · 0,5', [T2.list.res], [1/1024, 2^-7, 180/2^15, 0.5], 1e-15);
fa = fullfile(tmp, 'esicd.accdb'); fid = fopen(fa, 'w'); fwrite(fid, uint8(0)); fclose(fid); ea = '';
try, fta_esicd(fa); catch e, ea = e.identifier; end %#ok<NOCOM>
same('v0.51.1 ESICD Access: Octave · Windows 아닌 곳은 HTML 로 가져오라는 오류', ea, 'fta:access');
[Pf, Dp] = fta_profile(pj, D);
same('v0.51 프로필: 이름 · 판', sprintf('%s 판 %d', Pf.name, Pf.rev), '시험기 판 3');
same('v0.51 프로필: 분해능 표 (열 이름 그대로 · 따옴표 이스케이프)', strjoin(arrayfun(@(e) sprintf('%s=%g', e.name, e.res), Pf.res, 'UniformOutput', false), '|'), 'RAD_ALT=0.25|rad_alt (m)=0.5|Q"X=2');
check('v0.51 프로필 ↔ 기록: 이름 · 판 다름 · 설정 차이 있음 · D.cfg 바뀜', [Pf.sameRev, size(Pf.diff, 1) > 0, Dp.cfg.wlCross], [0 1 8], 0);
Iw = fta_draw_graph(figure('Visible', vis), Dp, 'wind', 'to', 1); close(gcf);
check('v0.51 프로필 설정으로 그래프: 바람 제한 빨간 선 설정 −8 −5 8 15 m/s (예전 프로필) → 0.92.2 그림 m/s 그대로', Iw.limits, [-8 -5 8 15], 1e-9);

% --- v0.74: 연료 소모 (fta_fuel) — HTML fuel.js 가 만든 예제 (tests/make_fuel.js) 와 같은 값
Df = fta_read(fullfile(here, 'examples', 'fuel_record.json'), fullfile(here, 'examples', 'fuel_grid.csv'));
Ff = fta_fuel(Df);
same('v0.74 연료: 비행 전체 근거 = 이착륙에 이어진 자동이륙 · 자동착륙 구간', Ff.window.basis, 'mode');
check('v0.74 연료: 시작 = 이륙에 이어진 자동이륙 구간 (지상 점검 100~104 s 는 안 씀) · 끝 = 착륙에 이어진 자동착륙 구간 다음 칸', [Ff.window.t0 Ff.window.t1], [30250.5 32160.5], 1e-9);
Df2 = Df; Df2.takeoffs = Df.takeoffs([]); Df2.landings = Df.landings([]);
[okF, Tf] = fta_compare(Df2, struct('takeoffs', struct([]), 'landings', struct([]), 'fuel', Ff), 'Quiet', true);
if istable_(Tf), nT = height(Tf); else, nT = numel(Tf); end
check('v0.74 연료 ↔ HTML 기록 results.fuel: 밀도 · 구간 · 비행 전체 · 체계모드 4줄 29 항목 모두 허용 범위 안', [okF nT], [1 29], 0);
check('v0.74 연료: 비행 전체 kg/h · 소모 kg · 연료량 감소 = HTML (CSV 4자리 안)', [Ff.rows(1).kgh Ff.rows(1).kg Ff.rows(1).gauge], [234.2794 123.6149 125.1442], 2e-4);
check('v0.74 연료: 연료량으로 본 15 °C 밀도 = HTML 809.7117', Ff.rho15Gauge, 809.7117, 1e-3);
mf = contract_missing(Df.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('v0.74 연료: 기록 약속 results.fuel 빠짐 없음 (window.end → xEnd 이름 바뀜 처리)', strjoin(mf(strncmp(mf, 'results.fuel', 12)), ','), '');
F8 = fta_fuel(Df, 'Rho15', 820);
check('v0.74 연료: Rho15 820 → 소모량이 ρ820/ρ800 (25 °C 근처) 만큼 늘어남 (2.4~2.6 %)', [F8.rho15, F8.rows(1).kg / Ff.rows(1).kg > 1.024 && F8.rows(1).kg / Ff.rows(1).kg < 1.026], [820 1], 1e-12);
% 손계산: 360 L/h · 35 °C 한 시간 → 360 × ρ(35) / 1000, ρ(35) = 800·exp(−a·20·(1 + 0.8·a·20)), a = 594.5418/800²
Gh = struct('t', (0:3600)', 'N', 3601, 'dt', 1, 'hz', 1, 'v', struct('ff', 360 * ones(3601, 1), 'fuel_t', 35 * ones(3601, 1), 'sysmode', ones(3601, 1)), 'unit', struct('ff', 'L/h'));
Dh = struct('grid', Gh, 'cfg', struct('fuelRho15', 800), 'takeoffs', struct([]), 'landings', struct([]), 'record', struct());
Fh = fta_fuel(Dh); ah = 594.5418 / 800^2; rh = 800 * exp(-ah * 20 * (1 + 0.8 * ah * 20));
check('v0.74 연료 손계산: 360 L/h · 35 °C 한 시간 = 360 × ρ(35)/1000 kg (체계모드 한 줄, 비행 전체 없음)', [numel(Ff.rows) > 1, numel(Fh.rows), Fh.rows(1).kgh, Fh.rows(1).kg, Fh.rows(1).rho], [1, 1, 360 * rh / 1000, 360 * rh / 1000, rh], 1e-9);
qg = 100 - (0:10)'; qg(10:11) = NaN;
check('0.89.1 연료량 끝 칸 빈 칸 (HTML fuelGaugeAtOn 과 같음): t 10 → 값 있는 마지막 8 s · t 20 → NaN · t 5 → 창 3 s 중앙값', [gaugeat(qg, (0:10)', 1, 5, 10), gaugeat(qg, (0:10)', 1, 5, 20), gaugeat(qg, (0:10)', 1, 5, 5)], [92 NaN 95], 1e-12);
Dn = Dh; Dn.grid.v = rmfield(Dn.grid.v, 'ff');
check('v0.74 연료: 유량 열 없음 → []', isempty(fta_fuel(Dn)), 1, 0);
ffg = fta_plot_fuel(Ff, 'Visible', vis, 'Quiet', true, 'Png', fullfile(tmp, 'fuel.png'));
check('v0.88 체계모드별 연료 그림: 2칸 (평균 kg/h · 소모 kg) · 그림 파일', [numel(findobj(ffg, 'type', 'axes', '-not', 'tag', 'legend')), exist(fullfile(tmp, 'fuel.png'), 'file') > 0], [2 1], 0);
txtF = evalc('close(fta_plot_fuel(Ff, ''Visible'', ''off''));'); close(ffg);
iM = find(strcmp({Ff.rows.kind}, 'mode'), 1);
check('v0.88 체계모드별 연료 표: 평균 kg/h 열 · 체계모드 줄의 평균 kg/h 값', [~isempty(strfind(txtF, '평균 kg/h')), ~isempty(strfind(txtF, sprintf('%.1f', Ff.rows(iM).kgh))), ~isempty(strfind(txtF, '체계모드 합계'))], [1 1 1], 0);

% --- v0.75: 비행 성능 (fta_perf) — HTML perf.js 가 만든 예제 (tests/make_perf.js) 와 같은 값
Dp = fta_read(fullfile(here, 'examples', 'perf_record.json'), fullfile(here, 'examples', 'perf_grid.csv'));
Pp = fta_perf(Dp);
[okP, Tp] = fta_compare(Dp, struct('takeoffs', struct([]), 'landings', struct([]), 'perf', Pp), 'Quiet', true);
if istable_(Tp), nP = height(Tp); else, nP = numel(Tp); end
check('v0.75 비행 성능 ↔ HTML 기록 results.perf: 대기 · 순항 2 · 상승 · 칸 14 · 상승한도 · 하강 · 엔진 4, 85 항목 모두 허용 범위 안', [okP nP], [1 85], 0);
check('v0.75 비행 성능: 상승한도 (중량 환산) · 최대 비항속 TAS · 공중 표준대기 온도 차 = HTML (기록 4자리 안)', ...
  [Pp.climb.ceiling.service Pp.climb.ceiling.absolute Pp.climb.ceiling.weightCorrected Pp.bestCruise Pp.atmosphere.isaDevMean], [2255.1154 2490.9042 1 200 8.074], 2e-4);
same('v0.75 비행 성능: TAS · 상승률 근거', [Pp.tasSource ' / ' Pp.rocSource], 'EAS ÷ √σ / 기압고도 미분 (±1 s)');
mp = contract_missing(Dp.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('v0.75 비행 성능: 기록 약속 results.perf 빠짐 없음', strjoin(mp(strncmp(mp, 'results.perf', 12)), ','), '');
% 손계산 (HTML 단위 시험과 같은 비행): 상승 dh/dt = 5 − 0.002h (0 ~ 1200 s) → 순항 TAS 180 · 36 kg/h 대신 유량 없음 → 하강 −3 m/s
tq = (0:2700)'; h1 = 2500 * (1 - exp(-2.4));
hq = (tq <= 1200) .* 2500 .* (1 - exp(-0.002 * tq)) + (tq > 1200 & tq < 2400) * h1 + (tq >= 2400) .* (h1 - 3 * (tq - 2400));
vq = (tq <= 1200) .* (5 - 0.002 * hq) + (tq >= 2400) * -3;
Tq = 288.15 - 0.0065 * hq; dq = (1 - 2.25577e-5 * hq) .^ 5.25588;
Vq = struct('alt_msl', hq, 'vs', vq, 'tas', 150 * (tq <= 1200) + 180 * (tq > 1200 & tq < 2400) + 160 * (tq >= 2400), 'thr', 90 * (tq <= 1200) + 60 * (tq > 1200 & tq < 2400) + 20 * (tq >= 2400), ...
  'rpm', 2000 * sqrt(Tq / 288.15), 'trq', 100 * dq);
Dq = struct('grid', struct('t', tq, 'N', 2701, 'dt', 1, 'hz', 1, 'v', Vq, 'unit', struct()), 'cfg', struct(), 'takeoffs', struct([]), 'landings', struct([]), 'record', struct());
Pq = fta_perf(Dq);
check('v0.75 비행 성능 손계산: 상승률 = 5 − 0.002h → 실용 상승한도 (5 − 0.508)/0.002 = 2246 m · 절대 2500 m · 외삽', ...
  [Pq.climb.ceiling.service Pq.climb.ceiling.absolute Pq.climb.ceiling.extrapolated numel(Pq.climb.bins)], [2246 2500 1 14], 1e-6);
check('v0.75 비행 성능 손계산: 순항 1 구간 (1201~2399 s) · 연료 없음 → 비항속 NaN · 하강 3 m/s · 활공비 (160/3.6)/3', ...
  [numel(Pq.cruise) Pq.cruise(1).t0 Pq.cruise(1).t1 isnan(Pq.cruise(1).srAir) Pq.descent(1).rate Pq.descent(1).glide], [1 1201 2399 1 3 160 / 3.6 / 3], 1e-9);
check('v0.75 비행 성능 손계산: 엔진 스로틀 20 · 60 · 90 · 보정 회전수 2000 · 보정 토크 100', [[Pq.engine.thr]; [Pq.engine.rpmC]; [Pq.engine.trqC]], [20 60 90; 2000 2000 2000; 100 100 100], 1e-6);
Dz = Dq; Dz.grid.v = rmfield(Dz.grid.v, 'alt_msl');
check('v0.75 비행 성능: 고도 열 없음 → []', isempty(fta_perf(Dz)), 1, 0);
fp = fta_plot_perf(Pp, 'Png', fullfile(tmp, 'perf.png'), 'Quiet', true);
check('v0.75 비행 성능 그래프: 4칸 (순항 · 상승 · 회전수 · 토크) · 그림 파일', [numel(findobj(fp, 'type', 'axes', '-not', 'tag', 'legend')), exist(fullfile(tmp, 'perf.png'), 'file') > 0], [4 1], 0);
check('v0.77 범례: 비행 성능 그림 자료를 가리지 않음', ftlegend('clash', fp), 0, 0);
txtP = evalc('fta_plot_perf(Pp, ''Visible'', ''off'', ''Png'', '''');');
check('v0.75 비행 성능 표 출력: 순항 · 상승 칸 · 상승한도 (중량 환산) · 엔진', [~isempty(strfind(txtP, '순항 2 구간')), ~isempty(strfind(txtP, '상승 칸 14')), ~isempty(strfind(txtP, '실용 상승한도 2255 m')), ~isempty(strfind(txtP, '(중량 환산)')), ~isempty(strfind(txtP, '엔진 추세 4 칸'))], [1 1 1 1 1], 0);

% --- v0.78: GNSS 품질 (fta_gnss) — HTML gnss.js 가 만든 예제 (tests/make_gnss.js) 와 같은 값
Dg = fta_read(fullfile(here, 'examples', 'gnss_record.json'), fullfile(here, 'examples', 'gnss_grid.csv'));
Qg = fta_gnss(Dg);
check('v0.78 GNSS: 나쁜 구간 3 (위성 5 · HDOP 3.2 · 위성 4, 한 칸 0.5 s 는 뺌) · 나쁜 시간 131 s · 판단 못 한 칸 10 s', [numel(Qg.segs), Qg.badDur, Qg.cover], [3, 131, 1 - 20 / 2401], 1e-9);
check('v0.78 GNSS: 이륙 활주 HDOP 1.4 → σ = 1.5 × 1.4 · 착륙 활주 HDOP 3.2 · 나쁨 20 s → σ = 1.5 × 3.2', [Qg.takeoffs(1).uPos, Qg.landings(1).badDur, Qg.landings(1).uPos], [2.1, 20, 4.8], 1e-9);
Dg2 = Dg; Dg2.takeoffs = Dg.takeoffs([]); Dg2.landings = Dg.landings([]);
[okG, Tg] = fta_compare(Dg2, struct('takeoffs', struct([]), 'landings', struct([]), 'gnss', Qg), 'Quiet', true);
if istable_(Tg), nT = height(Tg); else, nT = numel(Tg); end
check('v0.78 GNSS ↔ HTML 기록 results.gnss · 이착륙 gnss: 24 항목 모두 허용 범위 안', [okG nT], [1 24], 0);
mg = contract_missing(Dg.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('v0.78 GNSS: 기록 약속 results.gnss · 이착륙 gnss 빠짐 없음', strjoin(mg(~cellfun('isempty', strfind(mg, 'gnss'))), ','), '');
Dg3 = Dg; Dg3.grid.v = rmfield(Dg3.grid.v, {'nsat', 'hdop'});
check('v0.78 GNSS: 위성 수 · HDOP 열 없음 → []', isempty(fta_gnss(Dg3)), 1, 0);
Dg4 = Dg; Dg4.grid.v = rmfield(Dg4.grid.v, 'nsat'); Dg4.cfg.gnssMaxHdop = 5; Qg4 = fta_gnss(Dg4);
check('v0.78 GNSS: HDOP 열만 · 기준 HDOP 5 → 나쁜 구간 없음, 착륙 σ 는 그대로 HDOP 배', [numel(Qg4.segs), Qg4.badDur, Qg4.landings(1).uPos, Qg4.has.nsat], [0, 0, 4.8, 0], 1e-9);

% --- 0.94.1: 명령 추종 오차 · 조종방식 전환 과도응답 (fta_cmdresp) — HTML cmdresp.js 가 만든 예제 (tests/make_cmdresp.js) 와 같은 값
Dc = fta_read(fullfile(here, 'examples', 'cmdresp_record.json'), fullfile(here, 'examples', 'cmdresp_grid.csv'));
Rc = fta_cmdresp(Dc);
same('0.94.1 명령 추종: 오차 신호 고도 · 속도 · 방위 · 피치 (CAS 로 짝) · 공중 칸만', strjoin({Rc.errors.key}, ','), 'e:alt,e:spd,e:hdg,e:pitch');
check('0.94.1 명령 추종: 공중 2400 칸 (속도는 명령 빈 칸 50 뺌) · 허용 15 m · 피치 오차 최대 5°', [Rc.errors(1).n, Rc.errors(2).n, Rc.errors(1).tol, Rc.errors(4).max], [2400, 2350, 15, 5], 1e-9);
check('0.94.1 명령 추종: 방위 오차는 ±180° 안 (358° → 2° 넘어도)', all(abs(Rc.errors(3).e(isfinite(Rc.errors(3).e))) <= 180), 1, 0);
Mc = Rc.modeTrans;
check('0.94.1 조종방식 전환: 1→2 · 2→4 · 4→2 · 2→5 (0.6 s 튄 3 은 무시) · 시각 150 · 300 · 310 · 450 s', [[Mc.rows.from]; [Mc.rows.to]; [Mc.rows.t0] - 50000], [1 2 4 2; 2 4 2 5; 150 300 310 450], 1e-9);
check('0.94.1 조종방식 전환: 300 s 창은 다음 전환에서 끊김 (10 s) · 150 s 피치 +5° · 300 s 롤 정착 3.4 s', [Mc.rows(2).cut, Mc.rows(2).dur, Mc.rows(1).dPitch, Mc.rows(2).setRoll], [1, 10, 5, 3.4], 1e-6);
same('0.94.1 조종방식 전환 판정: 피치 상한 4° → 150 s 부적합, 롤 상한 25° → 나머지 적합', strjoin({Mc.rows.verdict}, ','), '부적합,적합,적합,적합');
[okC, Tc] = fta_compare(Dc, struct('takeoffs', struct([]), 'landings', struct([]), 'cmdresp', Rc), 'Quiet', true);
if istable_(Tc), nT = height(Tc); else, nT = numel(Tc); end
check('0.94.1 명령 추종 ↔ HTML 기록 results.cmdresp: 80 항목 모두 허용 범위 안', [okC nT], [1 80], 0);
mc = contract_missing(Dc.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('0.94.1 명령 추종: 기록 약속 results.cmdresp 빠짐 없음', strjoin(mc(~cellfun('isempty', strfind(mc, 'cmdresp'))), ','), '');
fcg = fta_plot_cmdresp(Rc, 'D', Dc, 'Visible', vis, 'Quiet', true, 'Png', fullfile(tmp, 'cmdresp.png'));
check('0.94.1 명령 오차 그림: 칸 4 · 허용 띠 4 · PNG', [numel(findobj(fcg, 'type', 'axes', '-not', 'tag', 'legend')) >= 4, numel(findall(fcg, 'type', 'patch')), exist(fullfile(tmp, 'cmdresp.png'), 'file') == 2], [1 4 1], 0); close(fcg);
txtC = evalc('close(fta_plot_cmdresp(Rc, ''D'', Dc, ''Visible'', ''off''));');
check('0.94.1 조종방식 전환 표 출력: 4 줄 · 부적합 · 속도 기준 열', [numel(strfind(txtC, ' → ')), ~isempty(strfind(txtC, '부적합')), ~isempty(strfind(txtC, '속도 변화는 cas 기준'))], [4 1 1], 0);
Dc2 = Dc; Dc2.grid.v = rmfield(Dc2.grid.v, {'cmd_alt', 'cmd_spd', 'cmd_hdg', 'cmd_pitch'});
check('0.94.1 명령 열 없음 → 오차 없음, 전환은 그대로', [numel(fta_cmdresp(Dc2).errors), numel(fta_cmdresp(Dc2).modeTrans.rows)], [0 4], 0);
Dc3 = Dc2; Dc3.grid.v = rmfield(Dc3.grid.v, 'mode');
check('0.94.1 명령 짝도 조종방식도 없음 → []', isempty(fta_cmdresp(Dc3)), 1, 0);
% --- 0.94.2: 공중 정의 한 곳 (HTML cmdAirOn) · 명령 짝 표 = HTML (fta_cmdpairs.json) · 각도 감기 한 곳
Dc4 = Dc; Dc4.grid.phase = repmat({'unk'}, Dc.grid.N, 1); R4 = fta_cmdresp(Dc4);
check('0.94.2 WOW 없음(구간이 모두 미상) → 오차 통계는 모든 칸 (공중 2400 → 값 있는 칸 전부)', [R4.errors(1).n, R4.errors(1).n == sum(isfinite(R4.errors(1).e)), R4.errors(1).n > Rc.errors(1).n], [sum(isfinite(R4.errors(1).e)) 1 1], 0);
Dc5 = Dc; ph5 = Dc.grid.phase(:); ph5(strcmp(ph5, 'air') & (1:numel(ph5))' <= 2000) = {'unk'}; Dc5.grid.phase = ph5; R5 = fta_cmdresp(Dc5);
check('0.94.2 비행 중 미상 칸은 뺌 (일부만 미상이면 공중 칸만)', R5.errors(1).n < Rc.errors(1).n, 1, 0);
PPc = cmdpairs();
same('0.94.2 명령 짝 표 = HTML cmdresp.js (10 짝 · 속도 응답 차례 · 도움날개 · 허용 키)', sprintf('%d %s %s %s', numel(PPc), strjoin(PPc(2).acts, ','), PPc(9).name, PPc(5).tol), '10 cas,eas,tas,gs 도움날개 cmdTolAtt');
check('0.94.2 ang180 = HTML: 181 → −179 · −181 → 179 · ±180 → 180 · 540 → 180', ang180([181 -181 180 -180 540]), [-179 179 180 180 180], 1e-12);

% --- v0.79: 시험 계획 대비 실적 (fta_plan) — HTML plan.js 가 만든 예제 (tests/make_plan.js) 와 같은 값
Dl = fta_read(fullfile(here, 'examples', 'plan_record.json'), fullfile(here, 'examples', 'plan_grid.csv'));
Pl = fta_plan(Dl);
same('v0.79 계획: TP-1 완료 · TP-2 부족 (100 s < 120 s) · TP-3 완료 (방식 5) · TP-4 미실시 (방식 3 에는 260 없음) · TP-5 미실시', strjoin({Pl.rows.status}, ','), '완료,부족,완료,미실시,미실시');
check('v0.79 계획: 완료 2 · 부족 1 · 미실시 2 · 읽기 오류 1 · TP-2 유지 100 s · TP-5 가장 가까운 k > 1', [Pl.done, Pl.short, Pl.none, numel(Pl.errs), Pl.rows(2).best, Pl.rows(5).nearK > 1], [2 1 2 1 100 1], 1e-9);
[okL, Tl] = fta_compare(Dl, struct('takeoffs', struct([]), 'landings', struct([]), 'plan', Pl), 'Quiet', true);
if istable_(Tl), nT = height(Tl); else, nT = numel(Tl); end
check('v0.79 계획 ↔ HTML 기록 results.plan: 43 항목 모두 허용 범위 안', [okL nT], [1 43], 0);
ml = contract_missing(Dl.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('v0.79 계획: 기록 약속 results.plan 빠짐 없음', strjoin(ml(strncmp(ml, 'results.plan', 12)), ','), '');
Pl2 = fta_plan(Dl, 'Plan', sprintf('id,alt,eas\nQ,1000,200'));
check('v0.79 계획: Plan 글로 바꿔 넣기 (영문 머리 · 기본 허용 30 m · 5 km/h · 10 s) → 완료 1', [numel(Pl2.rows), Pl2.done, Pl2.rows(1).altTol, Pl2.rows(1).spdTol, Pl2.rows(1).dur], [1 1 30 5 10], 0);
Dl3 = Dl; Dl3.cfg.testPlan = '';
check('v0.79 계획: 계획 없음 → []', isempty(fta_plan(Dl3)), 1, 0);
fl = fta_plot_plan(Pl, 'Visible', vis, 'Quiet', true, 'D', Dl, 'Png', fullfile(tmp, 'plan.png'));
check('v0.79 비행 범위 그림: 상자 5 + 자료 점 · 상태 범례 3 · 그림 파일', [numel(findobj(fl, 'type', 'line')) >= 6, exist(fullfile(tmp, 'plan.png'), 'file') > 0], [1 1], 0);
close(fl);

% --- v0.89.1: 긴 샘플 (HTML '긴 샘플 (모든 열)', 76분 · 모든 열) — tests/make_long.js 가 HTML 로 만든 예제
D5 = fta_read(fullfile(here, 'examples', 'long_record.json'), 'auto');
check('긴 샘플: 5 Hz 공통 시간축 자동으로 찾음 · 행 수 = 기록 · 이륙 1 · 착륙 1 · 신호 57 (0.92.0 임무장비 1~4 열 더함)', [D5.grid.hz, D5.grid.N == D5.gridInfo.points, numel(D5.takeoffs), numel(D5.landings), numel(D5.grid.keys)], [5 1 1 1 57], 0);
check('긴 샘플: 비행시간 75분 넘음', (D5.grid.t(end) - D5.grid.t(1)) / 60 > 75, 1, 0);
C5 = fta_recompute(D5);
[ok5, T5] = fta_compare(D5, C5, 'Quiet', true);
if istable_(T5), n5 = height(T5); else, n5 = numel(T5); end
check('긴 샘플 ↔ HTML 기록: 이착륙 · 연료 · 비행 성능 · GNSS · 명령 추종 478 항목 모두 허용 범위 안', [ok5 n5], [1 478], 0);
check('긴 샘플: 연료 6 줄 (비행 전체 + 체계모드 5) · GNSS 나쁜 구간 1 · 순항 구간 있음', [numel(C5.fuel.rows), sum(strcmp({C5.fuel.rows.kind}, 'mode')), numel(C5.gnss.segs), numel(C5.perf.cruise) > 0], [6 5 1 1], 0);
m5 = contract_missing(D5.record, fta_readtext(fullfile(here, 'fta_contract.json')));
same('긴 샘플: 기록 약속 필드 빠짐 없음', strjoin(m5, ','), '');
f5 = fta_plot_fuel(C5.fuel, 'Visible', vis, 'Quiet', true); close(f5);

% --- 0.90.6: 연료량 열 → 동체 탱크 · 총 연료량 = 좌 + 우 + 동체 (HTML 0.90.6 과 같음)
Gq = struct('t', (0:9)', 'N', 10, 'keys', {{'fuel_l', 'fuel_r', 'fuel'}}, 'v', struct('fuel_l', 10 * ones(10, 1), 'fuel_r', 11 * ones(10, 1), 'fuel', 5 * ones(10, 1)), ...
  'unit', struct('fuel_l', 'kg', 'fuel_r', 'kg', 'fuel', 'kg'), 'head', struct('fuel_l', '연료량 좌측[kg]', 'fuel_r', '연료량 우측[kg]', 'fuel', '연료량[kg]'));
ws = warning('off', 'fta:fuelc'); Gq = gridfuel(Gq, struct()); warning(ws);
check('0.90.6 좌 · 우 탱크 + 연료량 열 → 연료량 동체 (5), 총 연료량 = 10 + 11 + 5', [Gq.fuelMoved, isfield(Gq.v, 'fuel_c') && Gq.v.fuel_c(1) == 5, Gq.v.fuel(1), sum(strcmp(Gq.keys, 'fuel'))], [1 1 26 1], 0);
same('0.90.6 총 연료량 이름', Gq.head.fuel, '총 연료량 (좌 + 우 + 동체 합성)[kg]');
Gs = struct('t', (0:9)', 'N', 10, 'keys', {{'fuel_l', 'fuel_r', 'fuel'}}, 'v', struct('fuel_l', 10 * ones(10, 1), 'fuel_r', 11 * ones(10, 1), 'fuel', 21 * ones(10, 1)), ...
  'unit', struct('fuel_l', 'kg', 'fuel_r', 'kg', 'fuel', 'kg'), 'head', struct('fuel_l', '연료량 좌측[kg]', 'fuel_r', '연료량 우측[kg]', 'fuel', '총 연료량 (좌 + 우 합성)[kg]'));
Gs = gridfuel(Gs, struct());
check('0.90.6 HTML 이 합성한 총 연료량은 동체 탱크로 옮기지 않음 (좌 + 우 = 21)', [Gs.fuelMoved, isfield(Gs.v, 'fuel_c'), Gs.v.fuel(1)], [0 0 21], 0);
% --- 0.90.7: 연료 탱크 규칙 한 곳 (private/fueltanks.m = HTML params.js fuelTanksOn) — 32가지 조합
KS = {'fuel_l', 'fuel_c', 'fuel_r', 'fuel', 'deice'}; bd7 = {};
for m = 0:31
  on = KS(bitand(m, 2 .^ (0:4)) > 0); hz = @(k) any(strcmp(on, k)); F = fueltanks(on);
  tk = {'fuel_l', 'fuel_c', 'fuel_r'}; tk = tk(cellfun(hz, tk)); ga = tk; if isempty(ga) && hz('fuel'), ga = {'fuel'}; end
  wt = ga; if hz('deice'), wt{end + 1} = 'deice'; end
  ok = F.fusFromFuel == (hz('fuel') && ~hz('fuel_c') && (hz('fuel_l') || hz('fuel_r'))) && isequal(F.tanks, tk) && isequal(F.gauge, ga) && F.synth == (numel(tk) >= 2) && isequal(F.weight, wt);
  if ~ok, bd7{end + 1} = strjoin(on, '+'); end %#ok<AGROW>
end
same('0.90.7 연료 탱크 규칙: 32가지 조합 (동체로 옮김 · 게이지 · 합성 · 중량 항목)', strjoin(bd7, ','), '');
F7 = fueltanks({'deice', 'fuel_r', 'fuel_c', 'fuel_l'}); F8 = fueltanks({'fuel', 'deice'}, 'FUS TANK QTY'); F9 = fueltanks({'fuel', 'fuel_l'}, '', true);
same('0.90.7 중량 항목 이름 · 합 차례', [strjoin(F7.names, ' + ') ' / ' strjoin(F7.sum, ',')], '연료 좌 + 연료 동체 + 연료 우 + 제빙액 / fuel_l,fuel_r,fuel_c');
check('0.90.7 이름에 FUS 인 전체 열 → 동체, 합성한 총 연료량은 그대로', [F8.fusFromFuel, F9.fusFromFuel], [1 0], 0);
% --- 0.90.8: HTML fuelTanksOn 결과(examples/fueltanks_rule.json, make_fueltanks.js)와 한 줄씩 직접 대조 · 합계 열
Jf = jsondecode(fta_readtext(fullfile(ex, 'fueltanks_rule.json'))); Cf = Jf.cases; c2s = @(x) strjoin(reshape(cellstr(x), 1, []), ','); bd8 = {};
for q = 1:numel(Cf)
  cq = Cf(q); hv = {}; if iscell(cq.has) || ischar(cq.has), hv = reshape(cellstr(cq.has), 1, []); end
  F = fueltanks(hv, cq.name, cq.synth); ok = F.fusFromFuel == cq.fusFromFuel && F.fuelTotal == cq.fuelTotal && F.synth == cq.isSynth;
  for f = {'tanks', 'gauge', 'sum', 'weight', 'names'}
    w = cq.(f{1}); if isempty(w), w = ''; else, w = c2s(w); end
    g = F.(f{1}); if isempty(g), g = ''; else, g = c2s(g); end
    ok = ok && strcmp(g, w);
  end
  if ~ok, bd8{end + 1} = sprintf('%s/%s', c2s([hv {'-'}]), cq.name); end %#ok<AGROW>
end
same(sprintf('0.90.8 연료 탱크 규칙 HTML ↔ MATLAB 직접 대조 %d 경우 (탱크 조합 32 × 열 이름 · 합성)', numel(Cf)), strjoin(bd8, ' ; '), '');
% --- 0.90.9: 이름표 글 풀이 한 곳 (private/enumtable.m, HTML core.js enumTable 과 같은 결과)
Et = enumtable('0x58 자동이륙; 01 = 수동; 3: <b>시험</b>; 3 중복'); es = arrayfun(@(e) sprintf('%s=%s', strjoin(arrayfun(@num2str, e.keys, 'UniformOutput', false), '/'), e.name), Et, 'UniformOutput', false);
same('0.90.9 이름표 풀이 enumtable (16진 · 2진 · 태그 문자 · 중복 키)', strjoin(es, ' ; '), '88/58=자동이륙 ; 1/1=수동 ; 3=b시험/b ; 3=중복');
same('0.90.9 enumname 이 enumtable 을 씀 (같은 키는 앞의 것)', enumname(struct('cfg', struct('modeTable', '3: 시험; 3 중복')), 'mode', 3), '시험');
Gt = struct('t', (0:9)', 'N', 10, 'keys', {{'fuel_l', 'fuel_r', 'fuel'}}, 'v', struct('fuel_l', 10 * ones(10, 1), 'fuel_r', 11 * ones(10, 1), 'fuel', 21 * ones(10, 1)), ...
  'unit', struct('fuel_l', 'kg', 'fuel_r', 'kg', 'fuel', 'kg'), 'head', struct('fuel_l', '연료량 좌측[kg]', 'fuel_r', '연료량 우측[kg]', 'fuel', 'TOTAL FUEL QTY[kg]'));
Gt = gridfuel(Gt, struct('results', struct('signals', struct('fuel', struct('column', 'TOTAL FUEL QTY [kg]')))));
check('0.90.8 전체 합계 열(TOTAL FUEL QTY)은 동체로 옮기지 않음 · 총 연료량 = 좌 + 우 (두 번 더하지 않음)', [Gt.fuelMoved, isfield(Gt.v, 'fuel_c'), Gt.v.fuel(1)], [0 0 21], 0);
% --- 0.90.6: 구간 고르기 (HTML 시간 그래프 '구간 고르기' 카드) · 구간 시간 그래프 · 세로축 제목 = 신호 이름
Rs = fta_segments(D5, 'Sys', '임무', 'Quiet', true); Rm = fta_segments(D5, 'Sys', '임무', 'Mode', '자동임무', 'Quiet', true);
check('0.90.6 구간: 임무 체계모드 8 구간 (연속) · 임무 + 자동임무 1 구간 720 s', [numel(Rs), all([Rs(2:end).i0] == [Rs(1:end-1).i1] + 1), numel(Rm), Rm(1).dur], [8 1 1 720], 1e-9);
same('0.90.6 구간 이름 = 체계모드 · 조종방식', Rm(1).name, '임무 · 자동임무');
[fs, is6] = fta_plot(D5, 'seg', Rs, 1, 'Visible', vis, 'Png', fullfile(tmp, 'seg.png'));
A6 = findobj(fs, 'type', 'axes', '-not', 'tag', 'legend'); yl6 = arrayfun(@(a) get(get(a, 'YLabel'), 'String'), A6, 'UniformOutput', false);
check('0.90.6 구간 시간 그래프: 8칸 · 모든 칸 세로축 제목(신호 이름) · 그림 파일', [numel(is6.panels), numel(A6), sum(cellfun(@isempty, yl6)), exist(fullfile(tmp, 'seg.png'), 'file') > 0], [8 8 0 1], 0); close(fs);
fe = fta_plot(D5, 'evtts', 'ld', 1, 'Visible', vis);
A7 = findobj(fe, 'type', 'axes', '-not', 'tag', 'legend'); yl7 = arrayfun(@(a) get(get(a, 'YLabel'), 'String'), A7, 'UniformOutput', false);
check('0.90.6 이착륙 시간 그래프: 왼쪽 · 오른쪽 모든 축 제목에 신호 이름 · 조종방식 축 = 비행조종방식', [sum(cellfun(@isempty, yl7)), any(strcmp(yl7, '비행조종방식'))], [0 1], 0); close(fe);

keep = getenv('FTA_KEEP');
if ~isempty(keep), copyfile(fullfile(tmp, '*.png'), keep); copyfile(fullfile(tmp, '*.csv'), keep); end
close all;
try, rmdir(tmp, 's'); catch, end %#ok<NOCOM>

fprintf('\n자체 시험: %d 항목 중 %d 통과%s\n', n, n - bad, iff(bad == 0, ', 모두 통과', ''));
ok = bad == 0;

  function check(name, got, want, tol)
    n = n + 1;
    pass = isequal(size(got), size(want)) && all((isnan(got(:)) & isnan(want(:))) | abs(got(:) - want(:)) <= tol);
    report(name, pass, mat2str(got, 10), mat2str(want, 10));
  end
  function same(name, got, want)
    n = n + 1;
    report(name, strcmp(got, want), got, want);
  end
  function report(name, pass, got, want)
    if pass, fprintf('  통과  %s\n', name);
    else, bad = bad + 1; fprintf('  실패  %s: %s (기대 %s)\n', name, got, want);
    end
  end
end

function t = istable_(x), t = isa(x, 'table'); end

function b = encodeFTA1(recText, G)
% HTML mlPayload 와 같은 꼴로 만들기 (시험용)
cols = [{'time_abs_s', 'time_abs_s', 's', 'f8'}; {'phase', 'phase', '', 'f4'}];
for q = 1:numel(G.keys)
  k = G.keys{q}; cols(end + 1, :) = {k, G.head.(k), G.unit.(k), iff(any(strcmp(k, {'lat', 'lon', 'time2'})), 'f8', 'f4')}; %#ok<AGROW>
end
jk = regexprep(cols(:, 1), '^w_', 'w:');      % HTML 의 신호 이름 (공중 추정 바람 'w:ws' 등)
ph = {'taxi', 'to_roll', 'to_air', 'air', 'appr', 'ld_roll', 'unk'};
cj = cell(1, size(cols, 1));
for q = 1:size(cols, 1)
  cj{q} = sprintf('{"key":"%s","head":%s,"unit":%s,"dtype":"%s"}', jk{q}, jsonencode(cols{q, 2}), jsonencode(cols{q, 3}), cols{q, 4});
end
hj = sprintf('{"type":"fta-matlab","v":1,"appVersion":"test","created":"","record":%s,"grid":{"N":%d,"dt":%.17g,"hz":%g,"start":%.17g,"phases":["%s"],"columns":[%s]}}', ...
  recText, G.N, G.dt, G.hz, G.t(1), strjoin(ph, '","'), strjoin(cj, ','));
if exist('OCTAVE_VERSION', 'builtin') > 0, hb = uint8(hj); else, hb = unicode2native(hj, 'UTF-8'); end
pad = zeros(1, ceil((8 + numel(hb)) / 8) * 8 - 8 - numel(hb), 'uint8');
b = [uint8('FTA1'), typecast(uint32(numel(hb)), 'uint8'), hb(:)', pad];
for q = 1:size(cols, 1)
  switch cols{q, 1}
    case 'time_abs_s', a = G.t;
    case 'phase', [~, a] = ismember(G.phase, ph); a = a - 1;
    otherwise, a = G.v.(cols{q, 1});
  end
  if strcmp(cols{q, 4}, 'f8'), a = double(a); else, a = single(a); end
  b = [b, typecast(a(:)', 'uint8')]; %#ok<AGROW>
end
end

function s = clipText(b)
if exist('OCTAVE_VERSION', 'builtin') > 0, java_matrix_autoconversion(true); end
bo = javaObject('java.io.ByteArrayOutputStream');
z = javaObject('java.util.zip.DeflaterOutputStream', bo);
z.write(typecast(b, 'int8')); z.close();
s = sprintf('FTA1Z:%d:%s', numel(b), char(javaMethod('getEncoder', 'java.util.Base64').encodeToString(bo.toByteArray())));
end

function v = fnumT(x)
if ischar(x), v = str2double(x); else, v = double(x); end
end
