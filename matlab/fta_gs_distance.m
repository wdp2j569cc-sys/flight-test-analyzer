function [d, lost] = fta_gs_distance(gs, dt, a, b, bridge)
%FTA_GS_DISTANCE  대지속도(GS) 적분 거리 — HTML 프로그램과 같은 정의.
%
%   d = fta_gs_distance(gs, dt, a, b, bridge)
%     gs      대지속도 [m/s] (공통 시간축, NaN = 값 없음)
%     dt      시간 간격 [s]
%     a, b    적분 구간 행 번호 (1부터, b 포함)
%     bridge  이어 줄 최대 공백 [s] (분석 설정 gsBridge)
%   d         거리 [m]. 구간에 값이 하나도 없으면 NaN.
%   lost      이어 주지 못한(공백이 bridge 보다 긴) 시간 [s]
%
%   사다리꼴 적분: 이웃한 두 값 (gs(p) + gs(i)) / 2 * dt * (i - p).
%   공백(NaN) 길이가 bridge 초 이하면 앞뒤 값을 직선으로 이어 적분하고,
%   더 길면 그 사이는 0 으로 봄 (GPS 끊김 등).
if nargin < 5, bridge = 0; end
d = NaN; lost = 0;
if ~(a >= 1) || ~(b >= a) || b > numel(gs), return; end
mx = round(bridge / dt);
idx = a - 1 + find(isfinite(gs(a:b)));
if isempty(idx), lost = (b - a) * dt; return; end
n = diff(idx(:));
x = gs(idx(:));
ok = (n == 1) | (n <= mx);
seg = (x(1:end - 1) + x(2:end)) / 2 .* n * dt;
d = sum(seg(ok));
lost = sum((n(~ok) - 1) * dt) + (idx(1) - a) * dt + (b - idx(end)) * dt;
end
