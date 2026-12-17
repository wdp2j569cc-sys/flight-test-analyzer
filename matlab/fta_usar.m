function [same, T, L] = fta_usar(rec, quiet)
%FTA_USAR  분석 기록의 Part 2 (USAR) 판정을 MATLAB 으로 다시 계산해 HTML 판정과 맞는지 확인.
%
%   [same, T, L] = fta_usar(rec)        rec = 분석 기록 파일 이름, 또는 fta_read 결과 D, 또는 D.record
%   [same, T, L] = fta_usar(rec, true)  화면 출력 안 함
%     same  모두 같으면 true (USAR 기준 세트가 아니면 true, T 는 비어 있음)
%     T     줄마다 {구분, 항목, 측정값, 기준, HTML 판정, 다시 계산, 같음}
%     L     기준 속도 (fta_usar_limits)
%   다시 계산하는 것: USAR 51(a) VR, 51(b) V15m, 73 VREF, 75(a) 접근 속도, 233(a) 측풍 실증, 473(d) 접지 강하율,
%   중량(v0.39: 기준중량 + 임무장비 1~4 (0.91.0, criteria.aircraft.payload) + 연료 좌·중앙·우 + 제빙액 ≤ 최대이륙중량 · 설계착륙중량, 착륙 초과는 '주의').
%   하한 판정은 측정값만 비교(대기속도 불확도 없음), 강하율은 fta_verdict_upper 와 같은 규칙(불확도 고려 · 주의 기준).
if nargin < 2, quiet = false; end
if ischar(rec), rec = jsondecode(fta_readtext(rec)); end
if isfield(rec, 'record'), rec = rec.record; end
T = cell(0, 7); same = true; L = struct();
if ~isfield(rec, 'criteria') || ~strcmp(rec.criteria.set, 'USAR')
  if ~quiet, disp('기준 세트가 USAR 가 아니라 확인할 것 없음'); end
  return;
end
C = rec.criteria; L = fta_usar_limits(C.aircraft);
V = rec.verdict; if isstruct(V), V = num2cell(V); end
for k = {'vr', 'v15', 'vref', 'xw'}
  got = num(C.limits.(k{1}));
  add('기준 속도', k{1}, got, L.(k{1}), '같음', iff(isequaln(got, L.(k{1})), '같음', '다름'));
end
vref = num(C.aircraft.VREF);
for r = find_(V, '기체 제원', 'VREF')
  e = '기준 없음'; if vref > 0 && isfinite(L.vref), e = iff(vref >= L.vref, '적합', '부적합'); end
  add('기체 제원', 'USAR 73 VREF', vref, L.vref, r.verdict, e);
end
TO = cells(rec.results.takeoffs); LD = cells(rec.results.landings);
for i = 1:numel(TO)
  e = TO{i}; ev = sprintf('이륙 #%d', e.k); sp = e.speeds;
  vr = num(getf(sp, 'vr'));
  for r = find_(V, ev, 'VR'), if isfinite(vr), add(ev, 'USAR 51(a) VR', vr, L.vr, r.verdict, lower_(vr, L.vr)); end, end
  v15 = num(getf(sp, 'v15'));
  for r = find_(V, ev, 'V15m'), add(ev, 'USAR 51(b) V15m', v15, L.v15, r.verdict, lower_(v15, L.v15)); end
  xw_(ev, e);
end
for i = 1:numel(LD)
  e = LD{i}; ev = sprintf('착륙 #%d', e.k); sp = e.speeds;
  va = num(getf(sp, 'vapp'));
  for r = find_(V, ev, '접근 속도'), add(ev, 'USAR 75(a) 접근 속도', va, iff(vref > 0, vref, NaN), r.verdict, lower_(va, iff(vref > 0, vref, NaN))); end
  s = num(e.sink); u = num(getf(e, 'sinkU'));
  for r = find_(V, ev, '강하율')
    x = fta_verdict_upper(s, u, num(C.sinkLimit), C.rule);
    if strcmp(x, '적합') && isfinite(s) && num(C.sinkCaution) > 0 && s > num(C.sinkCaution), x = '주의'; end
    add(ev, 'USAR 473(d) 강하율', s, num(C.sinkLimit), r.verdict, x);
  end
  xw_(ev, e);
end
ac = C.aircraft; bw = num(getf(ac, 'baseWeight'));
pyv = getf(ac, 'payload'); if ~isnumeric(pyv) || isempty(pyv), pyv = []; end; pyv = double(pyv(:)'); pyv(~isfinite(pyv) | pyv < 0) = 0;      % 0.91.0 임무장비 1~4 (옛 기록 = 0)
AL = [TO LD];
for i = 1:numel(AL)
  e = AL{i}; to = isfield(e, 'liftoff'); ev = sprintf('%s #%d', iff(to, '이륙', '착륙'), e.k);
  W = getf(e.speeds, 'weight'); p = getf(W, 'parts'); w = NaN;
  py = sum(pyv(~ismember(1:numel(pyv), payData(p))));      % 0.92.0 자료 열 pay{i} 가 있는 칸은 설정 값 빼기 (자료 값은 parts 에 있음)
  if isstruct(p), pv = cellfun(@num, struct2cell(p)); if bw > 0 && ~isempty(pv) && all(isfinite(pv)), w = bw + py + sum(pv); end, end
  lim = num(getf(ac, iff(to, 'mtow', 'mlw')));
  if ~isfinite(w) || ~(lim > 0), x = '기준 없음'; elseif w <= lim, x = '적합'; else, x = iff(to, '부적합', '주의'); end
  for r = find_(V, ev, iff(to, '이륙 중량', '착륙 중량')), add(ev, iff(to, 'USAR 25 이륙 중량', 'USAR 473(b) 착륙 중량'), w, lim, r.verdict, x); end
end
same = all(strcmp(T(:, 5), T(:, 6)));
if ~quiet
  for i = 1:size(T, 1)
    fprintf('%s %-10s %-22s %8.2f  기준 %7.2f  HTML %-6s 다시 %-6s\n', iff(strcmp(T{i, 5}, T{i, 6}), '  ', '✗ '), T{i, 1}, T{i, 2}, T{i, 3}, T{i, 4}, T{i, 5}, T{i, 6});
  end
  fprintf('USAR 판정 %d개 다시 계산: %s\n', size(T, 1), iff(same, '모두 같음', '다른 것 있음'));
end

  function add(ev, item, v, lim, a, b)
    T(end + 1, :) = {ev, item, v, lim, a, b, strcmp(a, b)};
  end
  function xw_(ev, e)
    xk = num(getf(e.speeds, 'xwind'));
    for r = find_(V, ev, '측풍 실증')
      add(ev, 'USAR 233(a) 측풍', xk, L.xw, r.verdict, iff(isfinite(xk) && isfinite(L.xw) && xk >= L.xw, '적합', '기준 없음'));
    end
  end
end

function out = find_(V, ev, key)
out = struct('verdict', {});
for i = 1:numel(V)
  r = V{i};
  if strcmp(r.ev, ev) && ~isempty(strfind(r.item, key)), out(end + 1).verdict = r.verdict; end %#ok<STREMP,AGROW>
end
end
function st = lower_(v, lim)
if ~isfinite(v) || ~(lim > 0), st = '기준 없음'; elseif v >= lim, st = '적합'; else, st = '부적합'; end
end
function c = cells(x)
if isempty(x), c = {}; elseif iscell(x), c = x(:)'; else, c = num2cell(x(:)'); end
end
function v = getf(s, f)
if isstruct(s) && isfield(s, f), v = s.(f); else, v = []; end
end
function v = num(x)
if isempty(x) || ~isnumeric(x), v = NaN; else, v = double(x); end
end
function q = payData(p)
% 0.92.0 중량 항목(parts)에 있는 임무장비 자료 열 번호 (pay1~4)
q = []; if ~isstruct(p), return; end
for i = 1:4, if isfield(p, sprintf('pay%d', i)), q(end + 1) = i; end, end %#ok<AGROW>
end
