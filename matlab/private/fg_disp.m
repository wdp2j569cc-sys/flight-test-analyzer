function info = fg_disp(parent, Ds, info)
%FG_DISP  fta_draw_graph 의 그림 '접지점 분산' (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   접지점 분산 (HTML tdDispersion 과 같은 정의)
c = Ds{1}.cfg; B = ftbox(c); aim = B.aim; bl = B.bl; bc = B.bc;      % v0.82.4: 상자 판단은 ftbox 한 곳 (HTML tdBoxOn)
P = zeros(0, 2); lab = {};
for d = 1:numel(Ds)
  D = Ds{d};
  for j = 1:numel(D.landings)
    p = D.landings(j).touchdown;
    if isfinite(p.along) && isfinite(p.cross), P(end + 1, :) = [p.along p.cross]; lab{end + 1} = sprintf('%s #%d', fg_tiNo(D), D.landings(j).k); end %#ok<AGROW>
  end
end
ax = fg_mkAxes(parent, 1, 1); a = ax(1); hold(a, 'on'); ftgrid(a); box(a, 'on');
if B.on, patch([aim - bl, aim + bl, aim + bl, aim - bl], [-bc -bc bc bc], [0.09 0.5 0.22], 'FaceAlpha', 0.08, 'EdgeColor', [0.09 0.5 0.22], 'LineStyle', '--', 'Parent', a); end
plot(a, [min(0, aim - 2 * bl), aim + 2 * bl], [0 0], '-', 'Color', [0.55 0.55 0.55]);
info.n = size(P, 1); info.inside = NaN; info.mean = [NaN NaN]; info.sd = [NaN NaN];
if info.n
  if B.on
    in = ftbox(c, P(:, 1), P(:, 2)).inside;
    plot(a, P(in, 1), P(in, 2), 'x', 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.09 0.5 0.22]);
    plot(a, P(~in, 1), P(~in, 2), 'x', 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.85 0.19 0.15]);
  else
    plot(a, P(:, 1), P(:, 2), 'x', 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.1 0.45 0.91]);      % 상자 없음: 안/밖 색 없음
  end
  xl = xlim(a); for q = 1:info.n, ha = 'left'; lb = ['  ' lab{q}]; if P(q, 1) > xl(1) + 0.8 * diff(xl), ha = 'right'; lb = [lab{q} '  ']; end, text(P(q, 1), P(q, 2), lb, 'Parent', a, 'FontSize', 10, 'VerticalAlignment', 'bottom', 'HorizontalAlignment', ha); end      % 0.80.1 보강: 오른쪽 끝 이름표 잘림 → 왼쪽으로
  if B.on, info.inside = 100 * mean(in); end, info.mean = mean(P, 1);
  if info.n > 1, info.sd = std(P, 0, 1); plot(a, info.mean(1), info.mean(2), 'o', 'MarkerSize', 12, 'LineWidth', 2, 'Color', [0.1 0.45 0.91]); end
  if info.n > 2
    th = linspace(0, 2 * pi, 100);
    plot(a, info.mean(1) + 2 * info.sd(1) * cos(th), info.mean(2) + 2 * info.sd(2) * sin(th), '--', 'Color', [0.1 0.45 0.91]);
  end
end
xlabel(a, '활주로 시단부터 거리 [m]'); ylabel(a, '중심선 편차 [m] (오른쪽 +)');
if B.on, title(a, sprintf('접지점 분산: %d 회, 목표 상자(조준점 %g ± %g m, ± %g m) 안 %s', info.n, aim, bl, bc, fg_num2strNaN(info.inside, '%.0f %%')));
else, title(a, sprintf('접지점 분산: %d 회, 목표 상자 없음(상자 크기 0)', info.n)); end
end
