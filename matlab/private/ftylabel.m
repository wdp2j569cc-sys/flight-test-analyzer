function s = ftylabel(a, names, unit)
%FTYLABEL  세로축 제목 = 신호 이름 + [단위] (0.90.6, HTML 0.90.5 stackPlot 축 제목과 같음: 이름이 기본, 왼쪽 · 오른쪽 축 모두).
%   names 는 이 축의 신호 이름 (cellstr), unit 은 같은 단위일 때만 (다르면 '').
%   칸 높이에 맞지 않으면 이름마다 같은 글자 수로 줄임 (최소 2글자 + …). 전체 이름은 범례 · 선 끝 이름에 그대로 남음.
if ischar(names), names = {names}; end
u = ''; if ~isempty(unit), u = [' [' unit ']']; end
old = get(a, 'Units'); set(a, 'Units', 'pixels'); p = get(a, 'Position'); set(a, 'Units', old);
avail = max(40, 0.8 * p(4)); full = [strjoin(names, ' · ') u];      % 글꼴마다 폭이 달라 칸 높이의 80 %
s = full; n = max(cellfun(@(x) numel(chs(x)), names));
while fttxtw(s) > avail && n > 2
  n = n - 1; s = [strjoin(cellfun(@(x) cut(x, n), names, 'UniformOutput', false), ' · ') u];
end
ylabel(a, s, 'Interpreter', 'none');
end

function x = cut(x, n), c = chs(x); if numel(c) > n, x = [c{1:n} '…']; end, end
function c = chs(x), c = regexp(x, '.', 'match'); end      % 글자 단위 (Octave 는 char 가 UTF-8 바이트)

