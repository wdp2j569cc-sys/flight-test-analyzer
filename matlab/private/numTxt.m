function s = numTxt(v, d)
%NUMTXT  숫자 글자 (값 없으면 빈 글자).
if nargin < 2, d = 1; end
if isempty(v) || ~isnumeric(v) || ~isfinite(v), s = ''; else, s = sprintf(['%.' num2str(d) 'f'], v); end
end
