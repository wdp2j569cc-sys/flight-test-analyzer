function ax = fg_mkAxes(parent, nr, nc, cells)
%FG_MKAXES  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   --- 그림 틀 ------------------------------------------------------------------
% parent 안에 축 나눠 만들기 (subplot 대신: uipanel 안에서도 MATLAB·Octave 같게)
if nargin < 4, cells = num2cell(1:nr * nc); end
ax = zeros(1, numel(cells));
mL = 0.07; mR = 0.02; mB = 0.08; mT = 0.09; gx = 0.06; gy = 0.11;          % v0.76: 위 0.06 → 0.09 (맨 위 시험 정보 줄)
w = (1 - mL - mR - gx * (nc - 1)) / nc; h = (1 - mB - mT - gy * (nr - 1)) / nr;
for q = 1:numel(cells)
  s = cells{q}; r = ceil(s / nc); c = s - (r - 1) * nc;           % 여러 칸이면 묶음
  c0 = min(c); c1 = max(c); r0 = min(r); r1 = max(r);
  x = mL + (c0 - 1) * (w + gx); y = 1 - mT - r1 * h - (r1 - 1) * gy;
  ax(q) = axes('Parent', parent, 'Units', 'normalized', 'Position', [x, y, (c1 - c0 + 1) * w + (c1 - c0) * gx, (r1 - r0 + 1) * h + (r1 - r0) * gy], 'FontSize', 10);
end
end
