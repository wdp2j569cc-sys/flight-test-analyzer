function s = fg_evTitle(D, type, k, what)
%FG_EVTITLE  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   --- 작은 도움 ----------------------------------------------------------------
s = sprintf('%s #%d', iff(strcmp(type, 'to'), '이륙', '착륙'), k);
no = fg_tiNo(D); if ~isempty(no), s = [s ' · ' no]; end
if ~isempty(what), s = [s '  ' what]; end
end
