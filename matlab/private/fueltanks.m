function R = fueltanks(has, fuelName, fuelSynth)
%FUELTANKS  연료 탱크 규칙 한 곳 (0.90.7, HTML params.js fuelTanksOn 과 같음). gridfuel · tanksum · fta_perf 가 씀.
%   has = 키 이름의 cellstr (있는 열) 또는 구조체(필드 = 있는 열). fuelName = '연료량' 열 원본 이름, fuelSynth = 이미 합성한 총 연료량이면 true
%   R.fusFromFuel  '연료량'(fuel) 열을 동체(중앙) 탱크로 봐야 하면 true (좌 · 우 탱크가 있거나 이름에 동체 · fus · body, 합성한 것은 빼고)
%   R.tanks        있는 탱크 (좌 · 동체 · 우 차례)       R.sum  합 차례 (좌 · 우 · 동체, 이름표 기준)
%   R.gauge        연료량 합에 쓰는 키 = tanks, 없으면 {'fuel'}     R.synth  탱크가 둘 이상 (총 연료량 = 그 합)
%   R.weight       중량 항목 키 = gauge + 제빙액(deice)      R.names  중량 항목 이름 ('연료 좌' · '연료 동체' · '연료 우' · '연료 전체' · '제빙액')
if nargin < 2 || ~ischar(fuelName), fuelName = ''; end
if nargin < 3, fuelSynth = false; end
if isstruct(has), has = fieldnames(has); end
h = @(k) any(strcmp(has, k));
R.fusFromFuel = h('fuel') && ~h('fuel_c') && ~fuelSynth && (h('fuel_l') || h('fuel_r') || ~isempty(regexpi(fuelName, '동체|fus|body', 'once')));
T = {'fuel_l', 'fuel_c', 'fuel_r'}; R.tanks = T(cellfun(h, T));
S = {'fuel_l', 'fuel_r', 'fuel_c'}; R.sum = S(cellfun(h, S));
if ~isempty(R.tanks), R.gauge = R.tanks; elseif h('fuel'), R.gauge = {'fuel'}; else, R.gauge = cell(1, 0); end
R.synth = numel(R.tanks) >= 2;
R.weight = R.gauge; if h('deice'), R.weight{end + 1} = 'deice'; end
nm = struct('fuel_l', '연료 좌', 'fuel_c', '연료 동체', 'fuel_r', '연료 우', 'fuel', '연료 전체', 'deice', '제빙액');
R.names = cellfun(@(k) nm.(k), R.weight, 'UniformOutput', false);
end
