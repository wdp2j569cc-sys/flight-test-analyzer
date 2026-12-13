function P = fg_pts(e, type)
%FG_PTS  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
if strcmp(type, 'to')
  S = ftstyle().pt; P = {e.rollStart, '이륙시작', '^', S.rollStart; e.liftoff, '이륙', 'd', S.liftoff; e.complete, '이륙완료', 'p', S.complete};
else
  S = ftstyle().pt; P = {e.gate, '접근 기준높이', 'v', S.gate; e.touchdown, '접지', 'o', S.touchdown; e.rollEnd, '활주 끝', 's', S.rollEnd};
end
end
