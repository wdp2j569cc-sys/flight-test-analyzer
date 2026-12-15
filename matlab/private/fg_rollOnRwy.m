function [a, moved] = fg_rollOnRwy(D, e, F, a)
%FG_ROLLONRWY  0.85.1 (HTML events.js · runway.js onRunwayOn 과 같은 규칙): 이륙 그림 시작점이 활주로 밖(계류장 · 유도로)이면 GS 기준 이륙시작으로.
%   활주로 위 = 중심선 ± (폭 / 2 + 30 m), 시단 앞뒤 200 m 안. 위치 · 활주로를 모르면 그대로.
%   0.85.1 HTML 기록은 이미 활주로 위 시작이라 바뀌지 않음. 그 전 기록(대기점 브레이크 없이 계류장 브레이크 풀림이 이륙시작)을 바로잡음.
moved = false;
if ~isfinite(a) || ~isfinite(F.len) || F.noPlan, return; end
w = F.width; if ~(isfinite(w) && w > 0), w = cfgv(D.cfg, 'rwyWidth'); end
x = F.cross(a); s = F.along(a);
if ~(isfinite(x) && isfinite(s)) || (abs(x) <= w / 2 + 30 && s >= -200 && s <= F.len + 200), return; end
G = D.grid; L = e.liftoff.i;
if ~isfield(G.v, 'gs') || ~isfinite(L), return; end
gs = fta_si(G, 'gs'); rg = cfgv(D.cfg, 'rollGs');
i = L - 1; while i > 1 && isfinite(gs(i)) && gs(i) > rg, i = i - 1; end
a = min(L, i + 1); moved = true;
end
