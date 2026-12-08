function v = fnum(r, f)
%FNUM  구조체 r 의 숫자 필드 f (글자 숫자도 숫자로, 여러 개면 첫 값), 없으면 NaN. (v0.60, fta_frame · fta_draw_graph 의 num)
v = NaN;
if isstruct(r) && isfield(r, f)
  x = r.(f); if ischar(x), x = str2double(x); end
  if isnumeric(x) && ~isempty(x), v = double(x(1)); end
end
end
