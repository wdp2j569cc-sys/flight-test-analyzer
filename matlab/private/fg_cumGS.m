function d = fg_cumGS(gs, dt, base, idx)
%FG_CUMGS  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
s = gs(idx); ok = isfinite(s);
if sum(ok) >= 2, s = interp1(find(ok), s(ok), (1:numel(s))', 'linear', 'extrap'); end
d = [0; cumsum((s(1:end - 1) + s(2:end)) / 2 * dt)];
d = d - d(base - idx(1) + 1);
end
