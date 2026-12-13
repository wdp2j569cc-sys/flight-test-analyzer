function fg_ptMarks(a, e, type, F, h, i0, i1)
%FG_PTMARKS  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
P = fg_pts(e, type);
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.i) || p.i < i0 || p.i > i1, continue; end
  if isempty(h), y = F.cross(p.i); else, y = h(p.i); end
  plot(a, F.along(p.i), y, P{q, 3}, 'MarkerSize', 9, 'MarkerFaceColor', P{q, 4}, 'Color', 'k');
  text(F.along(p.i), y, ['  ' P{q, 2}], 'Parent', a, 'FontSize', 9, 'VerticalAlignment', 'bottom');
end
end
