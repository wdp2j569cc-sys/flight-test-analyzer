function [same, R, bad] = fta_usar2(caseFile, gridFile, quiet)
%FTA_USAR2  v0.52 판정(이륙 포기 · 복행 · 착륙 퍼포이징 · 지상 루프)을 공통 시간축으로 다시 계산 — HTML(usar2.js)과 따로 만든 구현.
%
%   [same, R, bad] = fta_usar2(caseFile, gridFile)          예제(case JSON + CSV)를 다시 계산해 HTML 결과와 비교
%   [same, R, bad] = fta_usar2(caseFile, gridFile, true)    출력 없이
%   R = fta_usar2(G, cfg, landing)                           계산만 (G = 아래 필드, cfg = 설정 구조체)
%
%   G 필드: dt [s] · N · gs [km/h] · st (1 = 지상, 0 = 공중) · mode · brake · radalt [m] · pitch [°] · hdg [°] · cas [km/h] · lat · lon [°]
%           (mode 아래는 없어도 됨 — 없으면 그 계산을 건너뜀)
%   cfg.runways: HTML 설정에 입력한 활주로 (name · lat1 · lon1 · lat2 · lon2, n1 · n2 는 없어도 됨)
%   landing: touchdown · stop (행 번호, 1부터) — 활주로 · 진행 방향은 접지점 위경도로 찾음
%   R.rto(k) : start · startBy · decision · decisionBy · stop · stopBy · peak · vmax · vDecision · asDecision ·
%              accelStop · stopDist [m] · tStop [s] · decel [m/s²] · runway · dir · remain (남은 활주로) [m] · maxCross [m] · estimated
%   R.ga(k)  : start · startBy · min · climbEnd · hStart · hMin · loss [m] · gradient [%] · dist [m] · tClimb [s] · vmin [km/h] ·
%              runway · along (최저점 시단 거리) · cross (편차) [m]
%   R.dynamics.runway · dir · porpoise : swings · cycles · maxPP [°] · amp    R.dynamics.groundLoop : maxRate [°/s] · maxDev [°]
%   R.verdict(k): ev · item · value · st (적합 · 부적합 · 주의 · 판정 보류 · 기준 없음)
%
%   정의 (Python matlab/tests/usar2_check.py 와 같음, docs 와 HTML usar2.js 머리말 참고)
%     이륙 포기: 지상에서 GS 가 rollGs 를 넘어 가속 → 공중에 안 뜨고 GS ≤ stopGs, 최대 GS ≥ max(rollGs, rtoGs).
%       방식 신호가 있으면 자동이륙 · 이륙중지 방식을 거친 것만. 시작 = 브레이크 해제 → 자동이륙 방식 → GS 기준값 (앞 60 s),
%       결심 = 이륙중지 방식 진입 (없으면 최대 GS), 정지 = 30 s 안 GS < fullStopGs 1 s.
%     복행: 공중 구간마다 복행 방식 진입 → 60 s 안 최저점, 또는 높이로 (gaMaxH 이하 · 앞뒤 5 s 최저 · 앞 60 s 에 15 m 넘게
%       내려옴 · 뒤 120 s 안 gaClimb 넘게 올라감). 상승 구배 = 높이 차 ÷ GS 적분 거리 × 100.
%     퍼포이징: 접지 → 정지(최대 30 s) 피치, porpAmp° 히스테리시스 극값 사이 = 오르내림 한 번, 2번 = 1주기.
%     지상 루프: 기수 방위(360° 이어 붙임) 0.5 s 기울기 최대, 활주로 방위와 차이 최대.
%     활주로: 1번 끝 기준 평면(동 = 경도차 × 111320 cos(위도1), 북 = 위도차 × 111320). 그 점에서 편차 300 m 안 · 양 끝
%       1000 m 안의 가장 가까운 활주로, 진행 방향 = 앞뒤 위치의 시단 거리 증감 (10 s 안 가장 가까운 위치).
%       남은 활주로 = 길이 − 정지점 시단 거리, 최대 중심선 편차 = 이륙 시작 → 정지 편차(앞뒤 3칸 중앙값)의 최대 |값|.
%
%   예: [same, R] = fta_usar2('examples/usar2_case.json', 'examples/usar2_grid.csv')

if isstruct(caseFile)           % 계산만
  same = compute(caseFile, gridFile, quiet); return;
end
if nargin < 3, quiet = false; end
C = jsondecode(fta_readtext(caseFile));
G0 = fta_read_grid(gridFile, C.grid);
G = struct('dt', C.grid.dt, 'N', G0.N);
for k = {'gs', 'st', 'mode', 'brake', 'radalt', 'pitch', 'hdg', 'cas', 'lat', 'lon'}
  if isfield(G0.v, k{1}), G.(k{1}) = G0.v.(k{1})(:); end
end
R = compute(G, C.cfg, C.landing);
H = C.html; bad = {};
bad = cmpList(bad, '이륙 포기', R.rto, H.rto);
bad = cmpList(bad, '복행', R.ga, H.ga);
bad = cmpList(bad, 'porpoise', R.dynamics.porpoise, H.dynamics.porpoise);
bad = cmpList(bad, 'groundLoop', R.dynamics.groundLoop, H.dynamics.groundLoop);
bad = cmpList(bad, '착륙 활주로', struct('runway', R.dynamics.runway, 'dir', R.dynamics.dir), struct('runway', H.dynamics.runway, 'dir', H.dynamics.dir));
bad = cmpList(bad, '판정', R.verdict, H.verdict);
same = isempty(bad);
if ~quiet
  fprintf('usar2 확인: 이륙 포기 %d · 복행 %d · 퍼포이징 %d주기 · 지상 루프 %.3g °/s\n', numel(R.rto), numel(R.ga), ...
    R.dynamics.porpoise.cycles, R.dynamics.groundLoop.maxRate);
  for i = 1:numel(bad), fprintf('  다름: %s\n', bad{i}); end
  if same, fprintf('HTML 과 같음\n'); else, fprintf('다름 %d개\n', numel(bad)); end
end
end

% ---------------------------------------------------------------- 계산
function R = compute(G, c, L)
R = struct();
G.rws = {};
if isfield(c, 'runways') && ~isempty(c.runways)
  rw = c.runways; if ~iscell(rw), rw = num2cell(rw); end
  for i = 1:numel(rw), g = rwyGeom(rw{i}); if ~isempty(g), G.rws{end + 1} = g; end, end
end
R.rto = detectRto(G, c);
R.ga = detectGa(G, c);
R.dynamics = ldDyn(G, c, L);
R.rws = G.rws; R.verdict = verdicts(R, c); R = rmfield(R, 'rws');
end

function S = modeSet(v, pat, table)
% core.js enumTable · enumKeys 와 같음: 0x58 → 88 과 58, 01 꼴 → 2진 · 10진
S = [];
if isnumeric(v) && ~isempty(v), S = v(1); return; end
s = strtrim(fstr(struct('v', v), 'v'));
if ~isempty(s)
  if ~isempty(regexpi(s, '^0x[0-9a-f]+$', 'once')), x = hex2dec(s(3:end)); else, x = str2double(s); end
  if isfinite(x), S = x; end
  return;
end
if isempty(pat), return; end
lines = regexp(fstr(struct('v', table), 'v'), '\r?\n|;', 'split');
for i = 1:numel(lines)
  t = regexp(strtrim(lines{i}), '^([^\s=:,]+)\s*[=:,]?\s*(.+)$', 'tokens', 'once');
  if isempty(t) || isempty(regexpi(t{2}, pat, 'once')), continue; end
  tok = t{1};
  if ~isempty(regexpi(tok, '^0x[0-9a-f]+$', 'once'))
    S(end + 1) = hex2dec(tok(3:end));
    if ~isempty(regexpi(tok, '^0x[0-9]+$', 'once')), S(end + 1) = str2double(tok(3:end)); end
  elseif ~isempty(regexp(tok, '^[01]{2,}$', 'once'))
    S(end + 1) = bin2dec(tok); S(end + 1) = str2double(tok);
  elseif isfinite(str2double(tok))
    S(end + 1) = str2double(tok);
  end
end
end

function d = gsDist(G, c, a, b)
d = fta_gs_distance(G.gs / 3.6, G.dt, a, b, cfgv(c, 'gsBridge'));
end

function out = detectRto(G, c)
out = struct('start', {}, 'startBy', {}, 'decision', {}, 'decisionBy', {}, 'stop', {}, 'stopBy', {}, 'peak', {}, 'vmax', {}, ...
  'vDecision', {}, 'asDecision', {}, 'accelStop', {}, 'stopDist', {}, 'tStop', {}, 'decel', {}, 'runway', {}, 'dir', {}, ...
  'remain', {}, 'maxCross', {}, 'estimated', {});
if ~isfield(G, 'gs') || ~isfield(G, 'st'), return; end
N = G.N; dt = G.dt; gs = G.gs; st = G.st; hasM = isfield(G, 'mode'); hasB = isfield(G, 'brake');
tbl = fstr(c, 'modeTable');
ato = modeSet(cfgget(c, 'atoMode'), '', tbl);
rto = modeSet(cfgget(c, 'rtoMode'), '이륙\s*(중지|포기|중단)|reject|abort', tbl);
modeOn = hasM && (~isempty(ato) || ~isempty(rto));
roll = cfgv(c, 'rollGs'); stp = cfgv(c, 'stopGs'); full = cfgv(c, 'fullStopGs');
vMin = max(roll, cfgv(c, 'rtoGs'));
hold = max(1, round(1 / dt)); gap = max(1, round(cfgv(c, 'gsBridge') / dt));
prevEnd = 1; i = 2;
while i <= N
  if ~(st(i) == 1 && gs(i) > roll && ~(gs(i - 1) > roll) && st(i - 1) == 1), i = i + 1; continue; end
  j = i; pk = i; air = false; last = i;
  while j < N
    if st(j) == 0, air = true; break; end
    if isfinite(gs(j))
      last = j;
      if gs(j) <= stp, break; end
      if gs(j) > gs(pk), pk = j; end
    elseif j - last > gap
      break;
    end
    j = j + 1;
  end
  w0 = max([2, i - round(60 / dt), prevEnd + 1]); prevEnd = j;
  if air || ~(gs(pk) >= vMin) || ~(gs(j) <= stp), i = j + 1; continue; end
  a = -1; aBy = 'GS 기준값';
  if hasB
    b = G.brake; br = cfgv(c, 'brakeRel');
    for k = i:-1:w0 + 1
      if isfinite(b(k)) && abs(b(k) - br) < 1e-9 && isfinite(b(k - 1)) && abs(b(k - 1) - br) >= 1e-9, a = k; aBy = '브레이크 해제'; break; end
    end
  end
  if a < 0 && hasM && ~isempty(ato)
    k = edge(G.mode, ato, w0, i); if k > 0, a = k; aBy = '자동이륙 방식 진입'; end
  end
  if a < 0, a = i; end
  if modeOn && ~any(ismember(G.mode(a:j), ato)) && ~any(ismember(G.mode(a:j), rto)), i = j + 1; continue; end
  dm = -1; if hasM, dm = edge(G.mode, rto, a, j); end
  if dm > 0, d = dm; dBy = '이륙중지 방식 진입'; else, d = pk; dBy = '최대 GS 시점 (감속 시작)'; end
  s = -1; lim = min(N, j + round(30 / dt));
  for k = d:lim
    if gs(k) < full && all(gs(k:min(N, k + hold - 1)) < full), s = k; break; end
  end
  if s > 0, sName = '정지'; else, sName = sprintf('GS < %g km/h', stp); s = j; end
  vd = gs(d); tS = (s - d) * dt; gss = gs(s); if ~isfinite(gss), gss = 0; end
  as = NaN; if isfield(G, 'cas'), as = G.cas(d); end
  dec = NaN; if tS > 0 && isfinite(vd), dec = (vd - gss) / 3.6 / tS; end
  Rw = pickAt(G, d); dr = rwyDir(G, Rw, a, s); rem = NaN; lab = [];
  if ~isempty(Rw), lab = Rw.label; al = rwyPos(Rw, G.lat(s), G.lon(s), dr); if isfinite(al), rem = Rw.len - al; end, end
  out(end + 1) = struct('start', a, 'startBy', aBy, 'decision', d, 'decisionBy', dBy, 'stop', s, 'stopBy', sName, 'peak', pk, ...
    'vmax', gs(pk), 'vDecision', vd, 'asDecision', as, 'accelStop', gsDist(G, c, a, s), 'stopDist', gsDist(G, c, d, s), ...
    'tStop', tS, 'decel', dec, 'runway', lab, 'dir', dr, 'remain', rem, 'maxCross', maxCross(G, Rw, a, s, dr), 'estimated', ~modeOn); %#ok<AGROW>
  i = j + 1;
end
end

function k = edge(M, S, a, b)
k = -1; if isempty(S), return; end
for i = max(2, a):b
  if any(M(i) == S) && ~any(M(i - 1) == S), k = i; return; end
end
end

function out = detectGa(G, c)
out = struct('start', {}, 'startBy', {}, 'min', {}, 'climbEnd', {}, 'hStart', {}, 'hMin', {}, 'loss', {}, 'gradient', {}, ...
  'dist', {}, 'tClimb', {}, 'vmin', {}, 'runway', {}, 'along', {}, 'cross', {});
if ~isfield(G, 'radalt') || ~isfield(G, 'st'), return; end
N = G.N; dt = G.dt; st = G.st; H = G.radalt;
gam = modeSet(cfgget(c, 'gaMode'), '복행|go\s*-?\s*around|balk', fstr(c, 'modeTable'));
hMax = cfgv(c, 'gaMaxH'); if ~(hMax > 0), hMax = 60; end
climb = cfgv(c, 'gaClimb'); if ~(climb > 0), climb = 30; end
desc = 15; w60 = round(60 / dt); w5 = max(1, round(5 / dt));
p = 1;
while p <= N
  if st(p) ~= 0, p = p + 1; continue; end
  q = p; while q < N && st(q + 1) == 0, q = q + 1; end
  used = [];
  if isfield(G, 'mode') && ~isempty(gam)
    for i = p + 1:q
      if any(G.mode(i) == gam) && ~any(G.mode(i - 1) == gam)
        m = i;
        for k = i:min(q, i + w60), if isfinite(H(k)) && ~(H(k) >= H(m)), m = k; end, end
        out(end + 1) = add(i, m, '복행 방식 진입'); used(end + 1) = m; %#ok<AGROW>
      end
    end
  end
  m = p + w5;
  while m <= q - 1
    hm = H(m);
    if isfinite(hm) && hm <= hMax
      win = H(max(p, m - w5):min(q, m + w5));
      if ~any(isfinite(win) & win < hm)
        pre = max([-Inf; H(max(p, m - w60):m - 1)]);  % max 는 NaN 을 건너뜀
        post = max([-Inf; H(m + 1:min(q, m + 2 * w60))]);
        if pre >= hm + desc && post >= hm + climb
          if ~any(abs(used - m) <= w60)
            out(end + 1) = add(-1, m, '높이로 찾음 (방식 신호 없음: 최저점 기준)'); used(end + 1) = m; %#ok<AGROW>
          end
          m = m + w60;
        end
      end
    end
    m = m + 1;
  end
  p = q + 1;
end
if ~isempty(out), [~, o] = sort([out.min]); out = out(o); end

  function r = add(ini, m, by)
    k2 = -1;
    for k = m:min(N, m + 2 * w60) - 1
      if st(k) == 1, break; end
      if isfinite(H(k)) && H(k) >= H(m) + climb, k2 = k; break; end
    end
    hIni = NaN; if ini > 0, hIni = H(ini); end
    dist = NaN; if k2 > 0, dist = gsDist(G, c, m, k2); end
    vmin = NaN;
    if isfield(G, 'cas')
      j0 = m; if ini > 0, j0 = ini; end
      j1 = m; if k2 > 0, j1 = k2; end
      v = G.cas(j0:j1); v = v(isfinite(v)); if ~isempty(v), vmin = min(v); end
    end
    grad = NaN; if dist > 0, grad = (H(k2) - H(m)) / dist * 100; end
    tc = NaN; if k2 > 0, tc = (k2 - m) * dt; end
    Rw = pickAt(G, m); lab = []; al = NaN; cr = NaN;
    if ~isempty(Rw), lab = Rw.label; [al, cr] = rwyPos(Rw, G.lat(m), G.lon(m), rwyDir(G, Rw, max(1, m - w60), m)); end
    r = struct('start', iff(ini > 0, ini, -1), 'startBy', by, 'min', m, 'climbEnd', k2, 'hStart', hIni, 'hMin', H(m), ...
      'loss', hIni - H(m), 'gradient', grad, 'dist', dist, 'tClimb', tc, 'vmin', vmin, 'runway', lab, 'along', al, 'cross', cr);
  end
end

function o = ldDyn(G, c, L)
dt = G.dt; i0 = L.touchdown; i1 = min([L.stop, i0 + floor(30 / dt + 1e-9), G.N]);
A = cfgv(c, 'porpAmp'); if ~(A > 0), A = 2; end
Rw = pickAt(G, i0); dr = rwyDir(G, Rw, i0, L.stop); lab = []; if ~isempty(Rw), lab = Rw.label; end
o = struct('runway', lab, 'dir', dr, 'porpoise', [], 'groundLoop', []);
if isfield(G, 'pitch')
  ext = NaN; last = NaN; hi = -Inf; lo = Inf; dirn = 0; n = 0; pp = 0;
  for j = i0:i1
    v = G.pitch(j); if ~isfinite(v), continue; end
    turn = 0;
    if dirn > 0
      if v > ext, ext = v; elseif ext - v >= A, turn = -1; end
    elseif dirn < 0
      if v < ext, ext = v; elseif v - ext >= A, turn = 1; end
    else
      hi = max(hi, v); lo = min(lo, v);
      if hi - v >= A, dirn = -1; ext = v; elseif v - lo >= A, dirn = 1; ext = v; end
    end
    if turn ~= 0
      if isfinite(last), n = n + 1; pp = max(pp, abs(ext - last)); end
      last = ext; ext = v; dirn = turn;
    end
  end
  o.porpoise = struct('swings', n, 'cycles', floor(n / 2), 'maxPP', pp, 'amp', A);
end
if isfield(G, 'hdg')
  j = (i0:i1)'; h = G.hdg(j); ok = isfinite(h); ts = (j(ok) - 1) * dt; h = h(ok);
  hs = h; off = 0;
  for k = 2:numel(h)
    d = h(k) + off - hs(k - 1);
    if d > 180, off = off - 360; elseif d < -180, off = off + 360; end
    hs(k) = h(k) + off;
  end
  rate = NaN; q = 1; n = numel(ts);
  for k = 1:n
    while q <= n && ts(q) < ts(k) + 0.5, q = q + 1; end
    r = q - 1;
    if r > k && ts(r) - ts(k) > 0.2
      x = abs((hs(r) - hs(k)) / (ts(r) - ts(k)));
      if ~(x <= rate), rate = x; end
    end
  end
  dev = NaN;
  if ~isempty(Rw)
    rh = Rw.hdg; if dr < 0, rh = mod(rh + 180, 360); end
    dv = abs(mod(hs + cfgv(c, 'hdgVar') - rh + 180, 360) - 180);
    if ~isempty(dv), dev = max(dv); end
  end
  o.groundLoop = struct('maxRate', rate, 'maxDev', dev);
end
end

function V = verdicts(R, c)
V = struct('ev', {}, 'item', {}, 'value', {}, 'st', {});
for k = 1:numel(R.rto)
  r = R.rto(k); nm = sprintf('이륙 포기 #%d', k);
  V(end + 1) = row(nm, '가속-정지 거리', r.accelStop, fta_verdict_upper(r.accelStop, NaN, cfgv(c, 'accAsd'), 'simple')); %#ok<AGROW>
  s = '기준 없음'; if ~isempty(r.runway) && isfinite(r.remain), s = iff(r.remain >= 0, '적합', '부적합'); end
  V(end + 1) = row(nm, '남은 활주로', r.remain, s); %#ok<AGROW>
  lim = cfgv(c, 'accCross'); if ~(lim > 0), lim = 0; if ~isempty(r.runway), w = NaN; for q = 1:numel(R.rws), if strcmp(R.rws{q}.label, r.runway), w = R.rws{q}.width; break; end, end, if ~(w > 0), w = cfgv(c, 'rwyWidth'); end, if w > 0, lim = w / 2; end, end, end   % v0.64: 활주로마다 폭
  V(end + 1) = row(nm, '최대 중심선 편차', abs(r.maxCross), fta_verdict_upper(abs(r.maxCross), NaN, lim, 'simple')); %#ok<AGROW>
end
dh = cfgv(c, 'acDh'); mh = cfgv(c, 'gaMinH'); gg = cfgv(c, 'gaGrad');
for k = 1:numel(R.ga)
  a = R.ga(k); nm = sprintf('복행 #%d', k);
  s = '기준 없음'; if dh > 0 && isfinite(a.hStart), s = iff(a.hStart >= dh, '적합', '주의'); end
  V(end + 1) = row(nm, '복행 시작 높이', a.hStart, s); %#ok<AGROW>
  s = '적합'; if mh > 0, s = iff(a.hMin >= mh, '적합', '부적합'); end
  V(end + 1) = row(nm, '최저 높이', a.hMin, s); %#ok<AGROW>
  s = '판정 보류';
  if isfinite(a.gradient), s = '기준 없음'; if gg > 0, s = iff(a.gradient >= gg, '적합', '부적합'); end, end
  V(end + 1) = row(nm, '상승 구배', a.gradient, s); %#ok<AGROW>
end
P = R.dynamics.porpoise; Q = R.dynamics.groundLoop;
pc = cfgv(c, 'porpCyc'); if ~(pc > 0), pc = 2; end
lr = cfgv(c, 'gloopRate'); lh = cfgv(c, 'gloopHdg');
if ~isempty(P), V(end + 1) = row('착륙 #1', '퍼포이징', P.cycles, iff(P.cycles >= pc, '주의', '적합')); end
if ~isempty(Q)
  s = '기준 없음'; if lr > 0 && isfinite(Q.maxRate), s = iff(Q.maxRate > lr, '주의', '적합'); end
  V(end + 1) = row('착륙 #1', '지상 루프 변화율', Q.maxRate, s);
  s = '기준 없음'; if lh > 0, s = iff(Q.maxDev > lh, '주의', '적합'); end
  V(end + 1) = row('착륙 #1', '지상 루프 방향 차이', Q.maxDev, s);
end
end

% ---------------------------------------------------------------- 활주로 (HTML 과 따로 짠 평면 근사)
function g = rwyGeom(r)
g = [];
a = [fnum(r, 'lat1') fnum(r, 'lon1') fnum(r, 'lat2') fnum(r, 'lon2')];
if ~all(isfinite(a)), return; end
ky = 111320; kx = ky * cos(a(1) * pi / 180);
p2 = [(a(4) - a(2)) * kx, (a(3) - a(1)) * ky]; len = hypot(p2(1), p2(2));
if len < 10, return; end
u = p2 / len; hdg = mod(atan2(u(1), u(2)) * 180 / pi + 360, 360);
n1 = fstr(r, 'n1'); if isempty(n1), n1 = rwyNo(hdg); end
n2 = fstr(r, 'n2'); if isempty(n2), n2 = rwyNo(mod(hdg + 180, 360)); end
lab = [n1 '/' n2]; if ~isempty(fstr(r, 'name')), lab = [fstr(r, 'name') ' ' lab]; end
wd = fnum(r, 'width'); if ~(wd > 0 && wd < 1000), wd = NaN; end
g = struct('la1', a(1), 'lo1', a(2), 'kx', kx, 'ky', ky, 'len', len, 'u', u, 'hdg', hdg, 'label', lab, 'width', wd);
end

function s = rwyNo(h)
n = mod(round(h / 10), 36); if n == 0, n = 36; end
s = sprintf('%02d', n);
end

function [al, cr] = rwyPos(g, lat, lon, dr)
al = NaN; cr = NaN;
if isempty(g) || ~isfinite(lat) || ~isfinite(lon), return; end
e = (lon - g.lo1) * g.kx; n = (lat - g.la1) * g.ky;
al = e * g.u(1) + n * g.u(2); cr = e * g.u(2) - n * g.u(1);
if dr < 0, al = g.len - al; cr = -cr; end
end

function g = pickAt(G, i)
g = []; if ~isfield(G, 'lat') || ~isfield(G, 'lon'), return; end
bx = 300;
for k = 1:numel(G.rws)
  [al, cr] = rwyPos(G.rws{k}, G.lat(i), G.lon(i), 1);
  if isfinite(al) && al >= -1000 && al <= G.rws{k}.len + 1000 && abs(cr) < bx, bx = abs(cr); g = G.rws{k}; end
end
end

function d = rwyDir(G, g, i0, i1)
d = 1; if isempty(g) || ~isfield(G, 'lat'), return; end
N = G.N; w = round(10 / G.dt);
if i1 <= i0, i1 = min(N, i0 + round(3 / G.dt)); end
p = nearPos(G, i0, -1, w); if p < 0, p = nearPos(G, i0, 1, w); end
q = nearPos(G, i1, 1, w); if q < 0, q = nearPos(G, i1, -1, w); end
if p < 0 || q < 0 || p == q, return; end
a = rwyPos(g, G.lat(p), G.lon(p), 1); b = rwyPos(g, G.lat(q), G.lon(q), 1);
if isfinite(a) && isfinite(b) && b < a, d = -1; end
end

function j = nearPos(G, i, dd, w)
for k = 0:w
  j = i + dd * k;
  if j >= 1 && j <= G.N && isfinite(G.lat(j)) && isfinite(G.lon(j)), return; end
end
j = -1;
end

function mx = maxCross(G, g, a, b, dr)
mx = NaN; if isempty(g) || ~isfield(G, 'lat') || a < 1 || b < a, return; end
cr = NaN(b - a + 1, 1);
for i = a:b, [~, cr(i - a + 1)] = rwyPos(g, G.lat(i), G.lon(i), dr); end
mdt = G.dt; hw = max(2, ceil(3 * mdt / G.dt));   % HTML 과 같은 식 (위경도 간격 = dt 라도 3·0.1/0.1 은 부동소수로 3 보다 조금 커 4)
best = 0; any_ = false;
for i = 1:numel(cr)
  w = sort(cr(max(1, i - hw):min(numel(cr), i + hw))); w = w(isfinite(w));
  if isempty(w), continue; end
  any_ = true; x = w(floor(numel(w) / 2) + 1);
  if abs(x) > abs(best), best = x; end
end
if any_, mx = best; end
end

function r = row(ev, item, v, st)
r = struct('ev', ev, 'item', item, 'value', v, 'st', st);
end

function v = cfgget(c, k)
v = ''; if isfield(c, k), v = c.(k); end
end

% ---------------------------------------------------------------- 비교
function bad = cmpList(bad, name, mine, html)
if isempty(html), html = struct([]); end
if numel(mine) ~= numel(html)
  bad{end + 1} = sprintf('%s: %d건 (HTML %d건)', name, numel(mine), numel(html)); return;
end
for n = 1:numel(html)
  if iscell(html), h = html{n}; else, h = html(n); end
  f = fieldnames(h);
  for i = 1:numel(f)
    w = h.(f{i});
    if ~isfield(mine(n), f{i}), bad{end + 1} = sprintf('%s #%d %s: 없음', name, n, f{i}); continue; end %#ok<AGROW>
    x = mine(n).(f{i});
    if ~eqv(x, w), bad{end + 1} = sprintf('%s #%d %s: %s (HTML %s)', name, n, f{i}, show(x), show(w)); end %#ok<AGROW>
  end
end
end

function ok = eqv(x, w)
if ischar(w) || ischar(x), ok = ischar(x) && ischar(w) && strcmp(x, w); return; end
if islogical(w), ok = isequal(logical(x), w); return; end
if isempty(w), ok = isempty(x) || ~isfinite(x) || x == -1; return; end      % JSON null = NaN · 없음(-1)
ok = isfinite(x) && abs(x - w) <= 1e-4 * max(1, abs(w));
end

function s = show(x)
if ischar(x), s = x; elseif isempty(x), s = 'null'; else, s = num2str(x, 8); end
end
