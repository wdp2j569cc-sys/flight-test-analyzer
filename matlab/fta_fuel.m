function F = fta_fuel(D, varargin)
%FTA_FUEL  연료 소모율 (JP-8, L/h → kg/h) 을 공통 시간축 자료로 다시 계산 (v0.74).
%
%   F = fta_fuel(D)                      D = fta_read(기록, 공통시간축CSV) 또는 fta_receive
%   F = fta_fuel(D, 'Rho15', 820)        15 °C 밀도 [kg/m³] 를 바꿔서 (기본: 기록 설정 fuelRho15)
%
%   HTML fuel.js 와 같은 정의 (계산 규칙의 정본은 HTML):
%     밀도   ρ(T) = ρ15 · exp(−α·ΔT·(1 + 0.8·α·ΔT)),  α = 594.5418 / ρ15²,  ΔT = T − 15 °C
%            (ASTM D1250 / API MPMS 11.1 표 54B 꼴). 연료 온도 열이 없거나 빈 칸이면 15 °C.
%     kg/h = L/h × ρ(T) / 1000.  소모량 = 공통 시간축 사다리꼴 적분 (양 끝 중 하나라도 빈 칸이면 그 칸 뺌)
%     비행 전체 = 첫 이륙에 이어진 자동이륙 구간 시작 ~ 마지막 착륙에 이어진 자동착륙 구간 끝
%            (이착륙 탭 방식: 이륙 순간부터 거꾸로 활주 시작 120 s 앞까지 가장 가까운 자동이륙 값 → 그 연속 구간 처음,
%             착륙 정지(없으면 접지)부터 거꾸로 접지 120 s 앞까지 가장 가까운 자동착륙 값 → 그 연속 구간 끝 다음 칸)
%            못 찾은 쪽은 이륙 활주 시작 · 착륙 정지. 근거 window.basis = mode · mixed · event · modeAll · none
%     체계모드별 = 체계모드 값이 바뀌는 곳마다 나눈 구간을 값마다 합침
%            (HTML 은 원본 샘플, 여기는 공통 시간축이라 구간 끝이 한 칸(dt) 안에서 다를 수 있음 → fta_compare 허용 범위에 넣음)
%     연료량 감소 = 구간 시작 · 끝 ± fuelGaugeWin 초의 좌 · 중앙 · 우 탱크 합 중앙값의 차 (자료 끝에서는 창을 양쪽 같게 줄임)
%     연료량으로 본 ρ15 = 비행 전체 감소 kg ÷ 15 °C 체적 L × 1000 (4번 되풀이). 설정 fuelRhoGauge 를 켜면 계산에 씀
%   자동이륙 · 자동착륙 값: 설정 atoMode · aldMode, 비었으면 HTML 이 기록에 남긴 값 (results.fuel.window, 이름표에서 찾은 값)
%
%   F.rho15 · F.rho15Cfg · F.rho15Gauge · F.rhoSrc ('cfg' | 'gauge') · F.tempSig · F.gaugeSig
%   F.window  t0 · t1 (절대 초) · basis · ato · ald
%   F.rows    name · kind ('flight' | 'mode') · value · segments · seconds · coverage · lph · kgh · kg · T · rho · gauge · diff · diffPct
%   유량 열(ff)이 없으면 F = [].
%
%   HTML 표와 맞춰 보려면 fta_compare(D, fta_recompute(D)) — 연료 줄이 같이 나옴.
p = struct('Rho15', NaN);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
F = [];
if ~isstruct(D.grid) || isempty(D.grid) || ~isfield(D.grid.v, 'ff'), return; end
G = D.grid; c = D.cfg; N = G.N; dt = G.dt;
tg = G.t(1) + (0:N - 1)' * dt;          % HTML 과 같은 칸 시각 (ts + i/hz, CSV 의 4자리 반올림을 피함)
ff = double(G.v.ff(:));
if isfield(G.unit, 'ff')
  switch G.unit.ff
    case {'L/min'}, ff = ff * 60;
    case {'gal/h'}, ff = ff * 3.785411784;
  end
end
tempSig = isfield(G.v, 'fuel_t');
if tempSig, Tf = double(G.v.fuel_t(:)); else, Tf = NaN(N, 1); end
Tu = Tf; Tu(~isfinite(Tu)) = 15;
rho15Cfg = cfgv(c, 'fuelRho15'); if ~(rho15Cfg > 0), rho15Cfg = 800; end
if isfinite(p.Rho15) && p.Rho15 > 0, rho15Cfg = p.Rho15; end
vcfCfg = vcfOf(rho15Cfg, Tu);
win = fuelWindow(D, G, tg, c);
tank = tankSum(G);
hasG = ~isempty(tank);
gw = cfgv(c, 'fuelGaugeWin');

rho15Gauge = NaN;
if isfinite(win.t0) && hasG
  gd = gaugeAt(tank, tg, dt, gw, win.t0) - gaugeAt(tank, tg, dt, gw, win.t1);
  if gd > 0
    rho = rho15Cfg;
    for it = 0:3
      if it == 0, vc = vcfCfg; else, vc = vcfOf(rho, Tu); end
      r0 = integ(tg, dt, ff, ff .* rhoOf(rho, Tu) / 1000, vc, Tu, win.t0, win.t1);
      if ~(r0.vol15 > 0), break; end
      rho = gd / r0.vol15 * 1000; rho15Gauge = rho;
      if ~(rho > 600 && rho < 1000), break; end
    end
  end
end
useG = logical(cfgv(c, 'fuelRhoGauge')) && isfinite(rho15Gauge) && rho15Gauge >= 600 && rho15Gauge <= 1000;
if useG, rho15 = rho15Gauge; else, rho15 = rho15Cfg; end
kgh = ff .* rhoOf(rho15, Tu) / 1000;

rows = struct('name', {}, 'kind', {}, 'value', {}, 'segments', {}, 'seconds', {}, 'coverage', {}, 'lph', {}, 'kgh', {}, 'kg', {}, ...
  'T', {}, 'rho', {}, 'gauge', {}, 'diff', {}, 'diffPct', {});
if isfinite(win.t0), rows(end + 1) = mkRow('비행 전체', 'flight', NaN, [win.t0 win.t1]); end
if isfield(G.v, 'sysmode')
  S = segsOf(tg, double(G.v.sysmode(:)));
  vals = unique([S.v]);
  for v = vals(:)'
    k = [S.v] == v;
    rows(end + 1) = mkRow(sysName(D, v), 'mode', v, [[S(k).t0]' [S(k).t1]']); %#ok<AGROW>
  end
end
F = struct('rho15', rho15, 'rho15Cfg', rho15Cfg, 'rho15Gauge', rho15Gauge, 'rhoSrc', iff(useG, 'gauge', 'cfg'), ...
  'tempSig', tempSig, 'gaugeSig', hasG, 'window', win);
F.rows = rows;

  function r = mkRow(name, kind, v, segs)
    acc = struct('t', 0, 'tOk', 0, 'kg', 0, 'vol', 0, 'Tsum', 0); gauge = 0;
    for s = 1:size(segs, 1)
      x = integ(tg, dt, ff, kgh, vcfCfg, Tu, segs(s, 1), segs(s, 2));
      acc.t = acc.t + x.t; acc.tOk = acc.tOk + x.tOk; acc.kg = acc.kg + x.kg; acc.vol = acc.vol + x.vol; acc.Tsum = acc.Tsum + x.Tsum;
      if hasG, gauge = gauge + gaugeAt(tank, tg, dt, gw, segs(s, 1)) - gaugeAt(tank, tg, dt, gw, segs(s, 2)); end
    end
    if ~hasG, gauge = NaN; end
    h = acc.tOk / 3600;
    if acc.tOk > 0, Tm = acc.Tsum / acc.tOk; else, Tm = NaN; end
    d = gauge - acc.kg;
    r = struct('name', name, 'kind', kind, 'value', v, 'segments', size(segs, 1), 'seconds', acc.t, ...
      'coverage', iff(acc.t > 0, acc.tOk / max(acc.t, eps), NaN), 'lph', iff(h > 0, acc.vol / max(h, eps), NaN), ...
      'kgh', iff(h > 0, acc.kg / max(h, eps), NaN), 'kg', acc.kg, 'T', iff(tempSig, Tm, NaN), ...
      'rho', iff(tempSig, rho15 * vcfOf(rho15, Tm), rho15), 'gauge', gauge, 'diff', d, ...
      'diffPct', iff(acc.kg > 0 && isfinite(d), 100 * d / max(acc.kg, eps), NaN));
  end
end

% ---------------------------------------------------------------------------
function v = vcfOf(rho15, T)
a = 594.5418 / (rho15 * rho15); d = T - 15;
v = exp(-a * d .* (1 + 0.8 * a * d));
v(~isfinite(T)) = 1;
end
function r = rhoOf(rho15, T), r = rho15 * vcfOf(rho15, T); end

function r = integ(tg, dt, ff, kgh, vcf, Tu, t0, t1)
% HTML fuelIntegrate: 칸 [i0, i1] 사이 사다리꼴, 양 끝 중 하나라도 빈 칸이면 그 칸 뺌
N = numel(tg);
r = struct('t', max(0, t1 - t0), 'tOk', 0, 'kg', 0, 'vol', 0, 'vol15', 0, 'Tsum', 0);
i0 = max(1, ceil((t0 - tg(1)) / dt - 1e-9) + 1); i1 = min(N, floor((t1 - tg(1)) / dt + 1e-9) + 1);
if i1 <= i0, return; end
k = (i0:i1 - 1)';
ok = isfinite(kgh(k)) & isfinite(kgh(k + 1));
k = k(ok); h = (tg(k + 1) - tg(k));
r.tOk = sum(h);
r.kg = sum((kgh(k) + kgh(k + 1)) / 2 .* h) / 3600;
r.vol = sum((ff(k) + ff(k + 1)) / 2 .* h) / 3600;
r.vol15 = sum((ff(k) .* vcf(k) + ff(k + 1) .* vcf(k + 1)) / 2 .* h) / 3600;
r.Tsum = sum((Tu(k) + Tu(k + 1)) / 2 .* h);
end

function x = tankSum(G)
K = {'fuel_l', 'fuel_c', 'fuel_r'}; K = K(isfield(G.v, K));
if isempty(K) && isfield(G.v, 'fuel'), K = {'fuel'}; end
x = [];
if isempty(K), return; end
x = zeros(G.N, 1);
for q = 1:numel(K), x = x + double(G.v.(K{q})(:)); end    % 한 탱크라도 빈 칸이면 NaN (HTML 과 같음)
end

function m = gaugeAt(x, tg, dt, win, t)
% HTML fuelGaugeAtOn: t ± win 초 칸들의 탱크 합 중앙값 (자료 끝에 걸리면 창을 양쪽 같게 줄임)
m = NaN; N = numel(tg);
if isempty(x) || ~isfinite(t), return; end
w = max(0, min([win, t - tg(1), tg(N) - t]));
i0 = max(1, floor((t - w - tg(1)) / dt - 1e-9) + 1); i1 = min(N, ceil((t + w - tg(1)) / dt + 1e-9) + 1);
k = (i0:i1)';
k = k(tg(k) >= t - w - 1e-9 & tg(k) <= t + w + 1e-9);
v = x(k); v = v(isfinite(v));
if ~isempty(v), m = median(v); end
end

function S = segsOf(t, v)
% 값이 바뀌는 곳마다 나눈 구간 (빈 칸은 건너뜀). 끝 = 다음 값이 시작한 칸 시각 (마지막은 마지막 칸)
S = struct('v', {}, 't0', {}, 't1', {});
for i = 1:numel(v)
  if ~isfinite(v(i)), continue; end
  if isempty(S) || v(i) ~= S(end).v
    if ~isempty(S), S(end).t1 = t(i); end
    S(end + 1) = struct('v', v(i), 't0', t(i), 't1', t(i)); %#ok<AGROW>
  else
    S(end).t1 = t(i);
  end
end
end

function W = fuelWindow(D, G, tg, c)
As = modeVals(D, c, 'atoMode', 'atoMode'); Bs = modeVals(D, c, 'aldMode', 'aldMode');
n = round(120 / G.dt); N = G.N;
W = struct('t0', NaN, 't1', NaN, 'basis', 'none', 'ato', firstOr(As), 'ald', firstOr(Bs));
if isfield(G.v, 'mode'), M = double(G.v.mode(:)); else, M = []; end
TO = D.takeoffs; LD = D.landings;
if ~isempty(TO), TO = TO(arrayfun(@(e) isfinite(e.rollStart.t) || isfinite(e.liftoff.t), TO)); end
if ~isempty(LD), LD = LD(arrayfun(@(e) isfinite(e.rollEnd.t) || isfinite(e.touchdown.t), LD)); end
if ~isempty(TO) && ~isempty(LD)
  e0 = TO(1); e1 = LD(end);
  A = segNear(M, As, e0.liftoff.i, max(1, min(e0.rollStart.i, e0.liftoff.i) - n));
  from = e1.touchdown.i; if isfinite(e1.rollEnd.i) && e1.rollEnd.i > e1.touchdown.i, from = e1.rollEnd.i; end
  B = segNear(M, Bs, from, max(1, e1.touchdown.i - n));
  if isfinite(e0.rollStart.t), p0 = e0.rollStart.t; else, p0 = e0.liftoff.t; end
  if isfinite(e1.rollEnd.t), p1 = e1.rollEnd.t; else, p1 = e1.touchdown.t; end
  if isempty(A), t0 = p0; else, t0 = tg(A.a); W.ato = A.v; end
  if isempty(B), t1 = p1; else, t1 = tg(min(B.b + 1, N)); W.ald = B.v; end
  if ~isempty(A) && ~isempty(B), W.basis = 'mode'; elseif ~isempty(A) || ~isempty(B), W.basis = 'mixed'; else, W.basis = 'event'; end
  if t1 > t0, W.t0 = t0; W.t1 = t1; return; end
  W.basis = 'none';
  return;
end
if isempty(TO) && isempty(LD) && ~isempty(M)       % 이착륙 사건 없음: 기록 전체의 첫 자동이륙 ~ 마지막 자동착륙
  S = segsOf(tg, M);
  a = find(ismember([S.v], As), 1); b = find(ismember([S.v], Bs), 1, 'last');
  if ~isempty(a) && ~isempty(b) && S(b).t1 > S(a).t0
    W.t0 = S(a).t0; W.t1 = S(b).t1; W.basis = 'modeAll'; W.ato = S(a).v; W.ald = S(b).v;
  end
end
end

function R = segNear(M, vals, from, lo)
% from 칸부터 lo 칸까지 거꾸로 가장 가까운 vals 칸 → 그 연속 구간 [a, b]
R = [];
if isempty(M) || isempty(vals) || ~isfinite(from) || from < 1, return; end
is = @(i) any(abs(M(i) - vals) < 1e-9);
j = min(from, numel(M));
while j >= lo && ~is(j), j = j - 1; end
if j < lo, return; end
a = j; b = j;
while a > 1 && is(a - 1), a = a - 1; end
while b < numel(M) && is(b + 1), b = b + 1; end
R = struct('a', a, 'b', b, 'v', M(j));
end

function v = modeVals(D, c, key, recKey)
% 설정 값 (10진 글자 · 숫자) → 없으면 HTML 이 기록에 남긴 값 (이름표에서 찾은 값)
v = [];
x = []; if isstruct(c) && isfield(c, key), x = c.(key); end
if ischar(x), x = str2double(strtrim(x)); end
if isnumeric(x) && isscalar(x) && isfinite(x), v = double(x); return; end
R = D.record;
if isfield(R, 'results') && isfield(R.results, 'fuel') && isstruct(R.results.fuel) && isfield(R.results.fuel, 'window')
  w = R.results.fuel.window;
  if isfield(w, recKey) && isnumeric(w.(recKey)) && isscalar(w.(recKey)) && isfinite(w.(recKey)), v = double(w.(recKey)); end
end
end

function x = firstOr(v), if isempty(v), x = NaN; else, x = v(1); end, end

function s = sysName(D, v)
% HTML 기록의 같은 값 줄 이름 (이름표), 없으면 '모드 v'
s = sprintf('모드 %g', v);
R = D.record;
if ~(isfield(R, 'results') && isfield(R.results, 'fuel') && isstruct(R.results.fuel) && isfield(R.results.fuel, 'rows')), return; end
rows = R.results.fuel.rows; if isstruct(rows), rows = num2cell(rows); end
for q = 1:numel(rows)
  r = rows{q};
  if isfield(r, 'kind') && strcmp(r.kind, 'mode') && isfield(r, 'value') && isnumeric(r.value) && isequal(double(r.value), v), s = r.name; return; end
end
end
