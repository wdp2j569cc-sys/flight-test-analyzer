function [x, u] = fta_si(G, key)
%FTA_SI  공통 시간축 신호를 SI 단위로 (속도 → m/s, 고도·거리 → m).
%
%   [x, unit] = fta_si(D.grid, 'gs')     % km/h → m/s
%
%   바꾸는 단위: km/h · kt · mph · m/s (→ m/s), ft · m (→ m). 그 밖은 그대로.
if ~isfield(G.v, key), error('fta:key', '공통 시간축에 ''%s'' 신호가 없습니다.', key); end
x = G.v.(key); u = G.unit.(key);
switch u
  case 'km/h', x = x / 3.6; u = 'm/s';
  case 'kt', x = x * 1852 / 3600; u = 'm/s';
  case 'mph', x = x * 0.44704; u = 'm/s';
  case 'ft', x = x * 0.3048; u = 'm';
  case 'ft/s', x = x * 0.3048; u = 'm/s';
end
end
