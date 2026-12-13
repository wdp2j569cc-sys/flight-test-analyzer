function B = ftbox(c, along, cross)
%FTBOX 접지 목표 상자 (HTML core.js tdBoxOn 과 같은 규칙, v0.82.4).
%   상자 = 조준점 gsAim ± tdBoxAlong (시단 거리), ± tdBoxCross (중심선 편차).
%   두 크기가 모두 0 보다 커야 상자 있음 (B.on). 상자가 없으면 B.inside = [] (판정 '해당 없음').
%   along · cross 를 벡터로 주면 B.inside 도 같은 길이의 논리 벡터.
B.aim = cfgv(c, 'gsAim'); B.bl = cfgv(c, 'tdBoxAlong'); B.bc = cfgv(c, 'tdBoxCross');
B.on = B.bl > 0 && B.bc > 0; B.inside = [];
if nargin >= 3 && B.on
  B.inside = abs(along - B.aim) <= B.bl & abs(cross) <= B.bc;
end
end
