function P = fta_perf(D, varargin)
%FTA_PERF  비행 성능을 공통 시간축 자료로 다시 계산 (v0.75): 대기 상태 · 순항 · 상승 · 하강 · 엔진 추세.
%
%   P = fta_perf(D)                       D = fta_read(기록, 공통시간축CSV) 또는 fta_receive
%   P = fta_perf(D, 'Fuel', F)            연료 계산 F = fta_fuel(D) 를 이미 했으면 넘김 (kg/h 를 다시 계산 안 함)
%
%   HTML perf.js 와 같은 정의 (계산 규칙의 정본은 HTML, docs/criteria.md 10l):
%     고도   '해발/기압 고도'(alt_msl) 를 기압고도로 봄. 표준대기 11 km 까지 T = 288.15 − 0.0065 h,
%            δ = (1 − 2.25577e-5 h)^5.25588, 그 위 216.65 K · δ = 0.223361 e^(−(h−11000)/6341.62)
%     대기   θ = T외기/288.15 (외기 열이 없으면 표준), σ = δ/θ, 온도 차 = T외기 − T표준, 밀도고도 = (1 − σ^(1/4.25588))/2.25577e-5
%     TAS    TAS 열 → 없으면 EAS (없으면 CAS) ÷ √σ.  상승률: 수직 속도 열 → 없으면 기압고도 ±1 s 미분
%     공중   공통 시간축 구간(phase)이 이륙 상승 · 비행 · 최종 접근인 칸 (HTML 지상/공중 상태 st = 0). 구간 열이 없으면 모두
%     순항   공중 · |상승률| ≤ cruVs · TAS 폭 ≤ cruDv · 고도 폭 ≤ cruDh 가 cruMin 초 넘게 (앞에서부터 늘림)
%            비항속거리 = TAS ÷ kg/h (공기) · GS ÷ kg/h (땅), 남은 연료 = 구간 끝 탱크 합 중앙값, 항속 = 남은 연료 ÷ kg/h, × GS
%     상승   상승률 > clbMin 이 clbDur 초 넘게 (하강 < −clbMin). 고도 clbBin m 칸마다 테이프라인 · 표준일(× T표준/T시험)
%            · 중량 환산(× W/perfWref) 평균. 칸 시간 가중 직선 맞춤 → 실용(0.508 m/s) · 절대(0) 상승한도, 자료 위면 외삽
%     하강   강하율 · 활공비 = (TAS/3.6) ÷ 강하율
%     엔진   공중 · 스로틀이 ±1 s 동안 engBin/2 안인 칸을 round(스로틀/engBin) 로 묶음 (10 s 넘는 묶음만).
%            보정 회전수 = N/√θ, 보정 토크 = Q/δ
%   kg/h = fta_fuel 칸마다 값 (HTML 계산 신호 ff_kg). 중량 = 기준중량 acBaseW + 임무장비 acPay1~4 + 연료 좌 · 중앙 · 우 (+ 제빙액) 공통 시간축 보간
%   (HTML 은 원본 샘플 보간이라 조금 다를 수 있음 — fta_compare 는 중량을 비교하지 않음)
%
%   P.atmosphere  oat · isaDevMean · isaDevMin · isaDevMax · densAltMax      P.tasSource · P.rocSource
%   P.cruise      t0 · t1 (절대 초) · dur · hp · densAlt · isaDev · tas · gs · kgh · srAir · srGnd · fuel · endur · range · w · thr · rpm · trq
%   P.bestCruise  비항속거리(공기) 가장 큰 순항 구간의 TAS
%   P.climb       segments (t0 · t1 · dur · h0 · h1 · roc · tas · thr · rpm) · bins (lo · hi · sec · h · rocTape · rocStd · rocW · tas · isaDev · w)
%                 · ceiling (service · absolute · extrapolated · slope · intercept · weightCorrected · hTop, 맞춤 못 하면 [])
%   P.descent     segments 칸 + rate · glide        P.engine  thr · sec · rpm · trq · hp · isaDev · rpmC · trqC
%   P.series      칸마다 isaDev · delta · theta · sigma · densAlt · tas · roc · air
%   고도 열(alt_msl)이 없으면 P = [].
%
%   HTML 표와 맞춰 보려면 fta_compare(D, fta_recompute(D)) — 비행 성능 줄이 같이 나옴.
p = struct('Fuel', []);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
P = [];
if ~isstruct(D.grid) || isempty(D.grid) || ~isfield(D.grid.v, 'alt_msl'), return; end
G = D.grid; c = D.cfg; N = G.N; dt = G.dt; V = G.v;
tg = G.t(1) + (0:N - 1)' * dt;
col = @(k) colOf(V, k, N);
H = col('alt_msl');
A = atmos(H, col('oat'), isfield(V, 'oat'));

% TAS · 상승률
tasSrc = ''; T = [];
if isfield(V, 'tas'), T = col('tas'); tasSrc = 'TAS 열';
elseif isfield(V, 'eas') || isfield(V, 'cas')
  if isfield(V, 'eas'), E = col('eas'); tasSrc = 'EAS ÷ √σ'; else, E = col('cas'); tasSrc = 'CAS ÷ √σ'; end
  T = NaN(N, 1); ok = isfinite(E) & A.sigma > 0; T(ok) = E(ok) ./ sqrt(A.sigma(ok));
end
if isfield(V, 'vs'), R = col('vs'); tape = true; rocSrc = '수직 속도 열';
else
  k = max(1, round(1 / dt)); R = NaN(N, 1); i = (k + 1:N - k)';
  R(i) = (H(i + k) - H(i - k)) / (2 * k * dt); tape = false; rocSrc = '기압고도 미분 (±1 s)';
end
air = true(N, 1);
if isfield(G, 'phase') && numel(G.phase) == N, air = ismember(G.phase(:), {'to_air', 'air', 'appr'}); end

% 연료 kg/h · 탱크 합 · 중량
F = p.Fuel; if isempty(F) && isfield(V, 'ff'), F = fta_fuel(D); end
if isstruct(F) && isfield(F, 'kghT'), kgh = F.kghT(:); else, kgh = []; end
tank = tanksum(G); gw = cfgv(c, 'fuelGaugeWin');
W = weightOf(G, c, tg);

% 대기 요약 (공중)
d = A.isaDev(air); d = d(isfinite(d)); da = A.densAlt(air); da = da(isfinite(da));
P.atmosphere = struct('oat', A.oat, 'isaDevMean', mOr(d, @mean), 'isaDevMin', mOr(d, @min), 'isaDevMax', mOr(d, @max), 'densAltMax', mOr(da, @max));
P.tasSource = tasSrc; P.rocSource = rocSrc;

% ---------- ② 순항 ----------
cr = struct('t0', {}, 't1', {}, 'dur', {}, 'hp', {}, 'densAlt', {}, 'isaDev', {}, 'tas', {}, 'gs', {}, 'kgh', {}, 'srAir', {}, 'srGnd', {}, ...
  'fuel', {}, 'endur', {}, 'range', {}, 'w', {}, 'thr', {}, 'rpm', {}, 'trq', {});
best = NaN;
if ~isempty(T)
  vsL = cfgv(c, 'cruVs'); dv = cfgv(c, 'cruDv'); dh = cfgv(c, 'cruDh'); minDur = cfgv(c, 'cruMin');
  okc = air & isfinite(T) & isfinite(H) & isfinite(R) & abs(R) <= vsL;
  i = 1;
  while i <= N
    if ~okc(i), i = i + 1; continue; end
    tmin = T(i); tmax = T(i); hmin = H(i); hmax = H(i); j = i + 1;
    while j <= N && okc(j)
      tmin = min(tmin, T(j)); tmax = max(tmax, T(j)); hmin = min(hmin, H(j)); hmax = max(hmax, H(j));
      if tmax - tmin > dv || hmax - hmin > dh, break; end
      j = j + 1;
    end
    a = i; b = j - 1; i = j;
    if tg(b) - tg(a) < minDur, continue; end
    m = @(x) pmean(x, a, b); q = m(kgh); tv = m(T); gs = m(col('gs')); rem = gaugeat(tank, tg, dt, gw, tg(b));
    if q > 0 && isfinite(rem), en = rem / q; else, en = NaN; end
    cr(end + 1) = struct('t0', tg(a), 't1', tg(b), 'dur', tg(b) - tg(a), 'hp', m(H), 'densAlt', m(A.densAlt), 'isaDev', m(A.isaDev), ...
      'tas', tv, 'gs', gs, 'kgh', q, 'srAir', dv0(tv, q), 'srGnd', dv0(gs, q), 'fuel', rem, 'endur', en, 'range', en * gs, ...
      'w', W((tg(a) + tg(b)) / 2), 'thr', m(col('thr')), 'rpm', m(col('rpm')), 'trq', m(col('trq'))); %#ok<AGROW>
  end
  sr = [cr.srAir]; if any(isfinite(sr)), [~, jb] = max(sr); best = cr(jb).tas; end
end
P.cruise = cr; P.bestCruise = best;

% ---------- ③ 상승 · 하강 ----------
thrL = cfgv(c, 'clbMin'); minDur = cfgv(c, 'clbDur'); bin = cfgv(c, 'clbBin'); wRef = cfgv(c, 'perfWref');
Ts = isaT(H); tsR = ones(N, 1); okT = A.theta > 0; tsR(okT) = Ts(okT) ./ (A.theta(okT) * 288.15);
if tape, rStd = R .* tsR; rTape = R; else, rStd = R; rTape = R ./ tsR; end
up = runs(air & isfinite(H) & R > thrL, tg, minDur);
dn = runs(air & isfinite(H) & R < -thrL, tg, minDur);
idx = cell2mat(arrayfun(@(q) (up(q, 1):up(q, 2))', (1:size(up, 1))', 'UniformOutput', false)); if isempty(idx), idx = zeros(0, 1); end
bins = struct('lo', {}, 'hi', {}, 'sec', {}, 'h', {}, 'rocTape', {}, 'rocStd', {}, 'rocW', {}, 'tas', {}, 'isaDev', {}, 'w', {});
if ~isempty(idx)
  kb = floor(H(idx) / bin); ks = unique(kb); minN = max(1, round(5 / dt));
  if wRef > 0, Wi = arrayfun(W, tg(idx)); kw = Wi / wRef; else, Wi = NaN(size(idx)); kw = ones(size(idx)); end
  for kk = ks(:)'
    s = idx(kb == kk); w = kw(kb == kk); wi = Wi(kb == kk); n = numel(s);
    if n < minN, continue; end
    rw = rStd(s) .* w; rw = rw(isfinite(w));
    bins(end + 1) = struct('lo', kk * bin, 'hi', (kk + 1) * bin, 'sec', n * dt, 'h', mean(H(s)), 'rocTape', mean(rTape(s)), 'rocStd', mean(rStd(s)), ...
      'rocW', mOr(rw, @mean), 'tas', fmean(pick(T, s)), 'isaDev', fmean(A.isaDev(s)), 'w', fmean(wi)); %#ok<AGROW>
  end
end
fit = [];
if numel(bins) >= 3
  y = [bins.rocStd]; if wRef > 0, yw = [bins.rocW]; u = isfinite(yw); y(u) = yw(u); end
  h = [bins.h]; w = [bins.sec]; u = isfinite(y); h = h(u); w = w(u); y = y(u);
  sw = sum(w); sx = sum(w .* h); sy = sum(w .* y); sxx = sum(w .* h .* h); sxy = sum(w .* h .* y); den = sw * sxx - sx * sx;
  if den > 0
    c1 = (sw * sxy - sx * sy) / den; c0 = (sy - c1 * sx) / sw; hTop = max([bins.hi]);
    if c1 < 0, svc = (0.508 - c0) / c1; ab = -c0 / c1; else, svc = NaN; ab = NaN; end
    fit = struct('service', svc, 'absolute', ab, 'extrapolated', ~(svc <= hTop), 'slope', c1, 'intercept', c0, ...
      'weightCorrected', wRef > 0 && any(isfinite([bins.rocW])), 'hTop', hTop);
  end
end
P.climb = struct('segments', segs(up), 'bins', bins, 'ceiling', fit);
ds = segs(dn);
for q = 1:numel(ds)
  ds(q).rate = -ds(q).roc;
  if isfinite(ds(q).tas) && ds(q).roc < 0, ds(q).glide = (ds(q).tas / 3.6) / -ds(q).roc; else, ds(q).glide = NaN; end
end
if isempty(ds), ds = struct('t0', {}, 't1', {}, 'dur', {}, 'h0', {}, 'h1', {}, 'roc', {}, 'tas', {}, 'thr', {}, 'rpm', {}, 'rate', {}, 'glide', {}); end
P.descent = ds;

% ---------- ⑥ 엔진 추세 ----------
P.engine = engine();
P.series = struct('isaDev', A.isaDev, 'delta', A.delta, 'theta', A.theta, 'sigma', A.sigma, 'densAlt', A.densAlt, 'tas', T, 'roc', R, 'air', air);

  function S = segs(rr)
    S = struct('t0', {}, 't1', {}, 'dur', {}, 'h0', {}, 'h1', {}, 'roc', {}, 'tas', {}, 'thr', {}, 'rpm', {});
    for r = 1:size(rr, 1)
      a = rr(r, 1); b = rr(r, 2); m = @(x) pmean(x, a, b);
      S(end + 1) = struct('t0', tg(a), 't1', tg(b), 'dur', tg(b) - tg(a), 'h0', H(a), 'h1', H(b), 'roc', m(R), 'tas', m(T), 'thr', m(col('thr')), 'rpm', m(col('rpm'))); %#ok<AGROW>
    end
  end
  function E = engine()
    E = struct('thr', {}, 'sec', {}, 'rpm', {}, 'trq', {}, 'hp', {}, 'isaDev', {}, 'rpmC', {}, 'trqC', {});
    if ~isfield(V, 'thr') || ~(isfield(V, 'rpm') || isfield(V, 'trq')), return; end
    Pt = col('thr'); wb = cfgv(c, 'engBin'); k = max(1, round(1 / dt));
    i = (k + 1:N - k)';
    i = i(air(i) & isfinite(Pt(i)) & ~(abs(Pt(i + k) - Pt(i - k)) > wb / 2));      % HTML: 앞뒤가 빈 칸이면 고정으로 봄
    if isempty(i), return; end
    key = floor(Pt(i) / wb + 0.5);                                                 % JS Math.round
    th = A.theta(i); de = A.delta(i); rp = pick(col('rpm'), i); tq = pick(col('trq'), i);
    rc = NaN(size(i)); u = th > 0; rc(u) = rp(u) ./ sqrt(th(u));
    tc = NaN(size(i)); u = de > 0; tc(u) = tq(u) ./ de(u);
    hp = H(i); dv = A.isaDev(i); minN = max(1, round(10 / dt));
    for kk = unique(key)'
      s = key == kk; n = sum(s);
      if n < minN, continue; end
      E(end + 1) = struct('thr', mean(Pt(i(s))), 'sec', n * dt, 'rpm', fmean(rp(s)), 'trq', fmean(tq(s)), 'hp', fmean(hp(s)), ...
        'isaDev', fmean(dv(s)), 'rpmC', fmean(rc(s)), 'trqC', fmean(tc(s))); %#ok<AGROW>
    end
  end
end

% ---------------------------------------------------------------------------
function x = colOf(V, k, N)
if isfield(V, k), x = double(V.(k)(:)); else, x = NaN(N, 1); end
end
function x = pick(a, i), if isempty(a), x = NaN(size(i)); else, x = a(i); end, end
function v = pmean(x, a, b)
v = NaN; if isempty(x), return; end
s = x(a:b); s = s(isfinite(s)); if ~isempty(s), v = mean(s); end
end
function v = fmean(x), x = x(isfinite(x)); v = mOr(x, @mean); end
function v = mOr(x, f), if isempty(x), v = NaN; else, v = f(x); end, end
function v = dv0(a, q), if q > 0 && isfinite(a), v = a / q; else, v = NaN; end, end
function T = isaT(h), T = 288.15 - 0.0065 * h; T(h >= 11000) = 216.65; end
function A = atmos(H, O, hasO)
N = numel(H); Ts = isaT(H);
d = (max(1e-6, 1 - 2.25577e-5 * H)) .^ 5.25588; u = H >= 11000; d(u) = 0.223361 * exp(-(H(u) - 11000) / 6341.62);
if hasO, Tk = O + 273.15; else, Tk = Ts; end
ok = isfinite(H) & isfinite(Tk);
A = struct('oat', hasO, 'isaDev', NaN(N, 1), 'delta', NaN(N, 1), 'theta', NaN(N, 1), 'sigma', NaN(N, 1), 'densAlt', NaN(N, 1));
A.delta(ok) = d(ok); A.theta(ok) = Tk(ok) / 288.15; A.sigma(ok) = d(ok) ./ A.theta(ok);
if hasO, A.isaDev(ok) = Tk(ok) - Ts(ok); end
s = A.sigma; s11 = 0.297076; da = NaN(N, 1);
u = s >= s11; da(u) = (1 - s(u) .^ (1 / 4.25588)) / 2.25577e-5;
u = s > 0 & s < s11; da(u) = 11000 - 6341.62 * log(s(u) / s11);
A.densAlt = da;
end
function rr = runs(ok, tg, minDur)
% 참이 이어진 구간 [시작 끝] (칸 번호) 중 minDur 초 넘는 것
ok = ok(:); d = diff([false; ok; false]); a = find(d == 1); b = find(d == -1) - 1;
k = tg(b) - tg(a) >= minDur; rr = [a(k) b(k)];
end
function W = weightOf(G, c, tg)
% HTML acWeightAtOn: 기준중량 + 임무장비 1~4 + 연료 좌 · 중앙 · 우 · 제빙액 (없으면 연료량 전체) — 여기는 공통 시간축 보간
base = cfgv(c, 'acBaseW', 0); K = getfield(fueltanks(G.v), 'weight');      % 연료 탱크 규칙 한 곳 (private/fueltanks.m)
K = K(~cellfun(@(k) strncmp(k, 'pay', 3) && ~any(isfinite(G.v.(k))), K));      % 0.92.1 값이 하나도 없는 임무장비 자료 열은 빼고 입력 값
if ~(base > 0) || isempty(K), W = @(t) NaN; return; end
X = zeros(G.N, 1); pay = 0;
for q = 1:numel(K), X = X + holdfill(double(G.v.(K{q})(:)), tg); end      % 0.92.1 공백 · 드문 기록은 앞 마지막 값 (HTML wtValAt)
for q = 1:4      % 0.91.0 임무장비 1~4 입력, 0.92.0 자료 열 있는 칸은 자료 값 (0.92.1 자료 값이 하나도 없으면 입력 값)
  p = cfgv(c, sprintf('acPay%d', q), 0); kq = sprintf('pay%d', q);
  if isfield(G.v, kq) && any(isfinite(G.v.(kq))), continue; end
  if isfinite(p) && p > 0, pay = pay + p; end
end
W = @(t) base + pay + interp1(tg, X, t, 'linear', NaN);
end
function x = holdfill(x, tg)
% 0.92.1 빈 값은 앞 마지막 값으로, 맨 앞 빈 값은 120 s 안의 첫 값으로 (HTML verdict.js wtValAt)
last = NaN; for i = 1:numel(x), if isfinite(x(i)), last = x(i); else, x(i) = last; end, end
f = find(isfinite(x), 1); if ~isempty(f) && f > 1, k = tg(f) - tg(1:f - 1) <= 120; x(k) = x(f); end
end
