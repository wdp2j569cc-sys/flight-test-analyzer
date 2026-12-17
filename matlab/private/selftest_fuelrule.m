function ST = selftest_fuelrule(ST)
%SELFTEST_FUELRULE  fta_selftest 의 한 묶음: 연료 탱크 규칙 · 이름표 풀이 (0.94.3 에 fta_selftest.m 에서 나눔).
%   ST = 자체 시험 공용 값 (here · ex · tmp · vis, 예제 D · C · X, 긴 샘플 D5). check · same 은 private/strec.m 에 셈.
here = ST.here; ex = ST.ex; tmp = ST.tmp; vis = ST.vis; %#ok<NASGU>
% --- 0.90.6: 연료량 열 → 동체 탱크 · 총 연료량 = 좌 + 우 + 동체 (HTML 0.90.6 과 같음)
Gq = struct('t', (0:9)', 'N', 10, 'keys', {{'fuel_l', 'fuel_r', 'fuel'}}, 'v', struct('fuel_l', 10 * ones(10, 1), 'fuel_r', 11 * ones(10, 1), 'fuel', 5 * ones(10, 1)), ...
  'unit', struct('fuel_l', 'kg', 'fuel_r', 'kg', 'fuel', 'kg'), 'head', struct('fuel_l', '연료량 좌측[kg]', 'fuel_r', '연료량 우측[kg]', 'fuel', '연료량[kg]'));
ws = warning('off', 'fta:fuelc'); Gq = gridfuel(Gq, struct()); warning(ws);
check('0.90.6 좌 · 우 탱크 + 연료량 열 → 연료량 동체 (5), 총 연료량 = 10 + 11 + 5', [Gq.fuelMoved, isfield(Gq.v, 'fuel_c') && Gq.v.fuel_c(1) == 5, Gq.v.fuel(1), sum(strcmp(Gq.keys, 'fuel'))], [1 1 26 1], 0);
same('0.90.6 총 연료량 이름', Gq.head.fuel, '총 연료량 (좌 + 우 + 동체 합성)[kg]');
Gs = struct('t', (0:9)', 'N', 10, 'keys', {{'fuel_l', 'fuel_r', 'fuel'}}, 'v', struct('fuel_l', 10 * ones(10, 1), 'fuel_r', 11 * ones(10, 1), 'fuel', 21 * ones(10, 1)), ...
  'unit', struct('fuel_l', 'kg', 'fuel_r', 'kg', 'fuel', 'kg'), 'head', struct('fuel_l', '연료량 좌측[kg]', 'fuel_r', '연료량 우측[kg]', 'fuel', '총 연료량 (좌 + 우 합성)[kg]'));
Gs = gridfuel(Gs, struct());
check('0.90.6 HTML 이 합성한 총 연료량은 동체 탱크로 옮기지 않음 (좌 + 우 = 21)', [Gs.fuelMoved, isfield(Gs.v, 'fuel_c'), Gs.v.fuel(1)], [0 0 21], 0);
% --- 0.90.7: 연료 탱크 규칙 한 곳 (private/fueltanks.m = HTML params.js fuelTanksOn) — 32가지 조합
KS = {'fuel_l', 'fuel_c', 'fuel_r', 'fuel', 'deice'}; bd7 = {};
for m = 0:31
  on = KS(bitand(m, 2 .^ (0:4)) > 0); hz = @(k) any(strcmp(on, k)); F = fueltanks(on);
  tk = {'fuel_l', 'fuel_c', 'fuel_r'}; tk = tk(cellfun(hz, tk)); ga = tk; if isempty(ga) && hz('fuel'), ga = {'fuel'}; end
  wt = ga; if hz('deice'), wt{end + 1} = 'deice'; end
  ok = F.fusFromFuel == (hz('fuel') && ~hz('fuel_c') && (hz('fuel_l') || hz('fuel_r'))) && isequal(F.tanks, tk) && isequal(F.gauge, ga) && F.synth == (numel(tk) >= 2) && isequal(F.weight, wt);
  if ~ok, bd7{end + 1} = strjoin(on, '+'); end %#ok<AGROW>
end
same('0.90.7 연료 탱크 규칙: 32가지 조합 (동체로 옮김 · 게이지 · 합성 · 중량 항목)', strjoin(bd7, ','), '');
F7 = fueltanks({'deice', 'fuel_r', 'fuel_c', 'fuel_l'}); F8 = fueltanks({'fuel', 'deice'}, 'FUS TANK QTY'); F9 = fueltanks({'fuel', 'fuel_l'}, '', true);
same('0.90.7 중량 항목 이름 · 합 차례', [strjoin(F7.names, ' + ') ' / ' strjoin(F7.sum, ',')], '연료 좌 + 연료 동체 + 연료 우 + 제빙액 / fuel_l,fuel_r,fuel_c');
check('0.90.7 이름에 FUS 인 전체 열 → 동체, 합성한 총 연료량은 그대로', [F8.fusFromFuel, F9.fusFromFuel], [1 0], 0);
% --- 0.90.8: HTML fuelTanksOn 결과(examples/fueltanks_rule.json, make_fueltanks.js)와 한 줄씩 직접 대조 · 합계 열
Jf = jsondecode(fta_readtext(fullfile(ex, 'fueltanks_rule.json'))); Cf = Jf.cases; c2s = @(x) strjoin(reshape(cellstr(x), 1, []), ','); bd8 = {};
for q = 1:numel(Cf)
  cq = Cf(q); hv = {}; if iscell(cq.has) || ischar(cq.has), hv = reshape(cellstr(cq.has), 1, []); end
  F = fueltanks(hv, cq.name, cq.synth); ok = F.fusFromFuel == cq.fusFromFuel && F.fuelTotal == cq.fuelTotal && F.synth == cq.isSynth;
  for f = {'tanks', 'gauge', 'sum', 'weight', 'names'}
    w = cq.(f{1}); if isempty(w), w = ''; else, w = c2s(w); end
    g = F.(f{1}); if isempty(g), g = ''; else, g = c2s(g); end
    ok = ok && strcmp(g, w);
  end
  if ~ok, bd8{end + 1} = sprintf('%s/%s', c2s([hv {'-'}]), cq.name); end %#ok<AGROW>
end
same(sprintf('0.90.8 연료 탱크 규칙 HTML ↔ MATLAB 직접 대조 %d 경우 (탱크 조합 32 × 열 이름 · 합성)', numel(Cf)), strjoin(bd8, ' ; '), '');
% --- 0.90.9: 이름표 글 풀이 한 곳 (private/enumtable.m, HTML core.js enumTable 과 같은 결과)
Et = enumtable('0x58 자동이륙; 01 = 수동; 3: <b>시험</b>; 3 중복'); es = arrayfun(@(e) sprintf('%s=%s', strjoin(arrayfun(@num2str, e.keys, 'UniformOutput', false), '/'), e.name), Et, 'UniformOutput', false);
same('0.90.9 이름표 풀이 enumtable (16진 · 2진 · 태그 문자 · 중복 키)', strjoin(es, ' ; '), '88/58=자동이륙 ; 1/1=수동 ; 3=b시험/b ; 3=중복');
same('0.90.9 enumname 이 enumtable 을 씀 (같은 키는 앞의 것)', enumname(struct('cfg', struct('modeTable', '3: 시험; 3 중복')), 'mode', 3), '시험');
Gt = struct('t', (0:9)', 'N', 10, 'keys', {{'fuel_l', 'fuel_r', 'fuel'}}, 'v', struct('fuel_l', 10 * ones(10, 1), 'fuel_r', 11 * ones(10, 1), 'fuel', 21 * ones(10, 1)), ...
  'unit', struct('fuel_l', 'kg', 'fuel_r', 'kg', 'fuel', 'kg'), 'head', struct('fuel_l', '연료량 좌측[kg]', 'fuel_r', '연료량 우측[kg]', 'fuel', 'TOTAL FUEL QTY[kg]'));
Gt = gridfuel(Gt, struct('results', struct('signals', struct('fuel', struct('column', 'TOTAL FUEL QTY [kg]')))));
check('0.90.8 전체 합계 열(TOTAL FUEL QTY)은 동체로 옮기지 않음 · 총 연료량 = 좌 + 우 (두 번 더하지 않음)', [Gt.fuelMoved, isfield(Gt.v, 'fuel_c'), Gt.v.fuel(1)], [0 0 21], 0);
end
