function P = fta_plan(D, varargin)
%FTA_PLAN  시험 계획 대비 실적 (계획 시험점마다 완료 · 부족 · 미실시) 을 공통 시간축 자료로 다시 계산 (v0.79).
%
%   P = fta_plan(D)                       계획 = 기록 설정 testPlan (HTML 도구 탭 '시험 계획 · 비행 범위' 에 넣은 CSV 글)
%   P = fta_plan(D, 'Plan', 'plan.csv')   계획 CSV 파일 (또는 CSV 글 그대로)
%
%   HTML plan.js 와 같은 정의 (계산 규칙의 정본은 HTML):
%     계획 CSV  첫 줄 = 머리. 시험점(id) · 고도(m) · 속도(km/h) · 시간(s) · 고도허용(m) · 속도허용(km/h) · 조종방식
%               (시간 · 허용이 비면 설정 planMinDur · planAltTol · planSpdTol, 조종방식이 비면 무관). # 줄은 설명
%     실적      공중에서 |고도 − 계획| ≤ 고도허용 · |속도 − 계획| ≤ 속도허용 (조종방식이 있으면 그 값) 인 칸이
%               이어진 가장 긴 구간 ≥ 시간 → '완료', 짧음 → '부족', 없음 → '미실시'
%               가장 가까이 간 칸: max(|Δ고도|/고도허용, |Δ속도|/속도허용) 가 가장 작은 칸 (k = 1 이하면 상자 안)
%     고도 = alt_msl → 없으면 alt_wgs.  속도 = 설정 planSpd (auto = eas → cas → tas).  공중 = 구간 열이 이륙 상승 · 비행 · 최종 접근
%
%   P.hSig · P.vSig · P.done · P.short · P.none · P.errs
%   P.rows    id · alt · spd · altTol · spdTol · dur · mode · status · t0 · t1 · best · altMean · spdMean · total · nearT · nearK
%   P.H · P.V · P.air   칸마다 고도 · 속도 · 공중 (비행 범위 그림 fta_plot_plan 이 씀)
%   계획이 없으면 P = [].
p = struct('Plan', '');
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
P = [];
if ~isstruct(D.grid) || isempty(D.grid), return; end
G = D.grid; c = D.cfg; N = G.N; dt = G.dt;
txt = p.Plan;
if isempty(txt), txt = cfgv(c, 'testPlan'); elseif exist(txt, 'file') == 2, txt = fta_readtext(txt); end
[pts, errs] = planparse(txt);
if isempty(pts) && isempty(errs), return; end
tg = G.t(1) + (0:N - 1)' * dt;
hS = ''; if isfield(G.v, 'alt_msl'), hS = 'alt_msl'; elseif isfield(G.v, 'alt_wgs'), hS = 'alt_wgs'; end
want = {'eas', 'cas', 'tas'}; ps = cfgv(c, 'planSpd'); if ~isempty(ps) && ~strcmp(ps, 'auto'), want = {ps}; end
vS = ''; for q = 1:numel(want), if isfield(G.v, want{q}), vS = want{q}; break; end, end
air = true(N, 1);
if isfield(G, 'phase') && numel(G.phase) == N, air = ismember(G.phase(:), {'to_air', 'air', 'appr'}); end
H = NaN(N, 1); V = NaN(N, 1);
if ~isempty(hS), H = double(G.v.(hS)(:)); end
if ~isempty(vS), V = double(G.v.(vS)(:)); end
M = []; if isfield(G.v, 'mode'), M = double(G.v.mode(:)); end
tH0 = cfgv(c, 'planAltTol'); tV0 = cfgv(c, 'planSpdTol'); d0 = cfgv(c, 'planMinDur');

P = struct('hSig', hS, 'vSig', vS, 'errs', {errs}, 'H', H, 'V', V, 'air', air);
R = struct('id', {}, 'alt', {}, 'spd', {}, 'altTol', {}, 'spdTol', {}, 'dur', {}, 'mode', {}, 'status', {}, 't0', {}, 't1', {}, ...
  'best', {}, 'altMean', {}, 'spdMean', {}, 'total', {}, 'nearT', {}, 'nearK', {});
for j = 1:numel(pts)
  t = pts(j);
  tH = iff(isfinite(t.altTol), t.altTol, tH0); tV = iff(isfinite(t.spdTol), t.spdTol, tV0); need = iff(isfinite(t.dur), t.dur, d0);
  r = struct('id', t.id, 'alt', t.alt, 'spd', t.spd, 'altTol', tH, 'spdTol', tV, 'dur', need, 'mode', t.mode, 'status', '미실시', ...
    't0', NaN, 't1', NaN, 'best', 0, 'altMean', NaN, 'spdMean', NaN, 'total', 0, 'nearT', NaN, 'nearK', NaN);
  if isempty(hS) || isempty(vS)
    r.status = '신호 없음';
  else
    okM = true(N, 1); if isfinite(t.mode), okM = ~isempty(M) & M == t.mode; if isempty(M), okM = false(N, 1); end, end
    can = air & isfinite(H) & isfinite(V) & okM;
    k = max(abs(H - t.alt) / max(tH, 1e-9), abs(V - t.spd) / max(tV, 1e-9)); k(~can) = Inf;
    [kn, iN] = min(k); if isfinite(kn), r.nearT = tg(iN); r.nearK = kn; end
    in = can & abs(H - t.alt) <= tH & abs(V - t.spd) <= tV;
    d = diff([0; in; 0]); s0 = find(d == 1); s1 = find(d == -1) - 1;
    if ~isempty(s0)
      L = (s1 - s0 + 1) * dt; r.total = sum(L);
      [~, b] = max(L - 1e-9 * (1:numel(L))');           % 같은 길이면 앞 구간 (HTML 과 같음)
      w = s0(b):s1(b);
      r.best = L(b); r.t0 = tg(s0(b)); r.t1 = tg(s1(b)) + dt; r.altMean = mean(H(w)); r.spdMean = mean(V(w));
      r.status = iff(r.best >= need - 1e-9, '완료', '부족');
    end
  end
  R(end + 1) = r; %#ok<AGROW>
end
P.rows = R;
st = {R.status};
P.done = sum(strcmp(st, '완료')); P.short = sum(strcmp(st, '부족')); P.none = sum(strcmp(st, '미실시') | strcmp(st, '신호 없음'));
end

function [pts, errs] = planparse(text)
% HTML plan.js planParse 와 같은 규칙
pts = struct('id', {}, 'alt', {}, 'spd', {}, 'dur', {}, 'altTol', {}, 'spdTol', {}, 'mode', {}); errs = {};
if ~ischar(text) || isempty(strtrim(text)), return; end
bom = char([239 187 191]); if strncmp(text, bom, 3), text = text(4:end); end
if ~isempty(text) && double(text(1)) == 65279, text = text(2:end); end
L = regexp(text, '\r?\n', 'split'); L = strtrim(L); L = L(~cellfun('isempty', L) & ~strncmp(L, '#', 1));
if isempty(L), return; end
sp = @(s) strtrim(regexp(s, '[,\t;]', 'split'));
head = sp(L{1});
RX = {'altTol', '(고도|alt).*(허용|tol|±)|^(dh|tol_?alt|alt_?tol)$';
      'spdTol', '(속도|spd|speed).*(허용|tol|±)|^(dv|tol_?spd|spd_?tol)$';
      'id', '^(id|no|tp|point|시험점|번호|이름|name)';
      'alt', '고도|^alt|^h(_|$)|height';
      'spd', '속도|^spd|speed|^eas|^cas|^tas|^v(_|$)';
      'dur', '시간|^dur|^hold|^time|^t(_|$)';
      'mode', '조종|^mode'};
col = struct();
for jj = 1:numel(head)
  for q = 1:size(RX, 1)
    if ~isfield(col, RX{q, 1}) && ~isempty(regexpi(head{jj}, RX{q, 2}, 'once')), col.(RX{q, 1}) = jj; break; end
  end
end
if ~isfield(col, 'alt') || ~isfield(col, 'spd')
  errs{end + 1} = '머리 줄에 고도 · 속도 칸이 없습니다 (예: 시험점,고도,속도,시간,고도허용,속도허용,조종방식)'; return;
end
for r = 2:numel(L)
  if numel(pts) >= 500, break; end
  cc = sp(L{r});
  t = struct('id', '', 'alt', at(cc, col, 'alt'), 'spd', at(cc, col, 'spd'), 'dur', at(cc, col, 'dur'), ...
    'altTol', at(cc, col, 'altTol'), 'spdTol', at(cc, col, 'spdTol'), 'mode', at(cc, col, 'mode'));
  if isfield(col, 'id') && col.id <= numel(cc), t.id = regexprep(cc{col.id}, '[<>&"]', ''); end
  if isempty(t.id), t.id = sprintf('P%d', numel(pts) + 1); end
  if ~isfinite(t.alt) || ~isfinite(t.spd), errs{end + 1} = sprintf('%d번째 줄: 고도 · 속도가 숫자가 아님', r); continue; end %#ok<AGROW>
  pts(end + 1) = t; %#ok<AGROW>
end
end

function v = at(cc, col, k)
v = NaN;
if isfield(col, k) && col.(k) <= numel(cc) && ~isempty(cc{col.(k)}), x = str2double(cc{col.(k)}); if isfinite(x), v = x; end, end
end
