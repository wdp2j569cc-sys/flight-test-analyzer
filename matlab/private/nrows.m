function n = nrows(G, s)
%NROWS  s 초 = 공통 시간축 몇 행 (최소 1). (v0.60, fta_draw_graph 의 sec)
n = max(1, round(s / G.dt));
end
