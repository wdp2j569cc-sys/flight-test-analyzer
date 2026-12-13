function e = fg_ev(D, type, k)
%FG_EV  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
if strcmp(type, 'to'), L = D.takeoffs; else, L = D.landings; end
if k < 1 || k > numel(L), error('fta:event', '%s #%d 이 없습니다.', iff(strcmp(type, 'to'), '이륙', '착륙'), k); end
e = L(k);
end
