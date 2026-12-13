function ftstamp(parent, D, what)
%FTSTAMP  그림 맨 위 한 줄 (v0.76): 왼쪽 = 시험 번호 · 일자 · 기체 │ 무슨 그림, 오른쪽 = 기록 파일 · 만든 시각.
%   PNG 로 저장해 따로 돌려도 어느 시험 · 어느 이착륙 그림인지 알아보게. 숨긴 축(Tag 'ftstamp') — 축 수 세기에 안 들어감.
T = struct(); if isfield(D, 'testInfo') && isstruct(D.testInfo), T = D.testInfo; end
L = {}; for f = {'no', 'date', 'ac'}, if isfield(T, f{1}) && ischar(T.(f{1})) && ~isempty(T.(f{1})), v = T.(f{1}); if strcmp(f{1}, 'date'), v = ftdate(v); end, L{end + 1} = v; end, end %#ok<AGROW>      % v0.81 날짜 = 공문서 표기
if isempty(L), L = {'시험 정보 없음'}; end
left = strjoin(L, ' · '); if nargin >= 3 && ~isempty(what), left = [left '   │   ' what]; end
fn = ''; if isfield(D, 'file') && ischar(D.file), [~, n, e] = fileparts(D.file); fn = [n e]; end
right = strtrim(sprintf('%s   %s', fn, ftdate(now, true)));
[wm, wi] = lastwarn(); % 글꼴 대체 경고가 앞선 경고(예: fta:plotRange)를 덮지 않게
a = axes('Parent', parent, 'Units', 'normalized', 'Position', [0 0.965 1 0.035], 'Visible', 'off', 'Tag', 'ftstamp', ...
  'XLim', [0 1], 'YLim', [0 1], 'HandleVisibility', 'off', 'HitTest', 'off');
text(0.008, 0.5, left, 'Parent', a, 'FontSize', 10, 'FontWeight', 'bold', 'Color', [0.11 0.11 0.12], 'Interpreter', 'none');
text(0.992, 0.5, right, 'Parent', a, 'FontSize', 9, 'Color', [0.37 0.37 0.39], 'HorizontalAlignment', 'right', 'Interpreter', 'none');
lastwarn(wm, wi);
end
