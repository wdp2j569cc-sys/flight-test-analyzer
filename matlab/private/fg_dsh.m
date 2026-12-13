function s = fg_dsh(j)     % 0.77.4: 같은 칸 j 번째 선 모양 = HTML plot.js DASHES (solid · dot · dash · dashdot)
%FG_DSH  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
D4 = {'-', ':', '--', '-.'}; s = D4{mod(j - 1, 4) + 1};
end
