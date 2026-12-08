function [lim, basis] = fta_sink_limit(c)
%FTA_SINK_LIMIT  접지 강하율 부적합 기준 (m/s) — HTML(modea.js sinkLim) 과 같은 규칙.
%
%   [lim, basis] = fta_sink_limit(D.cfg)
%     기준 세트(critSet)가 'faa' 이면 sinkWarn (기본 3.05 m/s = 10 ft/s, 14 CFR 25.473)
%     그 밖(Part 2, v0.38 부터 기본)이면 sinkUsar (기본 2.13 m/s = 7 ft/s, USAR 473(d))
%     critSet 이 없는 예전 기록(v0.37 까지)은 그때 규칙대로 sinkWarn
if ~isstruct(c), c = struct(); end
if ~isfield(c, 'critSet') || isempty(c.critSet)
  lim = cfgv(c, 'sinkWarn'); basis = '14 CFR 25.473 (v0.37 까지 기록)';
elseif strcmp(c.critSet, 'faa')
  lim = cfgv(c, 'sinkWarn'); basis = '14 CFR 25.473';
else
  lim = cfgv(c, 'sinkUsar'); basis = 'USAR 473(d)';
end
end
