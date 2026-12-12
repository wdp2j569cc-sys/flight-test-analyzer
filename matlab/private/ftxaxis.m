function ftxaxis(ax, X, lab)
%FTXAXIS  이착륙 시간 그래프 가로축을 공통 시간축 X (fta_evtaxis) 로: 같은 구간 · 같은 기준 · 같은 눈금 간격 · 글자 10 (v0.77)
%   lab = false 면 축 이름은 그대로 (맨 아래 칸에만 이름을 쓸 때)
if nargin < 3, lab = true; end
for a = ax(:)'
  xlim(a, X.xr); set(a, 'XTick', X.ticks, 'FontSize', 10);
  if lab, xlabel(a, X.label); end
end
end
