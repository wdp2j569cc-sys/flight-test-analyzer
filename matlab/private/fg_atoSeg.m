function s = fg_atoSeg(D, e, type, F)
%FG_ATOSEG  fta_draw_graph 의 도움 함수 (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
% HTML fg_atoSeg 와 같음 (v0.63): 이륙(WOW) 순간 또는 그 앞 120 s 안에서 가장 가까운 자동이륙 방식 연속 구간 [a b]. 없으면 []
s = []; G = D.grid;
if ~strcmp(type, 'to') || ~isfield(G.v, 'mode'), return; end
ato = cfgv(D.cfg, 'atoMode', NaN); if ~isfinite(ato), return; end
m = fta_si(G, 'mode'); is = abs(m(:) - ato) < 1e-9; L = e.liftoff.i;
lo = max(1, min(e.rollStart.i, L) - round(120 / G.dt));
j = L; while j >= lo && ~is(j), j = j - 1; end
if j < lo, return; end
a = j; b = j; while a > 1 && is(a - 1), a = a - 1; end
while b < G.N && is(b + 1), b = b + 1; end
s = [a b];
if nargin >= 4 && ~isempty(F)        % 0.85.1 (HTML atoSegOn): 활주로 밖에서 켜진 자동이륙 방식은 그림 시작으로 쓰지 않음
  [~, mv] = fg_rollOnRwy(D, e, F, a); if mv, s = []; end
end
end
