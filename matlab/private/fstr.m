function v = fstr(s, f)
%FSTR  구조체 s 의 글자 필드 f, 없거나 글자가 아니면 ''. (v0.60, str · g · gets 복사본을 하나로)
if isstruct(s) && isfield(s, f) && ischar(s.(f)), v = s.(f); else, v = ''; end
end
