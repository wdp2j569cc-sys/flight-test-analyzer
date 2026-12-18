function [ok, T] = fta_compare(D, C, varargin)
%FTA_COMPARE  HTML 결과와 MATLAB 재계산(fta_recompute)이 허용 범위 안에서 같은지 확인.
%
%   [ok, T] = fta_compare(D, C)
%   [ok, T] = fta_compare(D, C, 'Quiet', true, 'Csv', 'compare.csv')
%
%   허용 범위 (기본)
%     거리 [m]       |차이| ≤ 0.1 m + 0.1 %      ('TolDist', [0.1 0.001])
%     시간 [s]       |차이| ≤ 2·dt + 0.01 s      (이륙시작·접지 시각은 원본 샘플로 다듬어 공통 시간축과 조금 다름)
%     강하율 [m/s]   |차이| ≤ 0.005 m/s          ('TolSink', 0.005)
%     속도 [km/h]    |차이| ≤ 2 km/h             ('TolSpeed', 2) — VR · VLOF · V15m (기록에 HTML 속도가 있을 때, v0.60)
%                    HTML 은 원본 신호 · MATLAB 은 공통 시간축이라 조금 다름
%     판정           글자가 같아야 함
%     연료 (v0.74)   비행 전체: 시작 · 끝 0.01 s, 시간 0.01 s, kg/h · 소모량 · 연료량 감소 0.01 + 0.01 % (CSV 반올림)
%                    체계모드: 구간 끝이 HTML(원본 샘플) ↔ MATLAB(공통 시간축) 한 칸 안에서 달라
%                    시간 2·구간수·dt + 0.01 s, 소모량 0.01 + 0.1 % + 최대 kg/h × 2·구간수·dt,
%                    평균 kg/h 0.01 + 0.5 % + 최대 kg/h × 2·구간수·dt ÷ 시간, 연료량 감소는 경계의 중앙값 창도
%                    한 칸씩 밀리므로 최대 kg/h × 4·구간수·dt (v0.89.1: 긴 샘플 5 Hz 예제처럼 공통 시간축이 원본보다 성길 때)
%     비행 성능 (v0.75) 구간 수 · 칸 수는 같아야 함. 시각 2·dt + 0.01 s, 온도 차 0.01 °C, 밀도고도 0.5 m,
%                    비항속거리 · 항속 · 상승률 · 보정 회전수 · 토크 0.001 + 0.2 %, 상승한도 1 m + 0.5 %
%                    (같은 공통 시간축 · 같은 식 — 차이는 기록 4자리 반올림 · 전송 float32 정도)
%     시험 계획 (v0.79) 점 수 · 결과 글자 같아야 함. 유지 시간 · 시작 · 끝 · 평균 · 가까운 정도 0.001 (같은 공통 시간축 · 같은 식)
%     GNSS (v0.78)   구간 수 같아야 함. 위성 수 · HDOP · 시각 · 시간 · 위치 σ 0.001 (같은 공통 시간축 · 같은 식)
%
%   ok = 모든 항목이 범위 안이면 true.
%   T  = 항목별 구조체 배열 (event, item, html, matlab, diff, tol, pass). MATLAB 에서는 표(table).
p = struct('Quiet', false, 'Csv', '', 'TolDist', [0.1 0.001], 'TolSink', 0.005, 'TolSpeed', 2);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
dt = D.grid.dt;
T = struct('event', {}, 'item', {}, 'html', {}, 'matlab', {}, 'diff', {}, 'tol', {}, 'pass', {});

for j = 1:numel(D.takeoffs)
  e = D.takeoffs(j); r = C.takeoffs(j); ev = sprintf('이륙 #%d', e.k);
  T = num(T, ev, '지상활주 거리 [m]', e.rollGS, r.rollGS, dtol(e.rollGS, p.TolDist));
  T = num(T, ev, '이륙 완료까지 거리 [m]', e.totalGS, r.totalGS, dtol(e.totalGS, p.TolDist));
  T = num(T, ev, '지상활주 시간 [s]', e.rollTime, r.rollTime, 2 * dt + 0.01);
  T = txt(T, ev, '지상활주 거리 판정', htmlVerdict(D, ev, '지상활주 거리 (GS 적분)'), r.verdict);
  if isfield(e, 'speeds') && isstruct(e.speeds) && isfield(r, 'vr')         % v0.60: 속도 (fta_speeds)
    ks = iff(oldKt(D.appVersion), 1.852, 1);                              % v0.43 전 기록은 속도가 kt
    T = num(T, ev, '기수 들기 속도 VR [km/h]', spv(e.speeds, 'vr') * ks, r.vr, p.TolSpeed);
    T = num(T, ev, '이륙 순간 속도 VLOF [km/h]', spv(e.speeds, 'vlof') * ks, r.vlof, p.TolSpeed);
    T = num(T, ev, '이륙완료 속도 V15m [km/h]', spv(e.speeds, 'v15') * ks, r.v15, p.TolSpeed);
  end
end
for j = 1:numel(D.landings)
  e = D.landings(j); r = C.landings(j); ev = sprintf('착륙 #%d', e.k);
  T = num(T, ev, '착륙 지상활주 거리 [m]', e.rollGS, r.rollGS, dtol(e.rollGS, p.TolDist));
  T = num(T, ev, '착륙 지상활주 시간 [s]', e.rollTime, r.rollTimeGrid, 2 * dt + 0.01);
  T = num(T, ev, '접지 강하율 [m/s]', e.sink, r.sink, p.TolSink);
  T = txt(T, ev, '접지 강하율 판정', htmlVerdict(D, ev, '접지 강하율'), r.sinkVerdict);
  T = txt(T, ev, '착륙 지상활주 거리 판정', htmlVerdict(D, ev, '착륙 지상활주 거리 (GS 적분)'), r.rollVerdict);
end
if isfield(C, 'fuel') && ~isempty(C.fuel), T = fuelRows(T, D, C.fuel, dt); end
if isfield(C, 'perf') && ~isempty(C.perf), T = perfRows(T, D, C.perf, dt); end
if isfield(C, 'gnss') && ~isempty(C.gnss), T = gnssRows(T, D, C.gnss); end
if isfield(C, 'plan') && ~isempty(C.plan), T = planRows(T, D, C.plan); end
if isfield(C, 'cmdresp') && ~isempty(C.cmdresp), T = cmdRows(T, D, C.cmdresp); end
ok = all([T.pass]);

if ~p.Quiet
  fprintf('\n HTML 결과 ↔ MATLAB 재계산 비교 (%s, HTML v%s)\n', D.file, D.appVersion);
  fprintf(' %-8s %-24s %14s %14s %10s %8s  %s\n', '구분', '항목', 'HTML', 'MATLAB', '차이', '허용', '결과');
  for q = 1:numel(T)
    t = T(q);
    if ischar(t.html)
      fprintf(' %-8s %-24s %14s %14s %10s %8s  %s\n', t.event, t.item, t.html, t.matlab, '', '', okTxt(t.pass));
    else
      fprintf(' %-8s %-24s %14.4f %14.4f %10.4f %8.4f  %s\n', t.event, t.item, t.html, t.matlab, t.diff, t.tol, okTxt(t.pass));
    end
  end
  fprintf(' 결과: %d 항목 중 %d 통과%s\n\n', numel(T), sum([T.pass]), ifelse(ok, ' (모두 일치)', ', 불일치 있음. 위 표를 확인하세요'));
end
if ~isempty(p.Csv), writeCsv(p.Csv, T); end
if exist('struct2table') > 0, T = struct2table(T(:), 'AsArray', true); end %#ok<EXIST>
end

function t = dtol(v, tol), t = tol(1) + tol(2) * abs(v); end

function T = fuelRows(T, D, F, dt)
% v0.74: HTML 기록 results.fuel ↔ fta_fuel
R = D.record; H = [];
if isfield(R, 'results') && isfield(R.results, 'fuel'), H = R.results.fuel; end
if ~isstruct(H), return; end
T = num(T, '연료', '15 °C 밀도 [kg/m³]', jnum(H, 'rho15'), F.rho15, 0.01);
W = H.window;
T = txt(T, '연료', '비행 전체 근거', fstr(W, 'basis'), F.window.basis);
T = num(T, '연료', '비행 전체 시작 [s]', jnum(W, 'start'), F.window.t0, 0.01);
T = num(T, '연료', '비행 전체 끝 [s]', jnum(W, kwfield(W, 'end')), F.window.t1, 0.01);
rows = H.rows; if isstruct(rows), rows = num2cell(rows); end
kmax = max([F.rows.kgh 0]);
for q = 1:numel(rows)
  h = rows{q}; kind = fstr(h, 'kind');
  if strcmp(kind, 'flight')
    j = find(strcmp({F.rows.kind}, 'flight'), 1); ev = '연료 비행 전체';
  else
    j = find(strcmp({F.rows.kind}, 'mode') & [F.rows.value] == jnum(h, 'value'), 1); ev = sprintf('연료 %s', fstr(h, 'name'));
  end
  if isempty(j)
    T(end + 1) = struct('event', ev, 'item', '줄 (MATLAB 에 없음)', 'html', 1, 'matlab', 0, 'diff', -1, 'tol', 0, 'pass', false); %#ok<AGROW>
    continue;
  end
  m = F.rows(j); n = m.segments;
  if strcmp(kind, 'flight')
    ts = 0.01; tk = @(v) 0.01 + 1e-4 * abs(v); tg = tk;
  else
    ts = 2 * n * dt + 0.01; tk = @(v) 0.01 + 1e-3 * abs(v) + kmax * 2 * n * dt / 3600; tg = @(v) 0.01 + 1e-3 * abs(v) + kmax * 4 * n * dt / 3600;
  end
  T = num(T, ev, '시간 [s]', jnum(h, 'seconds'), m.seconds, ts);
  T = num(T, ev, '평균 kg/h', jnum(h, 'kgh'), m.kgh, 0.01 + iff(strcmp(kind, 'flight'), 1e-4, 5e-3) * abs(m.kgh) + iff(strcmp(kind, 'flight'), 0, kmax * 2 * n * dt / max(m.seconds, 1)));
  T = num(T, ev, '유량계 소모 [kg]', jnum(h, 'kg'), m.kg, tk(m.kg));
  T = num(T, ev, '연료량 감소 [kg]', jnum(h, 'gaugeDrop'), m.gauge, tg(m.gauge));
  T = num(T, ev, '차이 [kg]', jnum(h, 'diff'), m.diff, tk(m.kg) + tg(m.gauge));
end
end
function T = perfRows(T, D, P, dt)
% v0.75: HTML 기록 results.perf ↔ fta_perf
R = D.record; H = [];
if isfield(R, 'results') && isfield(R.results, 'perf'), H = R.results.perf; end
if ~isstruct(H), return; end
rt = @(v) 0.001 + 0.002 * abs(v); ts = 2 * dt + 0.01; ev = '성능';
A = H.atmosphere;
T = num(T, ev, '표준대기 온도 차 평균 [°C]', jnum(A, 'isaDevMean'), P.atmosphere.isaDevMean, 0.01);
T = num(T, ev, '최고 밀도고도 [m]', jnum(A, 'densAltMax'), P.atmosphere.densAltMax, 0.5);
T = txt(T, ev, 'TAS 근거', fstr(H, 'tasSource'), P.tasSource);
T = txt(T, ev, '상승률 근거', fstr(H, 'rocSource'), P.rocSource);
T = list(T, '순항', H, 'cruise', P.cruise, {'t0', 's', ts; 't1', 's', ts; 'tas', 'km/h', rt; 'srAir', 'km/kg', rt; 'endur', 'h', rt; 'range', 'km', rt});
T = num(T, ev, '최대 비항속 순항 TAS [km/h]', jnum(H, 'bestCruise'), P.bestCruise, rt(P.bestCruise));
C = H.climb;
T = list(T, '상승', C, 'segments', P.climb.segments, {'t0', 's', ts; 't1', 's', ts; 'roc', 'm/s', rt});
T = list(T, '상승 칸', C, 'bins', P.climb.bins, {'lo', 'm', 0.001; 'rocStd', 'm/s', rt; 'rocTape', 'm/s', rt});
hc = []; if isfield(C, 'ceiling'), hc = C.ceiling; end
if isstruct(hc) && isstruct(P.climb.ceiling)
  T = num(T, ev, '실용 상승한도 [m]', jnum(hc, 'service'), P.climb.ceiling.service, 1 + 0.005 * abs(P.climb.ceiling.service));
  T = num(T, ev, '절대 상승한도 [m]', jnum(hc, 'absolute'), P.climb.ceiling.absolute, 1 + 0.005 * abs(P.climb.ceiling.absolute));
else
  T = num(T, ev, '상승한도 맞춤 있음', double(isstruct(hc)), double(isstruct(P.climb.ceiling)), 0);
end
T = list(T, '하강', H, 'descent', P.descent, {'t0', 's', ts; 't1', 's', ts; 'rate', 'm/s', rt; 'glide', '', rt});
T = list(T, '엔진', H, 'engine', P.engine, {'thr', '', rt; 'rpmC', '', rt; 'trqC', '', rt});
end
function T = list(T, nm, H, f, M, spec)
% 기록 배열 H.(f) 와 MATLAB 구조체 배열 M: 개수 + 줄마다 spec 칸 {이름, 단위, 허용(수 또는 @(v))}
h = {}; if isfield(H, f), h = H.(f); end
if isstruct(h), h = num2cell(h); end
if ~iscell(h), h = {}; end
T = num(T, '성능', sprintf('%s 개수', nm), numel(h), numel(M), 0);
for q = 1:min(numel(h), numel(M))
  for s = 1:size(spec, 1)
    k = spec{s, 1}; tl = spec{s, 3}; m = M(q).(k); if isa(tl, 'function_handle'), tl = tl(m); end
    u = spec{s, 2}; if ~isempty(u), u = [' [' u ']']; end
    T = num(T, sprintf('성능 %s #%d', nm, q), [k u], jnum(h{q}, k), m, tl);
  end
end
end
function T = cmdRows(T, D, P)
% 0.94.1: HTML 기록 results.cmdresp ↔ fta_cmdresp (공통 시간축 CSV 는 소수 4자리라 그만큼 허용)
R = D.record; if ~isfield(R, 'results') || ~isfield(R.results, 'cmdresp') || ~isstruct(R.results.cmdresp), return; end
H = R.results.cmdresp; ev = '명령 추종'; rt = @(v) 2e-3 + 1e-4 * abs(v); dt = D.grid.dt;
he = cellOf(H, 'errors');
T = num(T, ev, '오차 신호 수', numel(he), numel(P.errors), 0);
for q = 1:min(numel(he), numel(P.errors))
  h = he{q}; m = P.errors(q); e2 = [ev ' ' m.key];
  T = txt(T, e2, '명령 · 응답', [fstr(h, 'cmd') '>' fstr(h, 'act')], [m.cmd '>' m.act]);
  T = num(T, e2, '허용 오차', jnum(h, 'tol'), m.tol, 1e-9);
  T = num(T, e2, '공중 칸 수', jnum(h, 'n'), m.n, 2);
  T = num(T, e2, 'RMS', jnum(h, 'rms'), m.rms, rt(m.rms));
  T = num(T, e2, '최대 |오차|', jnum(h, 'max'), m.max, rt(m.max));
  T = num(T, e2, '허용 안 [%]', jnum(h, 'inPct'), m.inPct, 0.01 + 300 / max(m.n, 1));
end
hm = []; if isfield(H, 'modeTrans'), hm = H.modeTrans; end
T = num(T, ev, '조종방식 전환 계산 있음', double(isstruct(hm)), double(isstruct(P.modeTrans)), 0);
if ~isstruct(hm) || ~isstruct(P.modeTrans), return; end
M = P.modeTrans; hr = cellOf(hm, 'rows');
T = num(T, '조종방식 전환', '살펴볼 시간 [s]', jnum(hm, 'win'), M.win, 1e-9);
T = num(T, '조종방식 전환', '전환 수', numel(hr), numel(M.rows), 0);
for q = 1:min(numel(hr), numel(M.rows))
  h = hr{q}; m = M.rows(q); e2 = sprintf('전환 #%d', q);
  T = num(T, e2, '시각 [s]', jnum(h, 't0'), m.t0, 1e-3);
  T = num(T, e2, '이전 · 다음 방식', jnum(h, 'from') * 1e6 + jnum(h, 'to'), m.from * 1e6 + m.to, 0);
  T = num(T, e2, '공중', jbool(h, 'air'), double(m.air), 0);
  T = num(T, e2, '창 길이 [s]', jnum(h, 'dur'), m.dur, 1e-6);
  for f = {'dNz', 'dPitch', 'dRoll', 'dAlt', 'dSpd', 'dHdg'}
    T = num(T, e2, f{1}, jnum(h, f{1}), m.(f{1}), rt(m.(f{1})));
  end
  T = num(T, e2, '피치 정착 [s]', jnum(h, 'setPitch'), m.setPitch, dt + 1e-6);
  T = num(T, e2, '롤 정착 [s]', jnum(h, 'setRoll'), m.setRoll, dt + 1e-6);
  T = txt(T, e2, '판정', fstr(h, 'verdict'), m.verdict);
end
end
function c = cellOf(H, f)
c = {}; if isfield(H, f), c = H.(f); end
if isstruct(c), c = num2cell(c); end
if ~iscell(c), c = {}; end
end
function v = jbool(s, f)
v = NaN;
if isstruct(s) && isfield(s, f) && (islogical(s.(f)) || isnumeric(s.(f))) && isscalar(s.(f)), v = double(s.(f)); end
end
function T = planRows(T, D, P)
% v0.79: HTML 기록 results.plan ↔ fta_plan
R = D.record; if ~isfield(R, 'results') || ~isfield(R.results, 'plan') || ~isstruct(R.results.plan), return; end
H = R.results.plan; tl = 1e-3;
pt = H.points; if isstruct(pt), pt = num2cell(pt); end
T = num(T, '시험 계획', '시험점 수', numel(pt), numel(P.rows), 0);
T = num(T, '시험 계획', '완료 수', jnum(H, 'done'), P.done, 0);
T = num(T, '시험 계획', '계획 읽기 오류 수', numel(H.errors), numel(P.errs), 0);
for q = 1:min(numel(pt), numel(P.rows))
  h = pt{q}; m = P.rows(q); ev = ['계획 ' m.id];
  T = txt(T, ev, '결과', fstr(h, 'status'), m.status);
  T = num(T, ev, '가장 긴 유지 [s]', jnum(h, 'best'), m.best, tl);
  T = num(T, ev, '시작 [s]', jnum(h, 't0'), m.t0, tl);
  T = num(T, ev, '끝 [s]', jnum(h, 't1'), m.t1, tl);
  T = num(T, ev, '평균 고도 [m]', jnum(h, 'altMean'), m.altMean, tl);
  T = num(T, ev, '평균 속도 [km/h]', jnum(h, 'spdMean'), m.spdMean, tl);
  T = num(T, ev, '상자 안 합계 [s]', jnum(h, 'total'), m.total, tl);
  T = num(T, ev, '가장 가까운 정도 k', jnum(h, 'nearK'), m.nearK, tl);
end
end

function T = gnssRows(T, D, Q)
% v0.78: HTML 기록 results.gnss · takeoffs[].gnss · landings[].gnss ↔ fta_gnss
R = D.record; if ~isfield(R, 'results'), return; end
tl = 1e-3;
if isfield(R.results, 'gnss') && isstruct(R.results.gnss)
  H = R.results.gnss;
  T = num(T, 'GNSS', '판단한 칸 비율', jnum(H, 'cover'), Q.cover, tl);
  T = num(T, 'GNSS', '최소 위성 수', jnum(H, 'satMin'), Q.satMin, tl);
  T = num(T, 'GNSS', '최대 HDOP', jnum(H, 'hdopMax'), Q.hdopMax, tl);
  T = num(T, 'GNSS', '평균 HDOP', jnum(H, 'hdopMean'), Q.hdopMean, tl);
  T = num(T, 'GNSS', '품질 나쁜 시간 [s]', jnum(H, 'badDur'), Q.badDur, tl);
  sg = H.segs; if isstruct(sg), sg = num2cell(sg); end
  T = num(T, 'GNSS', '나쁜 구간 수', numel(sg), numel(Q.segs), 0);
  for q = 1:min(numel(sg), numel(Q.segs))
    h = sg{q}; m = Q.segs(q); ev = sprintf('GNSS 구간 #%d', q);
    T = num(T, ev, '시작 [s]', jnum(h, 't0'), m.t0, tl);
    T = num(T, ev, '끝 [s]', jnum(h, 't1'), m.t1, tl);
    T = num(T, ev, '최소 위성 수', jnum(h, 'satMin'), m.satMin, tl);
    T = num(T, ev, '최대 HDOP', jnum(h, 'hdopMax'), m.hdopMax, tl);
  end
end
L = {'takeoffs', '이륙'; 'landings', '착륙'};
for s = 1:2
  if ~isfield(R.results, L{s, 1}), continue; end
  E = R.results.(L{s, 1}); if isstruct(E), E = num2cell(E); end
  for j = 1:min(numel(E), numel(Q.(L{s, 1})))
    if ~isstruct(E{j}) || ~isfield(E{j}, 'gnss') || ~isstruct(E{j}.gnss), continue; end
    h = E{j}.gnss; m = Q.(L{s, 1})(j); ev = sprintf('%s #%d', L{s, 2}, m.k);
    T = num(T, ev, '활주 중 최대 HDOP', jnum(h, 'hdopMax'), m.hdopMax, tl);
    T = num(T, ev, '활주 중 GNSS 나쁜 시간 [s]', jnum(h, 'badDur'), m.badDur, tl);
    T = num(T, ev, '활주 중 위치 σ [m]', jnum(h, 'uPos'), m.uPos, tl);
  end
end
end

function v = jnum(s, f)
v = NaN;
if isstruct(s) && isfield(s, f) && isnumeric(s.(f)) && isscalar(s.(f)), v = double(s.(f)); end
end
function y = oldKt(ver)
% v0.43.0 보다 앞 HTML 이 만든 기록인지 (그때는 이착륙 속도를 kt 로 기록)
n = sscanf(ver, '%d.%d.%d')'; n(end + 1:3) = 0; y = ~isempty(ver) && (n(1) == 0 && n(2) < 43);
end
function v = spv(s, f), v = NaN; if isfield(s, f) && isnumeric(s.(f)) && ~isempty(s.(f)), v = double(s.(f)); end, end

function T = num(T, ev, item, a, b, tol)
d = b - a;
pass = (isnan(a) && isnan(b)) || abs(d) <= tol;
T(end + 1) = struct('event', ev, 'item', item, 'html', a, 'matlab', b, 'diff', d, 'tol', tol, 'pass', pass);
end

function T = txt(T, ev, item, a, b)
if isempty(a), a = '(판정 요약 없음)'; pass = true; else, pass = strcmp(a, b); end
T(end + 1) = struct('event', ev, 'item', item, 'html', a, 'matlab', b, 'diff', NaN, 'tol', NaN, 'pass', pass);
end

function v = htmlVerdict(D, ev, itemPrefix)
v = '';
for q = 1:numel(D.verdict)
  r = D.verdict(q);
  if strcmp(r.ev, ev) && strncmp(r.item, itemPrefix, numel(itemPrefix)), v = r.verdict; return; end
end
end

function s = okTxt(p), s = ifelse(p, '통과', '** 불일치 **'); end
function v = ifelse(c, a, b), if c, v = a; else, v = b; end, end

function writeCsv(f, T)
fid = fopen(f, 'w', 'n', 'UTF-8');
c = onCleanup(@() fclose(fid));
% Excel 에서 한글이 깨지지 않게 BOM (Octave 는 글자 = 바이트, MATLAB 은 유니코드 글자)
if exist('OCTAVE_VERSION', 'builtin'), fprintf(fid, '%s', char([239 187 191])); else, fprintf(fid, '%s', char(65279)); end
fprintf(fid, 'event,item,html,matlab,diff,tol,pass\n');
for q = 1:numel(T)
  t = T(q);
  if ischar(t.html)
    fprintf(fid, '%s,%s,%s,%s,,,%d\n', t.event, t.item, t.html, t.matlab, t.pass);
  else
    fprintf(fid, '%s,%s,%.6f,%.6f,%.6f,%.6f,%d\n', t.event, t.item, t.html, t.matlab, t.diff, t.tol, t.pass);
  end
end
end
