function ftmarks(a, x, labs, cols, sty, mg)
%FTMARKS  세로 지점 선 + 가로 이름표 (v0.76, 0.90.0 실제 폭으로 줄 나눔). 가까운 이름표는 한 칸씩 내려 겹치지 않게, 흰 바탕 · 지점 색 테두리.
%   ftmarks(축, x 값들, {이름}, [색 n×3], 선 모양 ':' 등, 합칠 간격 mg)
%   0.80.1: 첫 지점에서 mg 안의 지점은 선 하나 · 이름표 '이륙 · 이륙완료' 하나로 (HTML plot.js evtMerge 와 같음, 기본 2 = 초 단위 가로축)
if nargin < 5, sty = ':'; end
if nargin < 6, mg = 2; end
if isempty(x), return; end
[x, labs, cols] = mergeMarks(x(:)', labs, cols, mg);
S = ftstyle(); yl = ylim(a); xl = xlim(a); span = max(diff(xl), eps);
u0 = get(a, 'Units'); set(a, 'Units', 'pixels'); pp = get(a, 'Position'); set(a, 'Units', u0);      % 0.80: 줄 간격 = 글자 높이 (낮은 칸에서 이름표가 겹치던 것)
step = max(0.085, (S.mark + 7) / max(pp(4), 1));
[xs, o] = sort(x(:)'); last = -Inf(1, 4);
for j = 1:numel(xs)
  q = o(j); xv = xs(j); if ~isfinite(xv), continue; end
  h = plot(a, [xv xv], yl, sty, 'Color', 0.6 * cols(q, :) + 0.4, 'LineWidth', S.lwAux, 'Tag', 'ftmark');     % 0.80.1: 보조선 = 가늘고 흐리게 (자료 선과 경쟁하지 않게, 이름표는 진한 색 그대로)
  ch = get(a, 'Children'); set(a, 'Children', [ch(ch ~= h); h]);     % 자료 선 아래로 (uistack 은 Octave 에 없음)
  try, set(get(get(h, 'Annotation'), 'LegendInformation'), 'IconDisplayStyle', 'off'); catch, end %#ok<NOCOM> % MATLAB: 범례에서 뺌
  if isempty(labs{q}), continue; end          % 이름 없이 선만 (여러 칸 그림의 아래 칸)
  ha = 'left'; if xv > xl(1) + 0.86 * span, ha = 'right'; end      % 오른쪽 끝 가까이는 왼쪽으로 펼쳐 잘리지 않게 (v0.78)
  t = text(xv, yl(2), [' ' labs{q} ' '], 'Parent', a, 'FontSize', S.mark, 'Color', cols(q, :), 'Rotation', 0, ...
    'VerticalAlignment', 'top', 'HorizontalAlignment', ha, 'BackgroundColor', 'w', 'EdgeColor', cols(q, :), 'Margin', 1, 'Clipping', 'on', 'Tag', 'ftmark');
  e = get(t, 'Extent'); x0 = e(1); if ~isfinite(x0), x0 = xv; e(3) = 0.11 * span; end
  r = find(x0 > last + 0.005 * span, 1); if isempty(r), [~, r] = min(last); end      % 0.90.0: 이름표 실제 폭으로 빈 줄 찾기 (HTML evtLabelAnns 와 같게)
  last(r) = x0 + e(3); set(t, 'Position', [xv, yl(2) - (r - 1) * step * diff(yl), 0]);
end
ylim(a, yl);
end

function [xo, lo, co] = mergeMarks(x, labs, cols, mg)
ok = isfinite(x); x = x(ok); labs = labs(ok); cols = cols(ok, :);
[x, o] = sort(x); labs = labs(o); cols = cols(o, :);
xo = []; lo = {}; co = zeros(0, 3);
for j = 1:numel(x)
  if ~isempty(xo) && x(j) - g0 <= mg
    if ~isempty(labs{j}) && ~any(strcmp(strsplit(lo{end}, ' · '), labs{j}))
      if isempty(lo{end}), lo{end} = labs{j}; else, lo{end} = [lo{end} ' · ' labs{j}]; end
    end
  else
    g0 = x(j); xo(end + 1) = x(j); lo{end + 1} = labs{j}; co(end + 1, :) = cols(j, :); %#ok<AGROW>
  end
end
end
