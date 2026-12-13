function tf = fg_noisy(v)
%FG_NOISY  잡음 큰 신호인가 (0.80.1, HTML plot.js noisyRatio · NOISY_R 와 같은 식).
%   이웃 세 점의 2차 차분 평균 ÷ 값 범위(2~98 %) > 0.2 이면 참 — 중심선 편차처럼 잡음이 신호를 덮는 것.
%   이런 신호는 점선 무늬가 안 보이므로 같은 칸 2번째 선이라도 가는 실선으로 그린다.
v = double(v(:)); n = numel(v); tf = false;
if n < 20, return; end
st = max(1, floor(n / 4000)); i = (1 + st):st:(n - st);
p = v(i - st); c = v(i); q = v(i + st);
ok = isfinite(p) & isfinite(c) & isfinite(q); a = sort(c(isfinite(c)));
if nnz(ok) < 10 || numel(a) < 10, return; end
rg = a(floor(0.98 * (numel(a) - 1)) + 1) - a(floor(0.02 * (numel(a) - 1)) + 1);
if rg > 0, tf = mean(abs(q(ok) - 2 * c(ok) + p(ok))) / rg > 0.2; end
end
