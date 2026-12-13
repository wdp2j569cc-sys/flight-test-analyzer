function c = fg_sigc(k)     % v0.76: 신호별 고정 색 (ftstyle)
%FG_SIGC  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
S = ftstyle(); if isfield(S.sig, k), c = S.sig.(k); else, c = [0.35 0.35 0.38]; end
end
