function info = fg_evtts(parent, D, type, k, info)
%FG_EVTTS  fta_draw_graph 의 그림 '이착륙 시간 그래프' (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   이착륙 시간 그래프 (v0.77, HTML 이착륙 탭 시간 그래프 — plot.js EVT_LAYOUT 와 같은 칸 · 같은 좌/우 축, 원본 단위)
G = D.grid; e = fg_ev(D, type, k); X = fta_evtaxis(D, type, k); info.xaxis = X;
idx = (X.i0:X.i1)'; x = G.t(idx) - X.t0;
LAY = {'gs', 1, 'L'; 'eas', 1, 'L'; 'radalt', 2, 'L'; 'alt_msl', 2, 'L'; 'vs', 3, 'L'; 'pitch', 4, 'L'; 'aoa', 4, 'L'; ...
  'wow_n', 5, 'L'; 'wow_l', 5, 'L'; 'wow_r', 5, 'L'; 'brake', 5, 'L'; 'mode', 6, 'L'};      % 0.90.0: 한 칸 한 단위 · 모두 왼쪽 축 (HTML EVT_LAYOUT)
S = struct('key', {}, 'panel', {}, 'side', {}, 'name', {}, 'unit', {}, 'y', {}, 'yf', {});     % yf = 비행 전체 (잡음 판정용, HTML 과 같은 표본)
for q = 1:size(LAY, 1)
  kk = LAY{q, 1}; if ~isfield(G.v, kk), continue; end
  S(end + 1) = struct('key', kk, 'panel', LAY{q, 2}, 'side', LAY{q, 3}, 'name', fg_sigName(G, kk), 'unit', unitOf(G, kk), 'y', G.v.(kk)(idx), 'yf', G.v.(kk)); %#ok<AGROW>
end
F = []; try, F = fta_frame(D, type, k, 'draw'); catch, end %#ok<NOCOM>
if ~isempty(F) && isfinite(F.len) && ~F.noPlan          % HTML: 활주로 + 위경도 → 시단 거리 · 중심선 편차
  S(end + 1) = struct('key', 'along', 'panel', 7, 'side', 'L', 'name', [F.name '에서 거리'], 'unit', 'm', 'y', F.along(idx), 'yf', F.along);
  S(end + 1) = struct('key', 'cross', 'panel', 7, 'side', 'R', 'name', '중심선 편차(우+)', 'unit', 'm', 'y', F.cross(idx), 'yf', F.cross);
elseif isfield(G.v, 'gs')                                 % 없으면 GS 적분 이동거리 (이륙시작 / 접지 기준)
  if strcmp(type, 'to'), b = e.rollStart.i; else, b = e.touchdown.i; end, gs = fta_si(G, 'gs'); ii = (min(b, X.i0):max(b, X.i1))';
  d = fg_cumGS(gs, G.dt, b, ii); d = d(idx - ii(1) + 1);
  S(end + 1) = struct('key', 'dist', 'panel', 7, 'side', 'L', 'name', iff(strcmp(type, 'to'), '이륙시작 기준 이동거리', '접지 기준 이동거리'), 'unit', 'm', 'y', d, 'yf', d);
end
pn = unique([S.panel]); np = numel(pn); info.panels = pn; info.signals = {S.key};
ax = zeros(1, np); gy = 0.022; h = (1 - 0.1 - 0.075 - gy * (np - 1)) / np;      % 칸 사이를 좁게 (시간축 한 줄을 같이 씀)
x0 = ftleft(parent, D, S);      % 0.90.6: 조종방식 눈금 이름이 길면 왼쪽 여백을 넓혀 축 제목이 보이게 (HTML rankAx 여백과 같음)
for p = 1:np, ax(p) = axes('Parent', parent, 'Units', 'normalized', 'Position', [x0, 1 - 0.1 - p * h - (p - 1) * gy, 0.78 - x0, h], 'FontSize', 10); end   % v0.78: 오른쪽 여백 = 범례 (선을 가리지 않게)
ST = ftstyle(); PAL = lines(8); ci = 0;
for p = 1:np
  a = ax(p); hold(a, 'on'); ftgrid(a); box(a, 'on'); LG = {}; pj = 0;     % 0.77.4: 선 모양은 칸 전체 차례 (HTML stackPlot 과 같게)
  for sd = 'LR'
    ss = S([S.panel] == pn(p) & [S.side] == sd); if isempty(ss), continue; end
    if sd == 'L', b = a; else
      b = axes('Parent', parent, 'Units', 'normalized', 'Position', get(a, 'Position'), 'Color', 'none', 'YAxisLocation', 'right', ...
        'XTick', [], 'XLim', X.xr, 'FontSize', 10, 'Box', 'off', 'Tag', 'ftright'); hold(b, 'on');
    end
    H = []; L = {};
    for j = 1:numel(ss)
      c = []; try, c = ST.sig.(ss(j).key); catch, end %#ok<NOCOM>
      if isempty(c), ci = ci + 1; c = PAL(mod(ci - 1, 8) + 1, :); end
      y = ss(j).y; yv = y;
      if strcmp(ss(j).key, 'mode'), [yv, tk, tl] = modeRank(D, y); end
      pj = pj + 1; isd = any(strcmp(ss(j).key, {'wow_n', 'wow_l', 'wow_r', 'brake', 'mode'})); ls = fg_dsh(pj); lw = iff(isd, 1.4, ST.lw);
      if ~strcmp(ls, '-') && ~isd && fg_noisy(ss(j).yf), ls = '-'; lw = ST.lwRef; end      % 0.80.1: 잡음 큰 신호는 점선 대신 가는 실선 (HTML sigNoisy 와 같은 식)
      H(end + 1) = plot(b, x, yv, ls, 'LineWidth', lw, ...
        'Color', c, 'DisplayName', ss(j).name); %#ok<AGROW>
      L{end + 1} = sprintf('%s%s', ss(j).name, iff(isempty(ss(j).unit), '', [' [' ss(j).unit ']'])); %#ok<AGROW>
    end
    keys = {ss.key};
    if all(ismember(keys, {'wow_n', 'wow_l', 'wow_r', 'brake'})), ylim(b, [-0.2 1.2]); set(b, 'YTick', [0 1]); end
    if any(strcmp(keys, 'mode')), set(b, 'YTick', tk, 'YTickLabel', tl); ylim(b, [-0.4, max(1, numel(tk) - 1) + 0.4]); end
    u = unique({ss.unit}); ftylabel(b, {ss.name}, iff(numel(u) == 1, u{1}, ''));      % 0.90.6: 축 제목 = 신호 이름 + [단위] (HTML 0.90.5 와 같음)
    if sd == 'R', set(b, 'XLim', X.xr); end
    LG(end + 1, :) = {b, H, L, {ss.name}}; %#ok<AGROW>
  end
  if size(LG, 1) == 1 && numel(LG{1, 2}) >= 2 && numel(LG{1, 2}) <= 4, LG{1, 5} = 1; elseif ~isempty(LG), LG(:, 5) = {0}; end   % 0.90.0: 2~4개 = 선 끝 이름
  ftxaxis(a, X, p == np);
  if p < np, set(a, 'XTickLabel', {}); end
  evMarks(a, D, e, type, X, p == 1);
  ap = get(a, 'Position'); yt = ap(2) + ap(4);           % 범례는 마지막에 (Octave 자동 갱신 오류) · 축 오른쪽 바깥에 위에서부터 쌓음
  for q = 1:size(LG, 1), if LG{q, 5}, ftendlabels(LG{q, 1}, LG{q, 2}, LG{q, 4}); continue; end, lg = ftlegend(LG{q, 1}, LG{q, 2}, LG{q, 3}, 'Out', yt, 'Gap', 0.06); if ~isempty(lg), lp = get(lg, 'Position'); yt = lp(2) - 0.004; end, end
end
title(ax(1), fg_evTitle(D, type, k, sprintf('시간 그래프 (가로 = %s, 그림 구간 %s → %s)', X.label, X.from, X.to)));
info.wheels = fg_wheelPts(D, e, type);
end

function evMarks(a, D, e, type, X, withLabel)
% HTML eventMarks(이 이착륙): 지점 + 바퀴 떨어짐/접지 (이륙 · 접지 시각과 0.05 s 넘게 다를 때만, 회색)
P = fg_pts(e, type); x = []; L = {}; C = zeros(0, 3);
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.t) || p.t - X.t0 < X.xr(1) || p.t - X.t0 > X.xr(2), continue; end
  x(end + 1) = p.t - X.t0; L{end + 1} = P{q, 2}; C(end + 1, :) = P{q, 4}; %#ok<AGROW>
end
W = fg_wheelPts(D, e, type); if strcmp(type, 'to'), tr = e.liftoff.t; else, tr = e.touchdown.t; end
for q = 1:numel(W)
  if abs(W(q).t - tr) > 0.05 && W(q).t - X.t0 >= X.xr(1) && W(q).t - X.t0 <= X.xr(2)
    x(end + 1) = W(q).t - X.t0; L{end + 1} = W(q).wheel; C(end + 1, :) = [0.56 0.56 0.58]; %#ok<AGROW>
  end
end
if ~withLabel, L = repmat({''}, size(L)); end
ftmarks(a, x, L, C, ':');
end

function [r, tk, tl] = modeRank(D, y)
% 조종방식: 값 대신 순번(0, 1, 2 …) + 이름 눈금 (HTML stackPlot rankAx 와 같은 방식)
vs = unique(y(isfinite(y)))'; r = NaN(size(y));      % 이 구간에 나온 방식만 (칸이 낮아 이름이 겹치지 않게)
for q = 1:numel(vs), r(abs(y - vs(q)) < 1e-9) = q - 1; end
tk = 0:numel(vs) - 1; tl = arrayfun(@(v) modeNm(D, v), vs, 'UniformOutput', false);
end

function s = modeNm(D, v), s = enumname(D, 'mode', v); end

function x0 = ftleft(parent, D, S)
% 왼쪽 여백 (정규화): 기본 0.07, 조종방식 칸이 있으면 가장 긴 방식 이름 + 축 제목 자리
x0 = 0.07; j = find(strcmp({S.key}, 'mode'), 1); if isempty(j), return; end
[~, ~, tl] = modeRank(D, S(j).y); old = get(parent, 'Units'); set(parent, 'Units', 'pixels'); p = get(parent, 'Position'); set(parent, 'Units', old);
x0 = min(0.3, max(x0, (fttxtw(tl) + 40) / max(p(3), 1)));
end

function u = unitOf(G, k), u = ''; if isfield(G, 'unit') && isfield(G.unit, k), u = G.unit.(k); end, end
