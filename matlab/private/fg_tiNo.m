function s = fg_tiNo(D), s = ''; if isfield(D, 'testInfo') && isstruct(D.testInfo) && isfield(D.testInfo, 'no'), s = D.testInfo.no; end, end
%FG_TINO  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
