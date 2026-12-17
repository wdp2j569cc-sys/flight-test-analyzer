function ST = selftest_compare(ST)
%SELFTEST_COMPARE  fta_selftest 의 한 묶음: HTML 비교 · 이중 계통 · v0.44 기록 · 활주로 · 기록 약속 · 판정 독립 확인 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
ST = stsample(ST); D = ST.D; C = ST.C; X = ST.X; %#ok<NASGU>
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
fm = [tempname() '_record.json']; fid = fopen(fm, 'w', 'n', 'UTF-8'); fprintf(fid, '%s', jsonencode(Rm)); fclose(fid); lastwarn('');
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
end
