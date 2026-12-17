function check(name, got, want, tol)
%CHECK  자체 시험 숫자 항목: 크기가 같고 모든 값이 tol 안 (NaN 은 NaN 과 같음).
pass = isequal(size(got), size(want)) && all((isnan(got(:)) & isnan(want(:))) | abs(got(:) - want(:)) <= tol);
strec('add', name, pass, mat2str(got, 10), mat2str(want, 10));
end
