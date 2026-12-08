function s = pmTxt(v, u, unit, d)
%PMTXT  값 ± 불확도 글자 (불확도 없으면 값만, 값 없으면 -).
if ~isfinite(v), s = '-'; return; end
if isfinite(u) && u > 0, s = sprintf(['%.' num2str(d) 'f ± %.' num2str(d) 'f %s'], v, u, unit);
else, s = sprintf(['%.' num2str(d) 'f %s'], v, unit);
end
end
