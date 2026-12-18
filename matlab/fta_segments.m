function R = fta_segments(D, varargin)
%FTA_SEGMENTS  체계모드 → 조종방식 → 구간 고르기 (0.90.6, HTML 시간 그래프 '구간 고르기' 카드와 같은 구간).
%
%   R = fta_segments(D)                          모든 구간 (체계모드 · 조종방식이 바뀌지 않는 연속 구간)
%   R = fta_segments(D, 'Sys', [1 3])            고른 체계모드 안의 구간만 (값 또는 이름: {'임무', '착륙'})
%   R = fta_segments(D, 'Sys', '임무', 'Mode', '자동임무')     체계모드 → 조종방식 조합
%   R = fta_segments(..., 'Quiet', true)         명령 창 표를 찍지 않음
%
%   R(j): i0 · i1 (공통 시간축 행, 1부터) · t0 · t1 (절대 초) · clock0 · clock1 (시각 글자) · dur (초, 칸 수 × 간격)
%         mode · sys (값, 열이 없으면 NaN) · modeName · sysName · name ('체계모드 · 조종방식')
%   칸 하나짜리 구간은 뺌 (HTML tsSegRuns 와 같음). 이름은 HTML 과 같은 차례 (기록 이름 → 설정 이름표).
%
%   명령 창 표 (HTML 구간 목록과 같은 세 갈래)
%     고른 조합 전체: 처음~끝 (구간 수, 합계 시간) · 조종방식별 모든 구간 (구간 수, 합계) · 구간 하나씩 (번호 · 이름 · 시각~시각 · 길이)
%
%   그래프: fta_plot(D, 'seg', R(3))          그 구간 시간 그래프 (구간 시간으로 확대)
%           fta_plot(D, 'seg', R)             고른 조합 전체 (처음~끝), 고른 조합 자료만 그림 (HTML '고른 구간의 방식 자료만 표시')
%           fta_plot(D, 'seg', R, 0)          처음~끝 구간 안의 자료를 모두 그림
%           R([R.mode] == 85)                  조종방식 하나의 모든 구간 (HTML '조종방식별')
p = struct('Sys', [], 'Mode', [], 'Quiet', false);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
R = struct('i0', {}, 'i1', {}, 't0', {}, 't1', {}, 'clock0', {}, 'clock1', {}, 'dur', {}, 'mode', {}, 'sys', {}, 'modeName', {}, 'sysName', {}, 'name', {});
if ~isfield(D, 'grid') || isempty(D.grid), error('fta:nogrid', '공통 시간축 CSV 가 필요합니다.'); end
G = D.grid; N = G.N; hasM = isfield(G.v, 'mode'); hasS = isfield(G.v, 'sysmode');
if ~hasM && ~hasS, error('fta:nomode', '조종방식 · 체계모드 열이 없어 구간을 나눌 수 없습니다.'); end
m = NaN(N, 1); y = NaN(N, 1);
if hasM, m = double(G.v.mode(:)); end
if hasS, y = double(G.v.sysmode(:)); end
fm = pick(D, 'mode', p.Mode, m); fs = pick(D, 'sys', p.Sys, y);
ok = (isempty(fm) | ismember(m, fm)) & (isempty(fs) | ismember(y, fs));
if hasM, ok = ok & isfinite(m); end
if hasS, ok = ok & isfinite(y); end
i = 1;
while i <= N
  if ~ok(i), i = i + 1; continue; end
  j = i; while j < N && ok(j + 1) && same(m(j + 1), m(i)) && same(y(j + 1), y(i)), j = j + 1; end
  if j > i
    mn = iff(hasM, enumname(D, 'mode', m(i)), ''); sn = iff(hasS, enumname(D, 'sys', y(i)), '');
    nm = {sn, mn}; nm = nm(~cellfun(@isempty, nm));      % 0.94.12: [..](..) 꼴 바로 색인은 Octave 만 됨 (MATLAB 구문 오류)
    R(end + 1) = struct('i0', i, 'i1', j, 't0', G.t(i), 't1', G.t(j), 'clock0', ck(G, i), 'clock1', ck(G, j), 'dur', (j - i + 1) * G.dt, ...
      'mode', m(i), 'sys', y(i), 'modeName', mn, 'sysName', sn, 'name', strjoin(nm, ' · ')); %#ok<AGROW>
  end
  i = j + 1;
end
if ~p.Quiet, show(R); end
end

function v = pick(D, kind, s, x)
% 고른 값: 숫자 그대로, 이름(글자 · cellstr)은 자료에 나온 값의 이름과 맞춤 (없으면 오류)
v = []; if isempty(s), return; end
if isnumeric(s), v = double(s(:))'; return; end
if ischar(s), s = {s}; end
vs = unique(x(isfinite(x)))';
for q = 1:numel(s)
  hit = vs(arrayfun(@(a) strcmp(enumname(D, kind, a), s{q}), vs));
  if isempty(hit), error('fta:segname', '%s 이름 ''%s'' 가 자료에 없습니다. 있는 이름: %s', iff(strcmp(kind, 'mode'), '조종방식', '체계모드'), s{q}, ...
      strjoin(arrayfun(@(a) enumname(D, kind, a), vs, 'UniformOutput', false), ', ')); end
  v = [v hit]; %#ok<AGROW>
end
end

function b = same(a, c), b = (isnan(a) && isnan(c)) || a == c; end
function s = ck(G, i), s = ''; if isfield(G, 'time') && numel(G.time) >= i, s = G.time{i}; end, if isempty(s), s = sprintf('%.1f s', G.t(i)); end, end

function show(R)
if isempty(R), fprintf('\n고른 조합에 맞는 구간이 없습니다.\n'); return; end
fprintf('\n구간 고르기 (체계모드 → 조종방식 → 구간)\n');
fprintf(' 고른 조합 전체: %s~%s (%d개 구간, %s)\n', R(1).clock0, R(end).clock1, numel(R), hms(sum([R.dur])));
mv = unique([R.mode]); mv = mv(isfinite(mv));
if ~isempty(mv)
  fprintf(' 조종방식별 (처음~끝)\n');
  for v = mv, k = [R.mode] == v; fprintf('   ■ %s: 모든 구간 (%d개, %s)\n', R(find(k, 1)).modeName, sum(k), hms(sum([R(k).dur]))); end
end
fprintf(' 구간 하나씩\n');
for j = 1:numel(R), fprintf('  %3d  %s · %s~%s (%s)\n', j, R(j).name, R(j).clock0, R(j).clock1, hms(R(j).dur)); end
end

function s = hms(t)
% HTML core.js hms(x, 0) 와 같음: 00:01:05
t = round(t); s = sprintf('%02d:%02d:%02d', floor(t / 3600), floor(mod(t, 3600) / 60), mod(t, 60));
end
