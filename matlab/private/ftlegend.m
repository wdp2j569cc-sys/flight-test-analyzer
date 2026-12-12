function lg = ftlegend(a, H, L, varargin)
%FTLEGEND  범례를 선 · 점 · 지점 이름표를 가리지 않는 자리에 (0.77.0 + MATLAB 범례).
%   ftlegend(a, H, L)
%     축 안에서 여섯 자리(위·아래 × 왼쪽·가운데·오른쪽) 중 그린 자료 · 글이 겹치지 않는 곳을 고름.
%     모두 겹치면 세로 범위 위쪽을 늘려 빈 띠를 만들고 거기에 둠 (자료는 그대로, 지점 선도 같이 늘림).
%   ftlegend(a, H, L, 'Out', ytop)  축 오른쪽 바깥 (축 크기는 그대로) — 위 끝 = ytop (그림 단위). 'Gap' = 축과 띄울 거리
%   lg = 범례 손잡이 (여럿 쌓을 때 다음 ytop = lg 위치 아래)
%   n = ftlegend('clash', fig)  그림 안 범례 중 축 안에서 자료 · 글을 가리는 것의 수 (자체 시험용)
if ischar(a), lg = clash(H); return; end
o = struct('Out', [], 'Gap', 0.012, 'FontSize', 9);
for q = 1:2:numel(varargin), o.(varargin{q}) = varargin{q + 1}; end
lg = [];
if isempty(H), return; end
ap = get(a, 'Position');
lg = legend(a, H, L, 'Location', 'northeast', 'FontSize', o.FontSize);
set(a, 'Position', ap);                           % 범례 때문에 축이 줄지 않게 (여러 칸 · 시간축 맞춤)
lp = get(lg, 'Position'); w = lp(3); h = lp(4);
try, set(lg, 'Color', [1 1 1], 'EdgeColor', [0.6 0.6 0.62]); catch, end %#ok<NOCOM>
if ~isempty(o.Out)
  set(lg, 'Position', [ap(1) + ap(3) + o.Gap, o.Out - h, w, h]); return;
end
wf = w / ap(3); hf = h / ap(4); m = 0.012;
P = occupied(a);
cx = [m, (1 - wf) / 2, 1 - wf - m]; cy = [1 - hf - m, m];          % 위 먼저 · 오른쪽 · 왼쪽 · 가운데 순으로 같으면 고름
cand = [cx(3) cy(1); cx(1) cy(1); cx(2) cy(1); cx(3) cy(2); cx(1) cy(2); cx(2) cy(2)];
sc = arrayfun(@(j) score(P, cand(j, :), wf, hf), 1:size(cand, 1));
[best, j] = min(sc);
if best > 0                                        % 빈 자리가 없음 → 위쪽에 범례 띠
  yl = ylim(a); k = min(0.45, hf + 2.5 * m);
  if strcmp(get(a, 'YDir'), 'reverse'), ylim(a, [yl(1) - diff(yl) * k / (1 - k), yl(2)]); else, ylim(a, [yl(1), yl(2) + diff(yl) * k / (1 - k)]); end
  for c = findobj(a, 'Tag', 'ftmark', 'Type', 'line')', set(c, 'YData', ylim(a)); end
  P = occupied(a); top = cand(1:3, :);
  sc = arrayfun(@(q) score(P, top(q, :), wf, hf), 1:3); [~, j] = min(sc); cand = top;
end
set(lg, 'Position', [ap(1) + cand(j, 1) * ap(3), ap(2) + cand(j, 2) * ap(4), w, h]);
end

function s = score(P, c, wf, hf)
pad = 0.01;
s = sum(P(:, 1) >= c(1) - pad & P(:, 1) <= c(1) + wf + pad & P(:, 2) >= c(2) - pad & P(:, 2) <= c(2) + hf + pad);
end

function P = occupied(a)
% 축 안 비율 [0 1] 로 그린 선 · 점(조밀하게) · 글 상자
xl = xlim(a); yl = ylim(a); P = zeros(0, 2);
nx = @(x) (x - xl(1)) / diff(xl); ny = @(y) (y - yl(1)) / diff(yl);
if strcmp(get(a, 'XDir'), 'reverse'), nx = @(x) (xl(2) - x) / diff(xl); end
if strcmp(get(a, 'YDir'), 'reverse'), ny = @(y) (yl(2) - y) / diff(yl); end
for c = [findobj(a, 'Type', 'line'); findobj(a, 'Type', 'text')]'      % 묶음(errorbar 등) 안 선까지
  t = get(c, 'Type');
  if strcmp(t, 'line')
    if strcmp(get(c, 'Tag'), 'ftmark'), continue; end            % 지점 세로선은 위아래 전부라 셈에서 뺌 (이름표는 글로 셈)
    x = double(get(c, 'XData')); y = double(get(c, 'YData')); x = x(:); y = y(:);
    if numel(x) ~= numel(y) || isempty(x), continue; end
    u = nx(x); v = ny(y);
    if numel(u) > 1 && ~strcmp(get(c, 'LineStyle'), 'none')       % 선은 점 사이도 채움 (점이 드문 직선도 셈)
      n = numel(u); sp = max(1, ceil(n / 3000)); u = u(1:sp:end); v = v(1:sp:end);
      du = [diff(u); 0]; dv = [diff(v); 0]; k = 4; U = u; V = v;
      for r = 1:k - 1, U = [U; u + du * r / k]; V = [V; v + dv * r / k]; end %#ok<AGROW>
      u = U; v = V;
    end
    ok = isfinite(u) & isfinite(v) & u >= -0.02 & u <= 1.02 & v >= -0.02 & v <= 1.02;
    P = [P; u(ok) v(ok)]; %#ok<AGROW>
  elseif strcmp(t, 'text')
    s = get(c, 'String'); if isempty(s) || (iscell(s) && all(cellfun(@isempty, s))), continue; end
    if ~strcmp(get(c, 'Units'), 'data'), continue; end
    e = get(c, 'Extent'); if numel(e) < 4 || ~all(isfinite(e)), continue; end
    [U, V] = meshgrid(linspace(e(1), e(1) + e(3), 6), linspace(e(2), e(2) + e(4), 3));
    u = nx(U(:)); v = ny(V(:)); ok = isfinite(u) & isfinite(v);
    P = [P; u(ok) v(ok)]; %#ok<AGROW>
  end
end
end

function n = clash(fig)
n = 0;
A = findobj(fig, 'Type', 'axes', '-not', 'Tag', 'legend', '-not', 'Tag', 'ftstamp');
for lg = findobj(fig, 'Type', 'axes', 'Tag', 'legend')'
  if strcmp(get(lg, 'Visible'), 'off'), continue; end
  lp = get(lg, 'Position');
  for a = A'
    ap = get(a, 'Position');
    c = [(lp(1) - ap(1)) / ap(3), (lp(2) - ap(2)) / ap(4)]; wf = lp(3) / ap(3); hf = lp(4) / ap(4);
    if c(1) >= 1 || c(1) + wf <= 0 || c(2) >= 1 || c(2) + hf <= 0, continue; end   % 이 축과 겹치지 않음
    P = occupied(a);
    if any(P(:, 1) >= c(1) & P(:, 1) <= c(1) + wf & P(:, 2) >= c(2) & P(:, 2) <= c(2) + hf), n = n + 1; end
  end
end
end
