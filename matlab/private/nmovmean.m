function y = nmovmean(x, n)
%NMOVMEAN  NaN 을 빼고 n 점 가운데 이동 평균 (v0.60, fta_draw_graph 의 smooth 를 옮김 — 도구상자 smooth 와 이름이 겹치지 않게)
n = max(1, round(n)); if n == 1, y = x; return; end
ok = isfinite(x); x0 = x; x0(~ok) = 0; kk = ones(n, 1);
s = conv(x0, kk, 'same'); c = conv(double(ok), kk, 'same');
y = s ./ c; y(c == 0) = NaN;
end
