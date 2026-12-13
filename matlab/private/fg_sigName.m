function s = fg_sigName(G, k), s = k; if isfield(G, 'head') && isfield(G.head, k), s = regexprep(G.head.(k), '\[[^\]]*\]$', ''); end, end
%FG_SIGNAME  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
