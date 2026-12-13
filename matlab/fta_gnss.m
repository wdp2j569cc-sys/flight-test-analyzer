function Q = fta_gnss(D)
%FTA_GNSS  GNSS 품질 (위성 수 · HDOP) 을 공통 시간축 자료로 다시 계산 (v0.78).
%
%   Q = fta_gnss(D)          D = fta_read(기록, 공통시간축CSV) 또는 fta_receive
%
%   HTML gnss.js 와 같은 정의 (계산 규칙의 정본은 HTML):
%     나쁨 = 위성 수 < gnssMinSat  또는  HDOP > gnssMaxHdop   (두 값 모두 빈 칸이면 판단하지 않음)
%     이어진 나쁜 칸이 gnssMinDur 초 이상이면 한 구간 (길이 = 칸 수 × dt)
%     위치 σ = uPos × max(1, 활주 중 최대 HDOP)   (uPos 는 HDOP 1 기준 1σ, 수평 오차 ≈ UERE × HDOP)
%     활주 = 이륙 활주 시작 ~ 이륙, 착륙 접지 ~ 정지
%
%   Q.has (nsat · hdop) · Q.cover (판단한 칸 비율) · Q.satMin · Q.hdopMax · Q.hdopMean · Q.badDur [s]
%   Q.minSat · Q.maxHdop · Q.minDur (쓴 설정)
%   Q.segs    t0 · t1 (절대 초) · dur · satMin · hdopMax
%   Q.takeoffs · Q.landings   k · hdopMax · satMin · badDur · uPos   (활주 동안)
%   위성 수 · HDOP 열이 모두 없으면 Q = [].
%
%   HTML 기록 results.gnss 와 맞춰 보려면 fta_compare(D, fta_recompute(D)) — GNSS 줄이 같이 나옴.
Q = [];
if ~isstruct(D.grid) || isempty(D.grid), return; end
G = D.grid; c = D.cfg; N = G.N; dt = G.dt;
hasN = isfield(G.v, 'nsat'); hasH = isfield(G.v, 'hdop');
if ~hasN && ~hasH, return; end
ns = NaN(N, 1); hd = NaN(N, 1);
if hasN, ns = double(G.v.nsat(:)); end
if hasH, hd = double(G.v.hdop(:)); end
mS = cfgv(c, 'gnssMinSat'); mH = cfgv(c, 'gnssMaxHdop'); mD = cfgv(c, 'gnssMinDur'); uPos = cfgv(c, 'uPos');
tg = G.t(1) + (0:N - 1)' * dt;
known = isfinite(ns) | isfinite(hd);
bad = known & ((isfinite(ns) & ns < mS) | (isfinite(hd) & hd > mH));

Q = struct();
Q.has = struct('nsat', hasN, 'hdop', hasH);
Q.cover = iff(N > 0, sum(known) / max(N, 1), 0);
Q.satMin = nmin(ns); Q.hdopMax = nmax(hd);
h = hd(isfinite(hd)); Q.hdopMean = iff(isempty(h), NaN, mean(h));
Q.minSat = mS; Q.maxHdop = mH; Q.minDur = mD;

% 이어진 나쁜 칸 → 구간
segs = struct('t0', {}, 't1', {}, 'dur', {}, 'satMin', {}, 'hdopMax', {});
d = diff([0; bad(:); 0]); s0 = find(d == 1); s1 = find(d == -1) - 1;
for q = 1:numel(s0)
  dur = (s1(q) - s0(q) + 1) * dt;
  if dur < mD - 1e-9, continue; end
  w = s0(q):s1(q);
  segs(end + 1) = struct('t0', tg(s0(q)), 't1', tg(s1(q)) + dt, 'dur', dur, 'satMin', nmin(ns(w)), 'hdopMax', nmax(hd(w))); %#ok<AGROW>
end
Q.segs = segs;
Q.badDur = sum([segs.dur]);

% 이착륙 활주 동안 (HTML valid.js eventUncOn → gnssWinOn)
win = @(a, b) winOf(ns, hd, bad, a, b, N, dt, uPos);
Q.takeoffs = struct('k', {}, 'hdopMax', {}, 'satMin', {}, 'badDur', {}, 'uPos', {});
for j = 1:numel(D.takeoffs)
  e = D.takeoffs(j); w = win(e.rollStart.i, e.liftoff.i); w.k = e.k;
  Q.takeoffs(end + 1) = w;
end
Q.landings = Q.takeoffs([]);
for j = 1:numel(D.landings)
  e = D.landings(j); w = win(e.touchdown.i, e.rollEnd.i); w.k = e.k;
  Q.landings(end + 1) = w;
end
end

function w = winOf(ns, hd, bad, a, b, N, dt, uPos)
w = struct('k', NaN, 'hdopMax', NaN, 'satMin', NaN, 'badDur', NaN, 'uPos', NaN);
if ~isfinite(a) || ~isfinite(b), return; end
i0 = max(1, min(a, b)); i1 = min(N, max(a, b)); r = i0:i1;
w.hdopMax = nmax(hd(r)); w.satMin = nmin(ns(r)); w.badDur = sum(bad(r)) * dt;
w.uPos = uPos * iff(isfinite(w.hdopMax), max(1, w.hdopMax), 1);
end

function v = nmin(x), x = x(isfinite(x)); if isempty(x), v = NaN; else, v = min(x); end, end
function v = nmax(x), x = x(isfinite(x)); if isempty(x), v = NaN; else, v = max(x); end, end
