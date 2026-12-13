function R = fg_runways(D)
%FG_RUNWAYS  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
R = struct('la1', {}, 'lo1', {}, 'la2', {}, 'lo2', {}, 'label', {});
if ~isfield(D.cfg, 'runways'), return; end
L = D.cfg.runways; if isstruct(L), L = num2cell(L); end
for q = 1:numel(L)
  r = L{q}; v = cellfun(@(f) fnum(r, f), {'lat1', 'lon1', 'lat2', 'lon2'});
  if all(isfinite(v)), R(end + 1) = struct('la1', v(1), 'lo1', v(2), 'la2', v(3), 'lo2', v(4), 'label', fstr(r, 'name')); end %#ok<AGROW>
end
end
