function [k, c, n] = fg_phases()
%FG_PHASES  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
k = {'taxi', 'to_roll', 'to_air', 'air', 'appr', 'ld_roll', 'unk'};
n = {'지상', '이륙 지상활주', '이륙 상승', '비행', '최종 접근', '착륙 지상활주', '미상'};
c = [0.6 0.63 0.65; 0.91 0.44 0.04; 0.98 0.67 0; 0.26 0.52 0.96; 0.63 0.26 0.96; 0.85 0.19 0.15; 0.75 0.76 0.78];
end
