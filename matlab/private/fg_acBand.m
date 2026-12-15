function fg_acBand(a, W, G, t0, m, D, unit, xr)
%FG_ACBAND  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% AC 25-7D 평균 구간 띠 · 평균 선 (unit = 'm/s' · '=km/h' 면 m 은 이미 그 단위로 고정 (0.86.0 이착륙 바람 = km/h), 그 밖은 풍속 단위 설정을 따름, xr = 그림 가로 범위면 그 안으로 자름 — HTML 과 같음)
if nargin < 7, unit = ''; end
yl = ylim(a); xa = G.t(W.i0) - t0; xb = G.t(W.i1) - t0;
if nargin >= 8, xa = max(xa, xr(1)); xb = min(xb, xr(2)); if ~(xb > xa), return; end, end
patch([xa xb xb xa], [yl(1) yl(1) yl(2) yl(2)], [0.63 0.26 0.96], 'FaceAlpha', 0.07, 'EdgeColor', 'none', 'Parent', a, 'HandleVisibility', 'off');
if isfinite(m)
  plot(a, [xa xb], [m m], '-', 'Color', [0.48 0.12 0.64], 'LineWidth', 1, 'HandleVisibility', 'off');
  if strcmp(unit, 'm/s') || strcmp(unit, '=km/h'), tx = sprintf('평균 %.1f %s', m, strrep(unit, '=', '')); else, tx = fg_wTxt(D, m, '평균 '); end
  dy = 0.03 * diff(yl);
  text(xb, m + dy, [tx ' '], 'Parent', a, 'Color', [0.48 0.12 0.64], 'FontSize', 9, 'FontWeight', 'bold', 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom', 'BackgroundColor', [1 1 1], 'Margin', 1);
end
ylim(a, yl);
end
