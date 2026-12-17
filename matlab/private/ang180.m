function d = ang180(d)
%ANG180  각도 차를 (−180, 180] ° 로 감음 (HTML core.js ang180 과 같음, 0.94.2). 빈 값은 NaN 그대로.
d = mod(d + 180, 360) - 180;
d(d == -180) = 180;
end
