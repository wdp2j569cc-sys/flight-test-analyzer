function ST = selftest_basic(ST)
%SELFTEST_BASIC  fta_selftest 의 한 묶음: 손 계산 · 예제 읽기 · 설정 기본값 · USAR · 임무장비 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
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
ST.D = D; ST.C = C; ST.X = X;
end
