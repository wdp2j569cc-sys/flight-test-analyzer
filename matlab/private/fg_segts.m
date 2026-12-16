function info = fg_segts(parent, D, SEL, only, info)
%FG_SEGTS  fta_draw_graph 의 그림 '구간 시간 그래프' (0.90.6, HTML 시간 그래프 '구간 고르기'로 고른 구간과 같음).
%   SEL = fta_segments 결과 (하나 또는 여러 개). 가로축 = 첫 구간 시작 ~ 마지막 구간 끝 (HTML: 구간을 고르면 그 시간으로 확대).
%   only = true 면 고른 (체계모드, 조종방식) 조합 칸만 그림 (HTML '고른 구간의 방식 자료만 표시', 기본 켬).
%   칸 배치 = HTML 시간 그래프 기본 배치처럼 한 칸 한 단위 · 모두 왼쪽 축 (주요 8칸), 없는 신호의 칸은 뺌.
%   축 제목 = 신호 이름 + [단위] (ftylabel), 조종방식 · 체계모드 칸은 값 대신 이름 눈금 + 그만큼 넓힌 왼쪽 여백.
if isempty(SEL) || ~isstruct(SEL) || ~isfield(SEL, 'i0'), error('fta:seg', 'fta_segments 로 고른 구간을 주세요. 예) R = fta_segments(D); fta_plot(D, ''seg'', R(1))'); end
G = D.grid; i0 = min([SEL.i0]); i1 = max([SEL.i1]); idx = (i0:i1)';
keep = true(size(idx));
if only
  m = col(G, 'mode', idx); y = col(G, 'sysmode', idx); keep = false(size(idx));
  for q = 1:numel(SEL), keep = keep | (eqn(m, SEL(q).mode) & eqn(y, SEL(q).sys)); end
end
t0 = G.t(i0); x = G.t(idx) - t0; xr = [0 max(x(end), G.dt)]; [st, tk] = fttick(xr); tk(abs(tk) < 1e-9) = 0;
LAY = {'alt_msl', 1; 'alt_wgs', 1; 'radalt', 1; 'agl', 1; 'eas', 2; 'cas', 2; 'tas', 2; 'gs', 2; 'vs', 3; ...
  'pitch', 4; 'roll', 4; 'aoa', 4; 'aos', 4; 'wow_n', 5; 'wow_l', 5; 'wow_r', 5; 'brake', 5; 'mode', 6; 'sysmode', 7; 'fuel', 8};
% HTML 기본 배치(plot.js DEFAULT_PANEL)의 한 칸 한 단위 · 왼쪽 축을 따르되, 한 그림에서 읽을 수 있게 주요 8칸만
% (고도 · 속도 · 수직 속도 · 자세 · 바퀴 · 조종방식 · 체계모드 · 총 연료량). 다른 신호는 D.grid.v 로 직접 그리세요.
S = struct('key', {}, 'panel', {}, 'name', {}, 'unit', {}, 'y', {}, 'yf', {});
for q = 1:size(LAY, 1)
  k = LAY{q, 1}; if ~isfield(G.v, k), continue; end
  y = double(G.v.(k)(idx)); y(~keep) = NaN; u = ''; if isfield(G, 'unit') && isfield(G.unit, k), u = G.unit.(k); end
  S(end + 1) = struct('key', k, 'panel', LAY{q, 2}, 'name', fg_sigName(G, k), 'unit', u, 'y', y, 'yf', G.v.(k)); %#ok<AGROW>
end
if isempty(S), error('fta:seg', '그릴 신호가 없습니다.'); end
pn = unique([S.panel]); np = numel(pn); info.panels = pn; info.signals = {S.key}; info.range = [i0 i1]; info.only = only;
rk = struct();      % 이름 눈금 칸: 값 → 순번 · 이름
for k = {'mode', 'sysmode'}
  j = find(strcmp({S.key}, k{1}), 1); if isempty(j), continue; end
  vs = unique(S(j).y(isfinite(S(j).y)))'; tl = arrayfun(@(v) enumname(D, iff(strcmp(k{1}, 'mode'), 'mode', 'sys'), v), vs, 'UniformOutput', false);
  rk.(k{1}) = struct('vs', vs, 'tl', {tl});
end
old = get(parent, 'Units'); set(parent, 'Units', 'pixels'); pp = get(parent, 'Position'); set(parent, 'Units', old);
x0 = 0.07; for k = fieldnames(rk)', x0 = max(x0, (fttxtw(rk.(k{1}).tl) + 40) / max(pp(3), 1)); end, x0 = min(x0, 0.3);
ax = zeros(1, np); gy = 0.012; h = (1 - 0.08 - 0.07 - gy * (np - 1)) / np;
for p = 1:np, ax(p) = axes('Parent', parent, 'Units', 'normalized', 'Position', [x0, 1 - 0.08 - p * h - (p - 1) * gy, 0.78 - x0, h], 'FontSize', 10); end
ST = ftstyle(); PAL = lines(8); ci = 0;
for p = 1:np
  a = ax(p); hold(a, 'on'); ftgrid(a); box(a, 'on');
  ss = S([S.panel] == pn(p)); H = []; L = {};
  for j = 1:numel(ss)
    c = []; try, c = ST.sig.(ss(j).key); catch, end %#ok<NOCOM>
    if isempty(c), ci = ci + 1; c = PAL(mod(ci - 1, 8) + 1, :); end
    yv = ss(j).y; isd = any(strcmp(ss(j).key, {'wow_n', 'wow_l', 'wow_r', 'brake', 'mode', 'sysmode'}));
    if isfield(rk, ss(j).key), R = rk.(ss(j).key); r = NaN(size(yv)); for q = 1:numel(R.vs), r(abs(yv - R.vs(q)) < 1e-9) = q - 1; end, yv = r; end
    ls = fg_dsh(j); lw = iff(isd, 1.4, ST.lw);
    if ~strcmp(ls, '-') && ~isd && fg_noisy(ss(j).yf), ls = '-'; lw = ST.lwRef; end
    H(end + 1) = plot(a, x, yv, ls, 'LineWidth', lw, 'Color', c, 'DisplayName', ss(j).name); %#ok<AGROW>
    L{end + 1} = sprintf('%s%s', ss(j).name, iff(isempty(ss(j).unit), '', [' [' ss(j).unit ']'])); %#ok<AGROW>
  end
  keys = {ss.key};
  if all(ismember(keys, {'wow_n', 'wow_l', 'wow_r', 'brake'})), ylim(a, [-0.2 1.2]); set(a, 'YTick', [0 1]); end
  for k = fieldnames(rk)', if any(strcmp(keys, k{1})), R = rk.(k{1}); set(a, 'YTick', 0:numel(R.vs) - 1, 'YTickLabel', R.tl); ylim(a, [-0.4, max(1, numel(R.vs) - 1) + 0.4]); end, end
  u = unique({ss.unit}); ftylabel(a, {ss.name}, iff(numel(u) == 1, u{1}, ''));
  xlim(a, xr); set(a, 'XTick', tk, 'FontSize', 10);
  if p < np, set(a, 'XTickLabel', {}); else, xlabel(a, sprintf('구간 시작 기준 시간 [s] (0 = %s)', ck(G, i0))); end
  ap = get(a, 'Position');
  if numel(H) >= 2 && numel(H) <= 4, ftendlabels(a, H, {ss.name}); elseif numel(H) > 4, ftlegend(a, H, L, 'Out', ap(2) + ap(4), 'Gap', 0.06); end
end
info.xaxis = struct('t0', t0, 'xr', xr, 'step', st, 'ticks', tk);
if numel(SEL) == 1, what = sprintf('%s · %s~%s', SEL.name, SEL.clock0, SEL.clock1);
else, what = sprintf('고른 조합 %d개 구간 · %s~%s', numel(SEL), SEL(1).clock0, SEL(end).clock1); end
title(ax(1), sprintf('구간 시간 그래프: %s%s', what, iff(only && numel(SEL) > 1, ' (고른 조합 자료만)', '')), 'Interpreter', 'none');
end

function v = col(G, k, idx), if isfield(G.v, k), v = double(G.v.(k)(idx)); else, v = NaN(size(idx)); end, end
function b = eqn(a, v), if isnan(v), b = isnan(a); else, b = a == v; end, end
function s = ck(G, i), s = ''; if isfield(G, 'time') && numel(G.time) >= i, s = G.time{i}; end, if isempty(s), s = sprintf('%.1f s', G.t(i)); end, end
