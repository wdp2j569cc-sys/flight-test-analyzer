function x = tanksum(G)
%TANKSUM  동체 연료량 합 [kg] — 탱크별 열(fuel_l · fuel_c · fuel_r)이 있으면 그 합, 없으면 연료량 전체 열(fuel). 없으면 [].
%   한 탱크라도 빈 칸이면 NaN (HTML fuel.js fuelTankKeys 와 같음). fta_fuel · fta_perf 가 씀 (v0.75 fta_fuel 에서 옮김)
K = {'fuel_l', 'fuel_c', 'fuel_r'}; K = K(isfield(G.v, K));
if isempty(K) && isfield(G.v, 'fuel'), K = {'fuel'}; end
x = [];
if isempty(K), return; end
x = zeros(G.N, 1);
for q = 1:numel(K), x = x + double(G.v.(K{q})(:)); end
end
