function [W, D] = fta_weight(D, varargin)
%FTA_WEIGHT  이착륙마다 총 중량과 중량 판정 (0.91.1). MATLAB 에서 임무장비 1~4 를 넣어 다시 계산할 수 있음.
%
%   W = fta_weight(D)                              D = fta_read · fta_receive · fta_paste 결과 (또는 기록 파일 이름)
%   [W, D] = fta_weight(D, 'Payload', [p1 p2 p3 p4])   임무장비 1~4 (kg, 비행마다 정한 값, 0 = 없음)를 넣어 계산하고
%                                                   D 에 저장 (D.cfg.acPay1~4 · D.record.criteria.aircraft.payload).
%                                                   돌려받은 D 를 fta_usar · fta_perf · fta_app 에 넘기면 같은 임무장비를 씀
%   W = fta_weight(D, 'Quiet', true)               표를 화면에 쓰지 않음
%
%   총 중량 = 기준중량 + 임무장비 1~4 + 연료 좌 · 우 · 동체 + 제빙액 (HTML verdict.js acWeightAtOn 과 같은 식)
%     기준중량 · 최대이륙중량 · 설계착륙중량 : 기록의 기체 제원 (HTML 1번 탭에서 넣은 값)
%     임무장비 : 'Payload' 로 넣은 값 → 없으면 기록의 기체 제원 payload → 설정 acPay1~4 → 0
%     연료 · 제빙액 : 기록의 이륙 시작 · 접지 시각 값 (results.*.speeds.weight.parts, HTML 이 자료에서 읽은 값)
%   판정: 이륙 ≤ 최대이륙중량(USAR 25) 적합 · 넘으면 부적합, 착륙 ≤ 설계착륙중량(USAR 473(b)) 적합 · 넘으면 주의,
%         기준중량 · 한계가 없거나 연료 값이 없으면 기준 없음.
%
%   W(i)  ev ('이륙 #1' · '착륙 #1') · type ('to' · 'ld') · t (초) · baseWeight · payload (1×4) · payloadSum ·
%         parts (struct: fuel_l · fuel_r · fuel_c · deice …) · fluids · w · lim · verdict
%
%   예: [W, D] = fta_weight(fta_read('FT-012_record.json'), 'Payload', [120 0 35 0]);
p = struct('Payload', [], 'Quiet', false);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if ischar(D), D = fta_read(D); end
if ~isfield(D, 'record') && isfield(D, 'results'), D = struct('record', D, 'cfg', struct()); end      % 기록 struct 를 바로 넘긴 경우
if ~isfield(D, 'cfg') || ~isstruct(D.cfg), D.cfg = struct(); end
R = D.record; ac = struct(); if isfield(R, 'criteria') && isfield(R.criteria, 'aircraft'), ac = R.criteria.aircraft; end

if ~isempty(p.Payload)
  pv = double(p.Payload(:)');
  if numel(pv) ~= 4, error('fta:weight', '임무장비는 4개 값으로 넣으세요 (예: [120 0 35 0], 없는 장비는 0). 지금 %d개', numel(pv)); end
  pv(~isfinite(pv) | pv < 0) = 0;
  for q = 1:4, D.cfg.(sprintf('acPay%d', q)) = pv(q); end
  if ~isfield(D.record, 'criteria'), D.record.criteria = struct(); end
  D.record.criteria.aircraft = setf(ac, 'payload', pv(:)); ac = D.record.criteria.aircraft;
end
pay = payloadOf(ac, D.cfg);
base = num(getf(ac, 'baseWeight')); mtow = num(getf(ac, 'mtow')); mlw = num(getf(ac, 'mlw'));

W = struct('ev', {}, 'type', {}, 't', {}, 'baseWeight', {}, 'payload', {}, 'payloadSum', {}, 'parts', {}, 'fluids', {}, 'w', {}, 'lim', {}, 'verdict', {});
res = getf(R, 'results');
for ty = {'to', 'ld'}
  to = strcmp(ty{1}, 'to'); L = cells(getf(res, iff(to, 'takeoffs', 'landings')));
  for i = 1:numel(L)
    e = L{i}; sp = getf(e, 'speeds'); X = getf(sp, 'weight'); parts = getf(X, 'parts');
    if isstruct(parts), pv = cellfun(@num, struct2cell(parts)); else, parts = struct(); pv = []; end
    fl = NaN; if ~isempty(pv) && all(isfinite(pv)), fl = sum(pv); end
    pe = pay; for q = 1:4, if isfield(parts, sprintf('pay%d', q)), pe(q) = 0; end, end      % 0.92.0 자료 열이 있는 칸은 자료 값 (parts) 만, 설정 값은 빼기
    w = NaN; if base > 0 && isfinite(fl), w = base + sum(pe) + fl; end
    lim = iff(to, mtow, mlw);
    if ~isfinite(w) || ~(lim > 0), v = '기준 없음'; elseif w <= lim, v = '적합'; else, v = iff(to, '부적합', '주의'); end
    k = num(getf(e, 'k')); if ~isfinite(k), k = i; end
    W(end + 1) = struct('ev', sprintf('%s #%d', iff(to, '이륙', '착륙'), k), 'type', ty{1}, 't', num(getf(X, 't')), 'baseWeight', base, ...
      'payload', pe, 'payloadSum', sum(pe), 'parts', parts, 'fluids', fl, 'w', w, 'lim', lim, 'verdict', v); %#ok<AGROW>
  end
end
if ~p.Quiet
  fprintf('총 중량 = 기준중량 %s + 임무장비 1~4 (%s) + 연료 · 제빙액\n', fnum(base), strjoin(arrayfun(@(x) fnum(x), pay, 'UniformOutput', false), ' · '));
  for i = 1:numel(W)
    fprintf('  %-8s 총 %9s kg  (연료 · 제빙액 %s)  기준 %s  %s\n', W(i).ev, fnum(W(i).w), fnum(W(i).fluids), fnum(W(i).lim), W(i).verdict);
  end
end
end

function pay = payloadOf(ac, c)
pay = zeros(1, 4); x = getf(ac, 'payload');
if isnumeric(x) && numel(x) == 4, pay = double(x(:)');
else, for q = 1:4, pay(q) = num(getf(c, sprintf('acPay%d', q))); end
end
pay(~isfinite(pay) | pay < 0) = 0;
end
function s = fnum(v), if isfinite(v), s = sprintf('%.1f', v); else, s = '-'; end, end
function s = setf(s, f, v), if ~isstruct(s), s = struct(); end, s.(f) = v; end
function c = cells(x)
if isempty(x), c = {}; elseif iscell(x), c = x(:)'; else, c = num2cell(x(:)'); end
end
function v = getf(s, f)
if isstruct(s) && isfield(s, f), v = s.(f); else, v = []; end
end
function v = num(x)
if isempty(x) || ~isnumeric(x), v = NaN; else, v = double(x(1)); end
end
