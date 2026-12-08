function s = unitTxt(v, unit, d)
%UNITTXT  값 + 단위 글자 (값 없으면 -).
if ~isfinite(v), s = '-'; else, s = sprintf(['%.' num2str(d) 'f %s'], v, unit); end
end
