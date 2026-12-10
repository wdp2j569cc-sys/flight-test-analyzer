function m = gaugeat(x, tg, dt, win, t)
%GAUGEAT  HTML fuelGaugeAtOn: 시각 t ± win 초 칸들의 탱크 합(tanksum) 중앙값 (자료 끝에 걸리면 창을 양쪽 같게 줄임).
%   fta_fuel · fta_perf 가 씀 (v0.75 fta_fuel 에서 옮김)
m = NaN; N = numel(tg);
if isempty(x) || ~isfinite(t), return; end
w = max(0, min([win, t - tg(1), tg(N) - t]));
i0 = max(1, floor((t - w - tg(1)) / dt - 1e-9) + 1); i1 = min(N, ceil((t + w - tg(1)) / dt + 1e-9) + 1);
k = (i0:i1)';
k = k(tg(k) >= t - w - 1e-9 & tg(k) <= t + w + 1e-9);
v = x(k); v = v(isfinite(v));
if ~isempty(v), m = median(v); end
end
