function d = fg_glideDev(F, h, e, ga, aim)
%FG_GLIDEDEV  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% 접근 기준높이 ~ 접지 사이 활공각 대비 높이 차이 (RMS·최대)
d = struct('rms', NaN, 'max', NaN);
a0 = e.gate.i; a1 = e.touchdown.i;
if ~isfinite(a0) || ~isfinite(a1) || a1 <= a0, return; end
x = F.along(a0:a1); y = h(a0:a1); r = y - (aim - x) * tand(ga); r = r(isfinite(r));
if ~isempty(r), d.rms = sqrt(mean(r .^ 2)); [~, j] = max(abs(r)); d.max = r(j); end
end
