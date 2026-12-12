function [st, tk] = fttick(xr)
%FTTICK  시간축 눈금 간격 · 눈금 (v0.77, HTML evtgeom.js timeStepOf · plot.js relTicks 와 같은 규칙)
%   간격 = [0.5 1 2 5 10 15 30 60 120 300 600 900 1800 3600] 중 (구간 ÷ 간격) ≤ 9 인 가장 작은 값, 눈금 = 0 을 지나는 간격의 배수
S = [0.5 1 2 5 10 15 30 60 120 300 600 900 1800 3600];
sp = xr(2) - xr(1); st = S(find(sp ./ S <= 9, 1));
if isempty(st), st = 7200; end
tk = (ceil(xr(1) / st - 1e-9):floor(xr(2) / st + 1e-9)) * st;
end
