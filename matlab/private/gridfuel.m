function G = gridfuel(G, R)
%GRIDFUEL  공통 시간축의 연료 열 정리 (0.90.6, HTML 0.90.4 · 0.90.5 와 같음). fta_read · fta_decode 가 씀.
%   ① 예전 HTML 이 동체 탱크 열을 '연료량'(fuel)으로 지정해 내보낸 자료: fuel_c 가 없고 좌 · 우 탱크 열이 있거나
%      기록 results.signals.fuel.column(원본 열 이름)에 동체 · fus · body 가 있으면 fuel → fuel_c (HTML 0.90.6 mapping.js fuelToFus 와 같음)
%   ② 총 연료량 = 탱크 열(fuel_l · fuel_r · fuel_c)이 2개 이상이면 늘 그 합 (HTML 0.90.6 analyze.js 와 같음, 한 탱크라도 빈 칸이면 빈 칸)
%   G.fuelMoved = ① 을 했으면 true
G.fuelMoved = false;
if ~isstruct(G) || ~isfield(G, 'v'), return; end
col = '';
try, col = R.results.signals.fuel.column; catch, end %#ok<NOCOM>
hd = ''; if isfield(G, 'head') && isfield(G.head, 'fuel'), hd = G.head.fuel; end
syn = ~isempty(strfind(hd, '합성')) || ~isempty(strfind(col, ' + '));      % HTML 0.90.4 부터 합성한 총 연료량 (옮기지 않음)
if isfield(G.v, 'fuel') && ~isfield(G.v, 'fuel_c') && ~syn && (isfield(G.v, 'fuel_l') || isfield(G.v, 'fuel_r') || (ischar(col) && ~isempty(regexpi(col, '동체|fus|body', 'once'))))
  G = rnm(G, 'fuel', 'fuel_c'); G.head.fuel_c = regexprep(G.head.fuel_c, '^[^\[]*', '연료량 동체(중앙)'); G.fuelMoved = true;
  warning('fta:fuelc', ['예전 HTML 기록: 동체 탱크 열(%s)이 연료량으로 지정돼 있어 동체 탱크(fuel_c)로 옮겼습니다. ' ...
    '기록의 이륙 · 착륙 중량 판정에는 동체 연료가 빠져 있을 수 있으니 새 HTML 에서 다시 분석해 내보내세요.'], col);
end
K = {'fuel_l', 'fuel_r', 'fuel_c'}; K = K(isfield(G.v, K)); nm = struct('fuel_l', '좌', 'fuel_r', '우', 'fuel_c', '동체');
if numel(K) >= 2
  if ~any(strcmp(G.keys, 'fuel')), G.keys{end + 1} = 'fuel'; end
  v = zeros(size(G.v.(K{1}))); for q = 1:numel(K), v = v + double(G.v.(K{q})); end
  u = ''; if isfield(G, 'unit') && isfield(G.unit, K{1}), u = G.unit.(K{1}); end
  N = cellfun(@(k) nm.(k), K, 'UniformOutput', false);
  G.v.fuel = v; G.unit.fuel = u;
  G.head.fuel = sprintf('총 연료량 (%s 합성)%s', strjoin(N, ' + '), iff(isempty(u), '', ['[' u ']']));
end
end

function G = rnm(G, a, b)
G.v.(b) = G.v.(a); G.v = rmfield(G.v, a);
for f = {'unit', 'head'}, if isfield(G, f{1}) && isfield(G.(f{1}), a), G.(f{1}).(b) = G.(f{1}).(a); G.(f{1}) = rmfield(G.(f{1}), a); end, end
if isfield(G, 'keys'), G.keys(strcmp(G.keys, a)) = {b}; end
end
