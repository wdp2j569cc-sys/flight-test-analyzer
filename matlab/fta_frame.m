function F = fta_frame(D, type, k)
%FTA_FRAME  이착륙 하나의 활주로 기준 좌표 (HTML evtFrame 과 같은 정의).
%
%   F = fta_frame(D, 'ld', 1)
%     F.along   공통 시간축 각 행의 진행 거리 [m] (0 = 활주로 시단, 진행 방향 +)
%     F.cross   중심선 편차 [m] (진행 방향 오른쪽 +)
%     F.len     활주로 길이 [m] (활주로가 없으면 NaN)
%     F.hdg     진행 방위 [°]
%     F.name    0 점 이름 ('활주로 03 시단' / '이륙 시작' / '접지')
%     F.noPlan  위경도가 없어 GS 적분 거리만 있음 (중심선 편차 없음)
%     F.check   HTML 기록의 지점 along·cross 와의 최대 차이 [m] (같은 정의인지 확인용)
%
%   활주로: D.cfg.runways (분석 설정의 활주로) 중 기록의 활주로 이름과 같은 것, 없으면 지점에서 가장 가까운 것.
%   활주로가 없으면 활주 구간 처음 → 끝 방향, 위경도도 없으면 GS 적분 거리.
G = D.grid;
if strcmpi(type, 'to'), e = D.takeoffs(k); p = e.rollStart.i; q = e.liftoff.i; P = {e.rollStart, e.liftoff, e.complete};
else, e = D.landings(k); p = e.touchdown.i; q = e.rollEnd.i; if ~isfinite(q) || q <= p, q = min(G.N, p + round(5 / G.dt)); end, P = {e.gate, e.touchdown, e.rollEnd};
end
F = struct('along', NaN(G.N, 1), 'cross', NaN(G.N, 1), 'len', NaN, 'hdg', NaN, 'name', '', 'noPlan', false, 'check', NaN, 'runway', '');
hasLL = isfield(G.v, 'lat') && isfield(G.v, 'lon');
R = pickRunway(D, e, hasLL);
if hasLL && ~isempty(R)
  ky = 111320; kx = ky * cosd(R.la1);
  E = (G.v.lon - R.lo1) * kx; N = (G.v.lat - R.la1) * ky;
  d = [(R.lo2 - R.lo1) * kx, (R.la2 - R.la1) * ky]; len = hypot(d(1), d(2)); u = d / len;
  a = E * u(1) + N * u(2); x = E * u(2) - N * u(1);
  hdg = mod(atan2(u(1), u(2)) * 180 / pi, 360);
  [i0, i1] = dirIdx(G, type, e, p, q);                          % HTML rwyDir: 착륙은 접근 기준점(없으면 접지 3 s 전) → 활주 끝, 위경도 빈칸이면 ±10 s 안에서 찾음
  if ~(isfinite(i0) && isfinite(i1)) || a(i1) >= a(i0)          % 진행 방향 = 1 → 2
    F.along = a; F.cross = x; F.hdg = hdg; F.name = sprintf('활주로 %s 시단', R.n1);
  else
    F.along = len - a; F.cross = -x; F.hdg = mod(hdg + 180, 360); F.name = sprintf('활주로 %s 시단', R.n2);
  end
  F.len = len; F.runway = R.label;
elseif hasLL && all(isfinite([G.v.lat([p q]); G.v.lon([p q])]))
  ky = 111320; kx = ky * cosd(G.v.lat(p));
  E = (G.v.lon - G.v.lon(p)) * kx; N = (G.v.lat - G.v.lat(p)) * ky;
  d = [E(q), N(q)]; L = hypot(d(1), d(2));
  if L > 20
    u = d / L; F.along = E * u(1) + N * u(2); F.cross = E * u(2) - N * u(1);
    F.hdg = mod(atan2(u(1), u(2)) * 180 / pi, 360);
    F.name = iff(strcmpi(type, 'to'), '이륙 시작', '접지');
  end
end
if all(isnan(F.along)) && isfield(G.v, 'gs')
  gs = fta_si(G, 'gs'); s = gs; ok = isfinite(s);
  if sum(ok) >= 2, s(~ok) = interp1(find(ok), s(ok), find(~ok), 'linear', 0); end
  cd = [0; cumsum((s(1:end - 1) + s(2:end)) / 2 * G.dt)];
  F.along = cd - cd(p); F.noPlan = true;
  F.name = [iff(strcmpi(type, 'to'), '이륙 시작', '접지') ' (GS 적분)'];
end
% HTML 기록의 지점 값과 비교
dd = [];
for j = 1:numel(P)
  pt = P{j};
  if isstruct(pt) && isfinite(pt.i) && isfinite(pt.along), dd(end + 1) = abs(F.along(pt.i) - pt.along); end %#ok<AGROW>
  if isstruct(pt) && isfinite(pt.i) && isfinite(pt.cross) && ~F.noPlan, dd(end + 1) = abs(F.cross(pt.i) - pt.cross); end %#ok<AGROW>
end
if ~isempty(dd), F.check = max(dd); end
end

function [i0, i1] = dirIdx(G, type, e, p, q)
w = round(10 / G.dt); i0 = NaN; i1 = NaN;
if strcmpi(type, 'ld')
  A = NaN; if isfield(e, 'gate') && isstruct(e.gate), A = e.gate.i; end
  D0 = e.touchdown.i; E0 = e.rollEnd.i;
  if isfinite(A) && A > 0, p = A; else, p = max(1, D0 - round(3 / G.dt)); end
  if isfinite(E0) && E0 > D0, q = E0; else, q = D0; end
end
if ~(isfinite(p) && isfinite(q)), return; end
if q <= p, q = min(G.N, p + round(3 / G.dt)); end
i0 = nearLL(G, p, -1, w); if ~isfinite(i0), i0 = nearLL(G, p, 1, w); end
i1 = nearLL(G, q, 1, w); if ~isfinite(i1), i1 = nearLL(G, q, -1, w); end
if i0 == i1, i0 = NaN; end
end
function j = nearLL(G, i, d, w)
j = NaN;
for k = 0:w
  c = i + d * k;
  if c >= 1 && c <= G.N && isfinite(G.v.lat(c)) && isfinite(G.v.lon(c)), j = c; return; end
end
end

function R = pickRunway(D, e, hasLL)
R = [];
if ~hasLL || ~isfield(D.cfg, 'runways') || isempty(D.cfg.runways), return; end
% 기록에 활주로 칸이 있는데 비었으면 HTML 도 활주로 없이(활주 방향 기준) 계산한 것 → 같게
if isfield(e, 'runway') && (isempty(e.runway) || ~ischar(e.runway)), return; end
L = D.cfg.runways; if isstruct(L), L = num2cell(L); end
best = Inf; lab = ''; if isfield(e, 'runway') && ischar(e.runway), lab = e.runway; end
for q = 1:numel(L)
  r = L{q}; v = cellfun(@(f) num(r, f), {'lat1', 'lon1', 'lat2', 'lon2'});
  if ~all(isfinite(v)), continue; end
  ky = 111320; kx = ky * cosd(v(1)); d = [(v(4) - v(2)) * kx, (v(3) - v(1)) * ky]; len = hypot(d(1), d(2));
  if len < 10, continue; end
  hdg = mod(atan2(d(1), d(2)) * 180 / pi, 360);
  n1 = str(r, 'n1'); if isempty(n1), n1 = rwNum(hdg); end
  n2 = str(r, 'n2'); if isempty(n2), n2 = rwNum(mod(hdg + 180, 360)); end
  nm = str(r, 'name'); if isempty(nm), label = [n1 '/' n2]; else, label = [nm ' ' n1 '/' n2]; end
  c = struct('la1', v(1), 'lo1', v(2), 'la2', v(3), 'lo2', v(4), 'n1', n1, 'n2', n2, 'label', label);
  if ~isempty(lab) && strcmp(lab, label), R = c; return; end
  % 이름이 안 맞으면: 기록 지점에서 활주로 선분까지 거리
  pt = pointOf(e);
  if isfinite(pt(1))
    pe = [(pt(2) - v(2)) * kx, (pt(1) - v(1)) * ky]; u = d / len; a = pe * u';
    dist = abs(pe(1) * u(2) - pe(2) * u(1));                      % HTML pickRunwayAt: 중심선 300 m 안, 길이 방향 −1000 ~ 길이 + 1000 m
    if a < -1000 || a > len + 1000 || dist >= 300, dist = Inf; end
  else
    dist = Inf;
  end
  if dist < best, best = dist; R = c; end
end
end

function pt = pointOf(e)
pt = [NaN NaN];
for f = {'liftoff', 'touchdown', 'rollStart'}
  if isfield(e, f{1}) && isfinite(e.(f{1}).lat), pt = [e.(f{1}).lat, e.(f{1}).lon]; return; end
end
end

function s = rwNum(h), n = mod(round(h / 10), 36); if n == 0, n = 36; end, s = sprintf('%02d', n); end
function v = num(r, f), v = NaN; if isfield(r, f), x = r.(f); if ischar(x), x = str2double(x); end, if isnumeric(x) && ~isempty(x), v = double(x(1)); end, end, end
function v = str(r, f), v = ''; if isfield(r, f) && ischar(r.(f)), v = r.(f); end, end
function v = iff(c, a, b), if c, v = a; else, v = b; end, end
