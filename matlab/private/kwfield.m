function f = kwfield(s, k)
%KWFIELD  JSON 이름 k 가 jsondecode 뒤 구조체 s 에서 쓰는 실제 필드 이름 (없으면 k 그대로).
%   MATLAB 예약어(end 등)는 jsondecode 가 이름을 바꿈: Octave · 대부분 MATLAB 은 xEnd, 판에 따라 다른 꼴일 수 있어
%   예약어 이름만, 글자 · 숫자만 남겨 소문자로 견줌 (end · xEnd · x_end · end_ 모두 같은 것으로 봄, 0.94.12 MATLAB R2025a 확인)
f = k;
if ~isstruct(s) || isfield(s, k) || ~iskeyword(k), return; end
fn = fieldnames(s); nk = lower(regexprep(k, '[^A-Za-z0-9]', ''));
for q = 1:numel(fn)
  n = lower(regexprep(fn{q}, '[^A-Za-z0-9]', ''));
  if strcmp(n, nk) || strcmp(n, ['x' nk]), f = fn{q}; return; end
end
end
