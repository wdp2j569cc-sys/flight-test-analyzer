function W = fta_acwind(D, type, k)
%FTA_ACWIND  이착륙 바람: FAA AC 25-7D Chg 1 9.5.2.3 구간 평균과 돌풍 (HTML acWind 와 같은 계산).
%
%   W = fta_acwind(D, 'to', 1)
%
%   평균 구간 (AC 25-7D 9.5.2.3.5)
%     이륙: 브레이크 해제(이륙시작) → 50 ft (15.24 m)
%     착륙: 50 ft → 시험 끝 (완전 정지, 없으면 착륙활주 끝)
%     50 ft 를 못 찾으면 이륙완료(또는 이륙) · 접근 기준높이(또는 접지)로 대신 (W.found50ft = false)
%   높이 보정 (3.1.5, 14 CFR 25.21(f)): V10 = V × (10/H)^(1/7), H 는 5 ft(1.524 m) 이상만
%     풍속·풍향 열(측정): H = 풍속계 높이 (분석 설정 windH, 기본 10 m)
%     기체 계산 바람(w_ws·w_wd) · TAS−GS: H = 기체 높이 + 대기자료 센서 지상 높이 (windAdsH, 기본 2 m)
%   평균 = ∫V dt / 유효 자료 시간 (9.5.2.3.7, 사다리꼴)
%   돌풍 = 가운데 이동평균(gustSec, 기본 3 s, 1 s 이상) 의 최대 |값| — 같은 구간
%
%   W.i0, W.i1          구간 처음·끝 행 번호 (D.grid, 1부터)      W.t0, W.t1  시각
%   W.from, W.to        구간 처음·끝 이름                       W.found50ft
%   W.hdg               진행 방위 [°] (fta_frame)
%   W.head, W.cross     성분 [km/h, 10 m] 행마다 (정풍 + 앞에서, 측풍 + 오른쪽에서) — 쓴 자료
%   W.tg                TAS − GS 정풍 [km/h, 10 m] (활주 중, 대기속도 > 40 km/h)
%   W.gustSeries        측풍 가운데 이동평균 (구간 안만)
%   W.headMean, W.crossMean, W.gust, W.maxTail   [km/h]
%   W.headSrc, W.crossSrc   'meas' (풍속·풍향 열) / 'est' (기체 계산) / 'tg' (TAS − GS) / ''
G = D.grid; c = D.cfg; N = G.N; dt = G.dt;
FT50 = 15.24; HMIN = 1.524;
k10 = @(H) (10 ./ max(HMIN, H)) .^ (1 / 7);
if strcmpi(type, 'to'), e = D.takeoffs(k); else, e = D.landings(k); end
h = height(D, e, type, c);
lim = round(120 / dt);
W = struct('i0', NaN, 'i1', NaN, 't0', NaN, 't1', NaN, 'from', '', 'to', '', 'found50ft', false, 'hdg', NaN, ...
  'head', NaN(N, 1), 'cross', NaN(N, 1), 'tg', NaN(N, 1), 'gustSeries', NaN(N, 1), ...
  'headMean', NaN, 'crossMean', NaN, 'gust', NaN, 'maxTail', NaN, 'headSrc', '', 'crossSrc', '', 'cover', NaN, 'gustSec', NaN);
% --- 구간
if strcmpi(type, 'to')
  a = e.rollStart.i; b = NaN;
  for i = e.liftoff.i:min(N, e.liftoff.i + lim - 1), if isfinite(h(i)) && h(i) >= FT50, b = i; break; end, end
  W.from = '브레이크 해제 (이륙시작)';
  if isfinite(b), W.to = '50 ft'; W.found50ft = true;
  elseif isfinite(e.complete.i), b = e.complete.i; W.to = '이륙완료 (50 ft 없음)';
  else, b = e.liftoff.i; W.to = '이륙 (50 ft 없음)';
  end
else
  Dd = e.touchdown.i; a = NaN;
  for i = Dd - 1:-1:max(1, Dd - lim) + 1, if isfinite(h(i)) && h(i) >= FT50, a = i; break; end, end
  if isfinite(a), W.from = '50 ft'; W.found50ft = true;
  elseif isfinite(e.gate.i), a = e.gate.i; W.from = '접근 기준높이 (50 ft 없음)';
  else, a = Dd; W.from = '접지 (50 ft 없음)';
  end
  [b, W.to] = testEnd(D, e, c);
end
W.i0 = a; W.i1 = b; W.t0 = G.t(a); W.t1 = G.t(b);
W.hdg = fta_frame(D, type, k).hdg;
% --- 성분 (10 m)
hs = h; hs(~isfinite(hs)) = 0; kA = k10(max(0, hs) + getc(c, 'windAdsH', 2));
gsec = min(30, max(1, getc(c, 'gustSec', 3))); W.gustSec = gsec;
kk = max(1, floor(gsec / dt / 2 + 0.5));
r0 = max(1, a - kk); r1 = min(N, b + kk); rr = r0:r1;      % HTML 과 같은 계산 범위 (돌풍 끝 효과까지 같게)
meas = comp(G, 'wspd', 'wdir', W.hdg, k10(getc(c, 'windH', 10)) * ones(N, 1));
est = comp(G, 'w_ws', 'w_wd', W.hdg, kA);
W.tg = tasGs(G, kA, rr);
has = @(X) ~isempty(X) && any(isfinite(X{1}(rr)));
if has(meas), C = meas; W.crossSrc = 'meas'; W.headSrc = 'meas';
elseif has(est), C = est; W.crossSrc = 'est'; W.headSrc = 'est';
else, C = {}; if any(isfinite(W.tg(rr))), W.headSrc = 'tg'; end
end
if ~isempty(C), W.head = C{1}; W.cross = C{2}; elseif strcmp(W.headSrc, 'tg'), W.head = W.tg; end
% --- 평균 · 돌풍 (구간 안)
if ~isempty(W.headSrc)
  [W.headMean, ~, gh] = stat(W.head, rr, a, b, kk, dt);
  gh = gh(a - r0 + 1:b - r0 + 1);
  if any(isfinite(gh)), W.maxTail = min(gh); if W.maxTail >= 0, W.maxTail = NaN; end, end
end
if ~isempty(W.crossSrc)
  [W.crossMean, W.gust, gc, W.cover] = stat(W.cross, rr, a, b, kk, dt);
  W.gustSeries(a:b) = gc(a - r0 + 1:b - r0 + 1);
end
end

% =============================================================================
function [b, name] = testEnd(D, e, c)
% 시험 끝: 완전 정지 (활주 끝 뒤 20 s 안에 GS < fullStopGs 가 1 s 이어짐, HTML computeEvents) · 없으면 착륙활주 끝
G = D.grid; N = G.N; dt = G.dt; Dd = e.touchdown.i; E = e.rollEnd.i;
b = E; name = '착륙활주 끝';
if ~isfinite(E) || E <= Dd, b = Dd; end
ended = ~isfield(e, 'rollEnded') || isempty(e.rollEnded) || isequal(e.rollEnded, true) || isequal(e.rollEnded, 1);
if ~ended, name = '자료 끝 (정지 전)'; return; end
if ~isfield(G.v, 'gs') || ~isfinite(E), return; end
gs = fta_si(G, 'gs') * 3.6; lim = getc(c, 'fullStopGs', 5); hold = max(1, floor(1 / dt + 0.5));
for i = Dd:min(N, E + floor(20 / dt + 0.5))
  w = i:min(N, i + hold - 1);
  if all(gs(w) < lim), b = i; name = '완전 정지'; return; end
end
end

function h = height(D, e, type, c)
% 지면 위 높이 (HTML evtHeight 와 같음): 레이더 고도 (이륙은 toRef 가 radalt 일 때), 아니면 고도 − 이륙·접지 순간 고도
G = D.grid; ref = 'radalt'; if isfield(c, 'toRef') && ischar(c.toRef), ref = c.toRef; end
if isfield(G.v, 'radalt') && (~strcmpi(type, 'to') || strcmp(ref, 'radalt')), h = fta_si(G, 'radalt'); return; end
if strcmpi(type, 'to'), r = e.liftoff.i; else, r = e.touchdown.i; end
for kk = {'alt_msl', 'alt_wgs'}
  if isfield(G.v, kk{1}), x = fta_si(G, kk{1}); h = x - x(r); return; end
end
h = NaN(G.N, 1);
end

function X = comp(G, ks, kd, hd, kf)
X = {};
if ~isfield(G.v, ks) || ~isfield(G.v, kd) || ~isfinite(hd), return; end
ws = fta_si(G, ks) * 3.6; wd = G.v.(kd);
X = {kf .* ws .* cosd(wd - hd), kf .* ws .* sind(wd - hd)};
end

function d = tasGs(G, kA, rr)
% TAS − GS (정풍만, 활주 중): 대기속도 > 40 km/h · GS > 20 km/h, ±0.5 s 평균 (계산 범위 rr 안에서)
d = NaN(G.N, 1);
tk = ''; for q = {'tas', 'w_tas'}, if isfield(G.v, q{1}), tk = q{1}; break; end, end
ek = ''; for q = {'eas', 'cas', 'tas', 'w_tas'}, if isfield(G.v, q{1}), ek = q{1}; break; end, end
if isempty(tk) || ~isfield(G.v, 'gs'), return; end
tas = fta_si(G, tk) * 3.6; gs = fta_si(G, 'gs') * 3.6; E = fta_si(G, ek) * 3.6;
k1 = max(1, floor(0.5 / G.dt + 0.5)); i0 = rr(1); i1 = rr(end);
for i = rr
  if ~(E(i) > 40 && gs(i) > 20), continue; end
  j = max(i0, i - k1):min(i1, i + k1); x = tas(j) - gs(j); ok = isfinite(x) & E(j) > 40;
  if any(ok), d(i) = kA(i) * mean(x(ok)); end
end
end

function [m, gu, gs, cover] = stat(A, rr, a, b, kk, dt)
% 사다리꼴 평균 (유효 자료 시간) · 가운데 이동평균 (±kk, 절반 이상 있을 때) 의 최대 |값|
x = A(rr); n = numel(x); w = 2 * kk + 1; gs = NaN(n, 1);
for i = 1:n
  y = x(max(1, i - kk):min(n, i + kk)); y = y(isfinite(y));
  if 2 * numel(y) >= w, gs(i) = mean(y); end
end
j = (a:b) - rr(1) + 1; s = 0; d = 0; gu = NaN;
for q = 1:numel(j)
  p = j(q);
  if q < numel(j) && isfinite(x(p)) && isfinite(x(p + 1)), s = s + (x(p) + x(p + 1)) / 2 * dt; d = d + dt; end
  if isfinite(gs(p)) && ~(abs(gs(p)) <= abs(gu)), gu = gs(p); end
end
m = NaN; if d > 0, m = s / d; end
cover = d / max(dt, (b - a) * dt);
end

function v = getc(c, f, d), v = d; if isstruct(c) && isfield(c, f), x = c.(f); if ischar(x), x = str2double(x); end, if isnumeric(x) && isscalar(x) && isfinite(x), v = x; end, end, end
