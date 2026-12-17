function R = fta_cmdresp(D)
%FTA_CMDRESP  명령 추종 오차 · 조종방식 전환 과도응답을 공통 시간축 자료로 다시 계산 (0.94.1).
%
%   R = fta_cmdresp(D)          D = fta_read(기록, 공통시간축CSV) 또는 fta_receive
%
%   HTML cmdresp.js 와 같은 정의 (계산 규칙의 정본은 HTML):
%     오차 = 응답 − 명령. 명령 → 응답: 고도 cmd_alt → alt_msl · alt_wgs, 속도 cmd_spd → cas · eas · tas · gs (앞에 있는 것),
%       수직속도 · 방위 · 피치 · 롤 · 스로틀 · 승강타 · 도움날개 · 방향타. 방위는 ±180° 로 감음 (−180 → 180).
%     통계는 공중 칸만 (구간 phase 가 이륙 상승 · 비행 · 최종 접근, 구간 열이 없으면 모든 칸):
%       n · rms · max (|오차| 최대) · inPct (허용 오차 안 %, 허용 0 이면 NaN). 허용 오차 = 설정 cmdTol*
%     조종방식 전환: mode 값이 같은 구간 (빈 값은 끊음) 중 mtMin 초보다 짧은 것은 버림 (마지막 구간은 남김),
%       값이 바뀐 구간 시작마다 전환. 창 = 전환 칸 ~ mtWin 초 뒤 (다음 전환 앞 칸 · 자료 끝에서 끊음).
%       기준 = 전환 직전 2초 평균 (방위는 전환 칸 값 기준 감은 차이 평균). d* = 창 안에서 |기준과의 차|가 가장 큰 값 (부호 있음, 같으면 앞 칸).
%       정착 = 창 끝 3초 평균에서 피치 ±1° · 롤 ±2° 밖이던 마지막 칸까지 (칸 수 × dt, 창이 6초보다 짧으면 NaN),
%       ok* = 창 끝 3초 안에서는 밖인 칸이 없음. 판정 = mtNz · mtPitch · mtRoll (0 = 기준 없음) 안이면 적합, 하나라도 넘으면 부적합.
%
%   R.errors     key · cmd · act · unit · tol · n · rms · max · inPct · e (오차 칸 열)
%   R.t          공통 시간축 절대 초 (그림 fta_plot_cmdresp)
%   R.modeTrans  win · min · spdSignal · altSignal · rows (t0 절대 초 · from · to · air · dur · cut ·
%                dNz · dPitch · dRoll · dAlt · dSpd · dHdg · setPitch · setRoll · okPitch · okRoll · verdict)
%                조종방식 열이 없으면 []
%   명령 짝도 조종방식 열도 없으면 R = [].
%
%   HTML 기록 results.cmdresp 와 맞춰 보려면 fta_compare(D, fta_recompute(D)) — 명령 추종 줄이 같이 나옴.
R = [];
if ~isstruct(D.grid) || isempty(D.grid), return; end
G = D.grid; c = D.cfg; N = G.N; dt = G.dt; V = G.v;
air = true(N, 1);
if isfield(G, 'phase') && numel(G.phase) == N, air = ismember(G.phase(:), {'to_air', 'air', 'appr'}); end
pairs = {'cmd_alt', {'alt_msl', 'alt_wgs'}, 'cmdTolAlt'; 'cmd_spd', {'cas', 'eas', 'tas', 'gs'}, 'cmdTolSpd'; 'cmd_vs', {'vs'}, 'cmdTolVs'; 'cmd_hdg', {'hdg'}, 'cmdTolHdg';
  'cmd_pitch', {'pitch'}, 'cmdTolAtt'; 'cmd_roll', {'roll'}, 'cmdTolAtt'; 'cmd_thr', {'thr'}, 'cmdTolThr'; 'cmd_elev', {'elev'}, 'cmdTolSurf';
  'cmd_ail', {'ail'}, 'cmdTolSurf'; 'cmd_rud', {'rud'}, 'cmdTolSurf'};
E = struct('key', {}, 'cmd', {}, 'act', {}, 'unit', {}, 'tol', {}, 'n', {}, 'rms', {}, 'max', {}, 'inPct', {}, 'e', {});
for q = 1:size(pairs, 1)
  cm = pairs{q, 1}; if ~isfield(V, cm), continue; end
  k = find(cellfun(@(a) isfield(V, a), pairs{q, 2}), 1); if isempty(k), continue; end
  act = pairs{q, 2}{k}; e = double(V.(act)(:)) - double(V.(cm)(:));
  if strcmp(act, 'hdg'), e = wrap180(e); end
  tol = cfgv(c, pairs{q, 3}); if ~(isfinite(tol) && tol > 0), tol = 0; end
  x = e(air & isfinite(e)); n = numel(x);
  if n, rms = sqrt(mean(x .^ 2)); mx = max(abs(x)); else, rms = NaN; mx = NaN; end
  if n && tol > 0, inp = 100 * sum(abs(x) <= tol) / n; else, inp = NaN; end
  E(end + 1) = struct('key', ['e:' cm(5:end)], 'cmd', cm, 'act', act, 'unit', unitOf(D, act), 'tol', tol, 'n', n, 'rms', rms, 'max', mx, 'inPct', inp, 'e', e); %#ok<AGROW>
end
hasMode = isfield(V, 'mode');
if isempty(E) && ~hasMode, return; end
R = struct('errors', E, 'modeTrans', [], 't', G.t(1) + (0:N - 1)' * dt);
if ~hasMode, return; end
R.modeTrans = modeTrans(G, c, N, dt, V, air);
end

function M = modeTrans(G, c, N, dt, V, air)
win = cfgv(c, 'mtWin'); if ~(win > 0), win = 30; end
mn = max(0, cfgv(c, 'mtMin'));
tg = G.t(1) + (0:N - 1)' * dt;
m = double(V.mode(:));
% 같은 값이 이어진 구간 (빈 값은 끊음)
segs = zeros(0, 3); s0 = 0;
for i = 1:N + 1
  if i <= N, v = m(i); else, v = NaN; end
  if s0 > 0 && ~(v == m(s0)), segs(end + 1, :) = [m(s0) s0 i - 1]; s0 = 0; end %#ok<AGROW>
  if s0 == 0 && isfinite(v), s0 = i; end
end
ns = size(segs, 1);
keep = segs((segs(:, 3) - segs(:, 2) + 1) * dt >= mn | (1:ns)' == ns, :);
tr = zeros(0, 3);
for k = 2:size(keep, 1), if keep(k, 1) ~= keep(k - 1, 1), tr(end + 1, :) = [keep(k - 1, 1) keep(k, 1) keep(k, 2)]; end, end %#ok<AGROW>
spdK = firstOf(V, {'cas', 'eas', 'tas', 'gs'}); altK = firstOf(V, {'alt_msl', 'alt_wgs'});
ch = {'nz', 'nz'; 'pitch', 'pitch'; 'roll', 'roll'; 'alt', altK; 'spd', spdK; 'hdg', 'hdg'};
ch = ch(cellfun(@(k) ~isempty(k) && isfield(V, k), ch(:, 2)), :);
lim = struct('nz', cfgv(c, 'mtNz'), 'pitch', cfgv(c, 'mtPitch'), 'roll', cfgv(c, 'mtRoll'));
band = struct('pitch', 1, 'roll', 2);
nW = max(1, floor(win / dt + 0.5)); nPre = max(1, floor(2 / dt + 0.5)); nEnd = max(1, floor(3 / dt + 0.5));
nm = {'Nz', 'Pitch', 'Roll', 'Alt', 'Spd', 'Hdg'}; key = {'nz', 'pitch', 'roll', 'alt', 'spd', 'hdg'};
rows = struct('t0', {}, 'from', {}, 'to', {}, 'air', {}, 'dur', {}, 'cut', {}, 'dNz', {}, 'dPitch', {}, 'dRoll', {}, 'dAlt', {}, 'dSpd', {}, 'dHdg', {}, ...
  'setPitch', {}, 'setRoll', {}, 'okPitch', {}, 'okRoll', {}, 'verdict', {});
for k = 1:size(tr, 1)
  i0 = tr(k, 3); i1 = min([N, i0 + nW]);
  if k < size(tr, 1), i1 = min(i1, tr(k + 1, 3) - 1); end
  r = struct('t0', tg(i0), 'from', tr(k, 1), 'to', tr(k, 2), 'air', air(i0), 'dur', (i1 - i0 + 1) * dt, 'cut', i1 < i0 + nW && i1 < N, ...
    'dNz', NaN, 'dPitch', NaN, 'dRoll', NaN, 'dAlt', NaN, 'dSpd', NaN, 'dHdg', NaN, 'setPitch', NaN, 'setRoll', NaN, 'okPitch', NaN, 'okRoll', NaN, 'verdict', '');
  if ~(isfield(G, 'phase') && numel(G.phase) == N), r.air = NaN; end
  for q = 1:size(ch, 1)
    a = double(V.(ch{q, 2})(:)); hd = strcmp(ch{q, 1}, 'hdg'); w = (i0:i1)';
    p = a(max(1, i0 - nPre):i0 - 1);
    if hd, ref0 = a(i0); p = wrap180(p - ref0); else, ref0 = 0; end
    p = p(isfinite(p));
    if isempty(p), if hd, pre = 0; else, pre = a(i0); end, else, pre = mean(p); end
    if hd, d = wrap180(a(w) - ref0 - pre); else, d = a(w) - pre; end
    mx = NaN; for j = 1:numel(d), if isfinite(d(j)) && ~(abs(d(j)) <= abs(mx)), mx = d(j); end, end
    r.(['d' nm{strcmp(key, ch{q, 1})}]) = mx;
  end
  for s = {'pitch', 'roll'}
    n = s{1}; N2 = [upper(n(1)) n(2:end)];
    if ~isfield(V, n) || i1 - i0 + 1 < 2 * nEnd, continue; end
    a = double(V.(n)(:)); e = a(i1 - nEnd + 1:i1); e = e(isfinite(e));
    if isempty(e), en = NaN; else, en = mean(e); end
    last = find(abs(a(i0:i1) - en) > band.(n), 1, 'last');
    if isempty(last), r.(['set' N2]) = 0; r.(['ok' N2]) = true; else, r.(['set' N2]) = last * dt; r.(['ok' N2]) = i0 + last - 1 < i1 - nEnd + 1; end
  end
  lv = [];
  for s = {'nz', 'pitch', 'roll'}
    L = lim.(s{1}); v = r.(['d' nm{strcmp(key, s{1})}]);
    if L > 0 && isfinite(v), lv(end + 1) = abs(v) <= L; end %#ok<AGROW>
  end
  if ~isempty(lv), r.verdict = iff(all(lv), '적합', '부적합'); end
  rows(end + 1) = r; %#ok<AGROW>
end
M = struct('win', win, 'min', mn, 'spdSignal', spdK, 'altSignal', altK, 'rows', rows);
end

function k = firstOf(V, ks)
k = ''; for q = 1:numel(ks), if isfield(V, ks{q}), k = ks{q}; return; end, end
end
function d = wrap180(d)
d = mod(d + 180, 360) - 180;
d(d == -180) = 180;
end
function u = unitOf(D, k)
% 기록 results.grid.columns 의 '이름[단위]' 에서 단위
u = '';
try, h = D.record.results.grid.columns.(k); t = regexp(h, '\[([^\]]*)\]$', 'tokens', 'once'); if ~isempty(t), u = t{1}; end, catch, end
end
