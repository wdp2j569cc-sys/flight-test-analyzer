function ok = ftendlabels(a, h, names)
%FTENDLABELS  선 끝 이름 (0.90.0, HTML plot.js endLabels 와 같은 규칙).
%   ok = ftendlabels(축, 선 핸들, {이름})
%   선 2~4개: 축 오른쪽 바깥, 보이는 구간의 마지막 값 높이에 '━ 이름' (표시만 선 색, 글은 글자색).
%   가까운 이름은 글자 높이만큼 벌림. 1개 · 5개 이상이면 아무것도 안 하고 ok = false (범례 그대로).
h = h(:)'; ok = numel(h) >= 2 && numel(h) <= 4; if ~ok, return; end
if ~iscell(names), names = {names}; end
xl = xlim(a); yl = ylim(a); S = ftstyle();
u0 = get(a, 'Units'); set(a, 'Units', 'pixels'); pp = get(a, 'Position'); set(a, 'Units', u0);
gap = (S.mark + 4) / max(pp(4), 1); n = numel(h); yf = NaN(1, n);
for j = 1:n
  x = get(h(j), 'XData'); y = get(h(j), 'YData'); m = isfinite(x) & isfinite(y) & x >= xl(1) & x <= xl(2);
  if any(m), k = find(m, 1, 'last'); yf(j) = (y(k) - yl(1)) / max(diff(yl), eps); end
end
ix = find(isfinite(yf)); if isempty(ix), ok = false; return; end
[ys, o] = sort(min(max(yf(ix), 0), 1)); ix = ix(o);
for q = 2:numel(ys), ys(q) = max(ys(q), ys(q - 1) + gap); end          % 아래에서 위로 벌림
if ys(end) > 1, ys = ys - (ys(end) - 1); end                            % 위로 넘치면 내림
GL = struct('s', '━', 'd', '╍', 'o', '┅', 'a', '─·');
for q = 1:numel(ix)
  j = ix(q); c = get(h(j), 'Color'); ls = get(h(j), 'LineStyle');
  switch ls, case '--', g = GL.d; case ':', g = GL.o; case '-.', g = GL.a; otherwise, g = GL.s; end
  s = sprintf('\\color[rgb]{%.3f,%.3f,%.3f}%s\\color[rgb]{0.11,0.11,0.12} %s', c, g, texEsc(names{j}));
  text(xl(2) + 0.012 * diff(xl), yl(1) + ys(q) * diff(yl), s, 'Parent', a, 'FontSize', S.mark, 'Interpreter', 'tex', ...
    'HorizontalAlignment', 'left', 'VerticalAlignment', 'middle', 'Clipping', 'off', 'Tag', 'ftendlab', 'UserData', names{j});
end
end

function s = texEsc(s)
s = regexprep(s, '([\\_^{}])', '\\$1');
end
