function fg_tMarks(a, e, type, t0, xr)
%FG_TMARKS  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% 지점 세로 선 + 이름표 (v0.76: 흰 바탕 · 가까우면 아래 줄, ftmarks). xr = 그림 가로 범위면 그 밖 지점은 뺌 (v0.66, HTML 과 같음)
P = fg_pts(e, type); x = []; L = {}; C = zeros(0, 3);
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.t), continue; end
  if nargin >= 5 && (p.t - t0 < xr(1) || p.t - t0 > xr(2)), continue; end
  x(end + 1) = p.t - t0; L{end + 1} = P{q, 2}; C(end + 1, :) = P{q, 4}; %#ok<AGROW>
end
ftmarks(a, x, L, C, ':');
end
