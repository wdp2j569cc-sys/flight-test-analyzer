function cmpbad(T)
%CMPBAD  fta_compare 결과 T 에서 허용 범위 밖 줄을 화면에 적음 (0.94.12, MATLAB 에서만 다른 값이 나올 때 사진으로 찾게)
if istable_(T), T = table2struct(T); end
if isempty(T), return; end
b = T(~[T.pass]);
for q = 1:min(numel(b), 8)
  r = b(q);
  if ischar(r.html), fprintf('    다른 줄: %s · %s: HTML "%s" · MATLAB "%s"\n', r.event, r.item, r.html, r.matlab);
  else, fprintf('    다른 줄: %s · %s: HTML %g · MATLAB %g (허용 %g)\n', r.event, r.item, r.html, r.matlab, r.tol); end
end
if numel(b) > 8, fprintf('    (다른 줄 %d개 중 8개만)\n', numel(b)); end
end
