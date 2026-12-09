function [R, T] = fta_runways(src, opt)
%FTA_RUNWAYS  활주로 목록 — 내장 논산 · 포천 활주로와 HTML 에서 온 활주로 (v0.63).
%
%   R = fta_runways()              내장 활주로 (HTML '논산 · 포천 활주로 넣기' 와 같은 값, fta_runways.json)
%   [R, T] = fta_runways(D)        HTML 활주로 설정 — D = fta_read · fta_receive · fta_paste 결과 (분석 기록의 설정)
%                                  T = 내장 활주로와 비교 (같은 이름 · 방향 이름, 없으면 가장 가까운 것)
%   [R, T] = fta_runways(P)        HTML 기체 프로필 (fta_profile 결과) 의 활주로
%   [R, T] = fta_runways(파일)     분석 기록 · 기체 프로필 JSON 파일에서 바로
%   D = fta_runways(D, 'add')      기록에 없는 내장 활주로를 D.cfg.runways 에 더함 (기록 값이 먼저, 그림 · 판정용)
%   fta_runways(...)               (출력 없이) 표로 보여 줌
%
%   R(k): name · n1 · n2 · label('포천 G-217 04/22') · lat1 · lon1 · lat2 · lon2 [°, 1번 끝 → 2번 끝]
%         elev (중앙점 WGS84 고도 m, 없으면 NaN) · len [m] · hdg (1→2 진북 방위 °) · latC · lonC (중앙점) · src ('HTML' · '내장')
%   T(k): label · builtin (맞춘 내장 활주로, 없으면 '') · d1 · d2 (양 끝 차이 m) · dLen (길이 차이 m) · dHdg (방위 차이 °)
%
%   HTML 과 이어지는 방법: HTML 활주로 칸에 넣은 값(측량값으로 고친 값 포함)은 분석 기록의 설정(profile.cfg.runways)에
%   들어 있어, 'MATLAB 으로 보내기'(fta_receive) · 기록 파일(fta_read) · 프로필(fta_profile) 어느 쪽으로 받아도 이 함수로 꺼냄.
%   내장 값은 HTML core.js RWY_PRESET 에서 scripts/matlab-defaults.js 가 만든 fta_runways.json (공개 자료, 약 ±10 m).
%   길이 · 방위 계산은 HTML 과 같은 평면 근사 (동 = 경도차 × 111320 cos(위도1), 북 = 위도차 × 111320).
%
%   예: D = fta_receive; [R, T] = fta_runways(D)

if nargin < 1 || isempty(src)
  R = builtin_(); T = [];
  if nargout == 0, show(R, []); clear R; end
  return;
end
if nargin >= 2 && strcmpi(opt, 'add')
  R = addBuiltin(src); T = []; return;
end
R = fromHtml(src);
T = compare(R, builtin_());
if nargout == 0, show(R, T); clear R T; end
end

% ---------------------------------------------------------------- 읽기
function R = builtin_()
persistent B
if isempty(B)
  J = jsondecode(fta_readtext(fullfile(fileparts(mfilename('fullpath')), 'fta_runways.json')));
  B = toList(J.runways, '내장');
end
R = B;
end

function R = fromHtml(src)
if ischar(src)                                  % 파일: 분석 기록(profile.cfg) 또는 프로필(cfg)
  J = jsondecode(fta_readtext(src));
  if isfield(J, 'profile') && isfield(J.profile, 'cfg'), c = J.profile.cfg;
  elseif isfield(J, 'cfg'), c = J.cfg;
  elseif isfield(J, 'runways'), c = J;
  else, c = struct();
  end
elseif isstruct(src) && isfield(src, 'cfg'), c = src.cfg;            % D · P
elseif isstruct(src), c = src;                                       % 설정 구조체
else, error('fta:runways', 'D · P · 설정 구조체 · 파일 이름을 주세요.');
end
L = {}; if isfield(c, 'runways') && ~isempty(c.runways), L = c.runways; end
R = toList(L, 'HTML');
end

function R = toList(L, src)
R = struct('name', {}, 'n1', {}, 'n2', {}, 'label', {}, 'lat1', {}, 'lon1', {}, 'lat2', {}, 'lon2', {}, 'elev', {}, ...
  'len', {}, 'hdg', {}, 'latC', {}, 'lonC', {}, 'src', {});
if isstruct(L), L = num2cell(L); end
for q = 1:numel(L)
  r = L{q}; v = [fnum(r, 'lat1') fnum(r, 'lon1') fnum(r, 'lat2') fnum(r, 'lon2')];
  if ~all(isfinite(v)), continue; end
  ky = 111320; kx = ky * cosd(v(1)); d = [(v(4) - v(2)) * kx, (v(3) - v(1)) * ky]; len = hypot(d(1), d(2));
  if len < 10, continue; end                                         % HTML rwyGeomOf 와 같이 10 m 안은 뺌
  hdg = mod(atan2(d(1), d(2)) * 180 / pi + 360, 360);
  n1 = fstr(r, 'n1'); if isempty(n1), n1 = rwNum(hdg); end
  n2 = fstr(r, 'n2'); if isempty(n2), n2 = rwNum(mod(hdg + 180, 360)); end
  nm = fstr(r, 'name'); lab = [n1 '/' n2]; if ~isempty(nm), lab = [nm ' ' lab]; end
  R(end + 1) = struct('name', nm, 'n1', n1, 'n2', n2, 'label', lab, 'lat1', v(1), 'lon1', v(2), 'lat2', v(3), 'lon2', v(4), ...
    'elev', fnum(r, 'elev'), 'len', len, 'hdg', hdg, 'latC', (v(1) + v(3)) / 2, 'lonC', (v(2) + v(4)) / 2, 'src', src); %#ok<AGROW>
end
end

function s = rwNum(h), n = mod(round(h / 10), 36); if n == 0, n = 36; end, s = sprintf('%02d', n); end

% ---------------------------------------------------------------- 비교 · 더하기
function T = compare(R, B)
T = struct('label', {}, 'builtin', {}, 'd1', {}, 'd2', {}, 'dLen', {}, 'dHdg', {});
for k = 1:numel(R)
  j = find(arrayfun(@(b) sameKey(R(k), b), B), 1);
  if isempty(j)                                                       % 이름이 다르면: 양 끝이 300 m 안인 가장 가까운 것
    dd = arrayfun(@(b) max(dist(R(k).lat1, R(k).lon1, b.lat1, b.lon1), dist(R(k).lat2, R(k).lon2, b.lat2, b.lon2)), B);
    [m, j] = min(dd); if isempty(m) || ~(m < 300), j = []; end
  end
  if isempty(j), T(end + 1) = struct('label', R(k).label, 'builtin', '', 'd1', NaN, 'd2', NaN, 'dLen', NaN, 'dHdg', NaN); continue; end %#ok<AGROW>
  b = B(j);
  T(end + 1) = struct('label', R(k).label, 'builtin', b.label, 'd1', dist(R(k).lat1, R(k).lon1, b.lat1, b.lon1), ...
    'd2', dist(R(k).lat2, R(k).lon2, b.lat2, b.lon2), 'dLen', R(k).len - b.len, 'dHdg', mod(R(k).hdg - b.hdg + 180, 360) - 180); %#ok<AGROW>
end
end

function t = sameKey(a, b)
t = strcmpi(strtrim(a.name), strtrim(b.name)) && strcmpi(a.n1, b.n1) && strcmpi(a.n2, b.n2);
end

function d = dist(la1, lo1, la2, lo2)
d = hypot((lo2 - lo1) * 111320 * cosd(la1), (la2 - la1) * 111320);
end

function D = addBuiltin(D)
if ~isfield(D, 'cfg') || ~isstruct(D.cfg), D.cfg = struct(); end
L = {}; if isfield(D.cfg, 'runways') && ~isempty(D.cfg.runways), L = D.cfg.runways; if isstruct(L), L = num2cell(L); end, end
H = toList(L, 'HTML');
for b = builtin_()
  pos = @(h) max(dist(h.lat1, h.lon1, b.lat1, b.lon1), dist(h.lat2, h.lon2, b.lat2, b.lon2)) < 0.5;
  if any(arrayfun(@(h) sameKey(h, b) || pos(h), H)), continue; end   % 기록(HTML) 값이 먼저
  L{end + 1} = struct('name', b.name, 'lat1', sprintf('%.7g', b.lat1), 'lon1', sprintf('%.7g', b.lon1), 'lat2', sprintf('%.7g', b.lat2), ...
    'lon2', sprintf('%.7g', b.lon2), 'n1', b.n1, 'n2', b.n2, 'elev', ''); %#ok<AGROW>
end
D.cfg.runways = L;
end

% ---------------------------------------------------------------- 보여 주기
function show(R, T)
fprintf('%-22s %-6s %12s %12s %12s %12s %8s %7s\n', '활주로', '출처', '1번 끝 위도', '경도', '2번 끝 위도', '경도', '길이 m', '방위 °');
for k = 1:numel(R)
  r = R(k);
  fprintf('%-22s %-6s %12.6f %12.6f %12.6f %12.6f %8.0f %7.1f\n', r.label, r.src, r.lat1, r.lon1, r.lat2, r.lon2, r.len, r.hdg);
end
if isempty(R), fprintf('(활주로 없음 — HTML 설정 > 활주로에 넣고 다시 분석 · 보내기)\n'); end
for k = 1:numel(T)
  t = T(k);
  if isempty(t.builtin), fprintf('  %s: 내장 활주로와 맞는 것 없음\n', t.label);
  else, fprintf('  %s ↔ 내장 %s: 양 끝 차이 %.1f · %.1f m, 길이 %+.1f m, 방위 %+.2f°\n', t.label, t.builtin, t.d1, t.d2, t.dLen, t.dHdg);
  end
end
end
