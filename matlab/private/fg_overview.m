function info = fg_overview(parent, D, info)
%FG_OVERVIEW  fta_draw_graph 의 그림 '개요' (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   개요
G = D.grid; t = (G.t - G.t(1)) / 60;
ax = fg_mkAxes(parent, 2, 2, {[1 3], 2, 4});
for a = ax(2:3), ap = get(a, 'Position'); set(a, 'Position', [ap(1:2) ap(3) - 0.09 ap(4)]); end      % 0.90.0: 오른쪽에 선 끝 이름 자리
% 비행경로: 비행 구간 색
a = ax(1); hold(a, 'on'); ftgrid(a); box(a, 'on');
if isfield(G.v, 'lat') && isfield(G.v, 'lon')
  [PH, PC, PN] = fg_phases();
  ph = G.phase; if isempty(ph), ph = repmat({'unk'}, G.N, 1); end
  for r = fg_runways(D)                                      % 활주로를 먼저 (경로 아래)
    plot(a, [r.lo1 r.lo2], [r.la1 r.la2], '-', 'Color', [0.72 0.73 0.75], 'LineWidth', 7);
    text(r.lo1, r.la1, ['  ' r.label], 'Parent', a, 'FontSize', 9, 'Color', [0.3 0.3 0.3]);
  end
  hs = []; nm = {};
  for q = 1:numel(PH)
    m = strcmp(ph, PH{q}) & isfinite(G.v.lat) & isfinite(G.v.lon);
    if ~any(m), continue; end
    lo = G.v.lon; la = G.v.lat; lo(~m) = NaN; la(~m) = NaN;      % 구간 사이는 끊어 그림
    hs(end + 1) = plot(a, lo, la, '-', 'Color', PC(q, :), 'LineWidth', 1.5); nm{end + 1} = PN{q}; %#ok<AGROW>
  end
  for j = 1:numel(D.takeoffs), p = D.takeoffs(j).liftoff; if isfinite(p.lat), plot(a, p.lon, p.lat, 'd', 'MarkerSize', 8, 'MarkerFaceColor', [0.91 0.44 0.04], 'Color', 'k'); end, end
  for j = 1:numel(D.landings), p = D.landings(j).touchdown; if isfinite(p.lat), plot(a, p.lon, p.lat, 'x', 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.85 0.19 0.15]); end, end
  la0 = median(G.v.lat(isfinite(G.v.lat)));
  set(a, 'DataAspectRatio', [1 cosd(la0) 1]);
  xlabel(a, '경도 [°]'); ylabel(a, '위도 [°]');
  if ~isempty(hs), ftlegend(a, hs, nm); end      % 0.80.1 보강: 그림 아래 한 줄(잘림) → 경로 안 빈 자리
else
  axis(a, 'off'); text(0.5, 0.5, '위도·경도 열이 없습니다', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
end
title(a, sprintf('비행경로 %s (◆ 이륙, × 접지)', fg_tiNo(D)));
% 고도
a = ax(2); hold(a, 'on'); ftgrid(a); box(a, 'on'); h = []; nm = {};
for kk = {'alt_msl', 'alt_wgs', 'radalt'}     % 0.77.4: 같은 칸 2번째 선부터 점선 (HTML 과 같은 차례: 실선 · 점선 · 긴 점선 · 일점쇄선)
  if isfield(G.v, kk{1}), [x, u] = fta_si(G, kk{1}); h(end + 1) = plot(a, t, x, fg_dsh(numel(h) + 1), 'LineWidth', 1.5, 'Color', fg_sigc(kk{1}), 'DisplayName', fg_sigName(G, kk{1})); nm{end + 1} = sprintf('%s [%s]', fg_sigName(G, kk{1}), u); end %#ok<AGROW>
end
evLines(a, D, G);
if ~isempty(h) && ~ftendlabels(a, h, get(h, 'DisplayName')), ftlegend(a, h, nm); end      % 0.90.0: 2~4개 = 선 끝 이름
ylabel(a, '고도 [m]'); title(a, '고도 – 시간');
% 속도
a = ax(3); hold(a, 'on'); ftgrid(a); box(a, 'on'); h = []; nm = {};
for kk = {'eas', 'cas', 'tas', 'gs'}
  if isfield(G.v, kk{1}), x = fta_si(G, kk{1}); h(end + 1) = plot(a, t, x * 3.6, fg_dsh(numel(h) + 1), 'LineWidth', 1.5, 'Color', fg_sigc(kk{1}), 'DisplayName', fg_sigName(G, kk{1})); nm{end + 1} = fg_sigName(G, kk{1}); end %#ok<AGROW>
end
evLines(a, D, G);
if ~isempty(h) && ~ftendlabels(a, h, get(h, 'DisplayName')), ftlegend(a, h, nm); end
ylabel(a, '속도 [km/h]'); xlabel(a, sprintf('경과 시간 [분] (0 = %s)', clockOf(G.t(1), D)));
title(a, '속도 – 시간');
try, linkaxes(ax(2:3), 'x'); catch, end %#ok<NOCOM>
info.flights = numel(D.flights);
end

function evLines(a, D, G)
% 이착륙 세로 선 + 이름표 '이륙 #1' · '접지 #1' (v0.76: 이름 없이 선만 있던 것)
S = ftstyle().pt; t0 = G.t(1); x = []; L = {}; C = zeros(0, 3);
for j = 1:numel(D.takeoffs), v = (D.takeoffs(j).liftoff.t - t0) / 60; if isfinite(v), x(end + 1) = v; L{end + 1} = sprintf('이륙 #%d', j); C(end + 1, :) = S.liftoff; end, end %#ok<AGROW>
for j = 1:numel(D.landings), v = (D.landings(j).touchdown.t - t0) / 60; if isfinite(v), x(end + 1) = v; L{end + 1} = sprintf('접지 #%d', j); C(end + 1, :) = S.touchdown; end, end %#ok<AGROW>
ftmarks(a, x, L, C, '--', 2 / 60);      % 가로축 = 분
end

function s = clockOf(t, D)
off = 0; if isfield(D.cfg, 'tOffset') && isnumeric(D.cfg.tOffset) && ~isempty(D.cfg.tOffset), off = D.cfg.tOffset; end
s = mod(t + off, 86400); s = sprintf('%02d:%02d:%02.0f', floor(s / 3600), floor(mod(s, 3600) / 60), floor(mod(s, 60)));
end
