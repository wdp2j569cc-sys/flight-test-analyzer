function info = fta_draw_graph(parent, D, kind, type, k)
%FTA_DRAW_GRAPH  HTML 주요 그래프와 비행시험 이착륙 분석 그래프를 그리기 (fta_plot · fta_app 가 씀).
%
%   info = fta_draw_graph(parent, D, kind, type, k)
%     parent : figure 또는 uipanel (안의 내용을 지우고 축을 새로 만듦)
%     D      : fta_read · fta_receive · fta_paste 결과 (공통 시간축 필요)
%     type,k : 'to' / 'ld' 와 번호 (kind 가 이착륙 그래프일 때)
%
%   kind
%     'overview'   개요 (HTML 개요 탭): 비행경로(비행 구간 색) · 고도–시간 · 속도–시간, 이착륙 표시
%     'side'       측면 프로필 (HTML 이착륙 탭): 평면 경로(활주로 기준, 진행 왼쪽→오른쪽) + 높이–진행 거리
%                  (기준 높이, 착륙은 활공각·조준점)
%     'wind'       이착륙 바람 (HTML): 정풍·측풍 성분–시간, 10 m 보정, FAA AC 25-7D 평균 구간(띠)·평균 선·돌풍(가운데 이동평균) — fta_acwind
%     'perf'       이착륙 성능 해석 (비행시험 표준 그림, 6칸)
%                  이륙: 속도–시간(Vr·Vlof) · 피치각/피치 속도(회전 시점) · 높이–거리(지상·공중 거리)
%                        · 가속도–속도(잉여 추력) · 거리–시간 · 바람
%                  착륙: 접근 경로(높이–시단 거리, 활공각) · 강하율–시간(주의·부적합 선) · 속도–시간
%                        · 피치각(또는 nz)–시간 · 감속도–속도(제동) · 바람
%     'time'       대지속도·높이–시간, 대지속도–거리 (fta_draw_event)
%     'evtts'      이착륙 시간 그래프 (HTML 이착륙 탭 시간 그래프와 같은 칸): 속도 · 높이/수직속도 · 피치/받음각
%                  · 바퀴 WOW/브레이크 · 조종방식 · 시단 거리/중심선 편차 (없는 신호의 칸은 뺌)
%     'evtmap'     구간 위치도 (HTML 이착륙 탭): 그림 구간의 위도·경도 경로(비행 구간 색) · 활주로 · 지점 · 바퀴 떨어짐/접지 점
%   v0.77: 이착륙의 모든 시간 그래프는 같은 가로축 (fta_evtaxis: 그림 구간 · 이륙시작/접지 기준 · 같은 눈금 간격)
%     'dispersion' 접지점 분산 (HTML 분석 도구): 시단 거리 × 중심선 편차, 목표 상자, 평균·2σ 타원
%                  D 대신 D 의 셀 배열(여러 비행)도 됨
%
%   info: 그림에서 구한 값 (회전 시점·Vr·공중 거리·접지 피치 등). 시험·표에 씀.
if nargin < 4, type = 'to'; end
if nargin < 5, k = 1; end
if strcmp(kind, 'range')                          % v0.77: 그리지 않고 그림 구간만 (fta_evtaxis 가 씀)
  type = lower(type); G = D.grid; e = ev(D, type, k);
  [~, ~, ~, ~, ~, ~, i0, i1, aName, bName] = sideCtx(D, type, k);
  if ~(i1 > i0), [i0, i1] = win(G, e, type); aName = '이벤트 창 시작'; bName = '이벤트 창 끝'; end
  info = struct('kind', kind, 'range', struct('i0', i0, 'i1', i1, 'from', aName, 'to', bName)); return;
end
clearParent(parent);
info = struct('kind', kind);
if iscell(D), Ds = D; D = Ds{1}; else, Ds = {D}; end
if ~strcmp(kind, 'dispersion') && (~isfield(D, 'grid') || isempty(D.grid))
  ax = mkAxes(parent, 1, 1); axis(ax, 'off');
  text(0.5, 0.5, '공통 시간축 자료가 없어 그래프를 그릴 수 없습니다', 'Parent', ax, 'HorizontalAlignment', 'center', 'Units', 'normalized');
  return;
end
switch kind
  case 'overview', info = drawOverview(parent, D, info);
  case 'side', info = drawSide(parent, D, lower(type), k, info);
  case 'wind', info = drawWind(parent, D, lower(type), k, info);
  case 'perf'
    if strcmpi(type, 'to'), info = drawPerfTO(parent, D, k, info); else, info = drawPerfLD(parent, D, k, info); end
  case 'time'
    ax = mkAxes(parent, 3, 1);
    fta_draw_event(ax, D, type, k);
    title(ax(1), evTitle(D, type, k, '대지속도·높이–시간, 대지속도–거리'));
    info.xaxis = fta_evtaxis(D, lower(type), k);
  case 'evtts', info = drawEvtTs(parent, D, lower(type), k, info);
  case 'evtmap', info = drawEvtMap(parent, D, lower(type), k, info);
  case 'dispersion', info = drawDisp(parent, Ds, info);
  otherwise, error('fta:kind', '모르는 그래프 종류: %s', kind);
end
% v0.76: 맨 위 한 줄 = 시험 번호 · 일자 · 기체 │ 무슨 그림 (PNG 를 따로 돌려도 알아보게), MATLAB 데이터 팁 = 신호 이름 · 축 이름
KN = struct('overview', '개요', 'side', '측면 프로필', 'wind', '바람 성분', 'perf', '이착륙 성능 해석', 'time', '대지속도·높이', 'dispersion', '접지점 분산', 'evtts', '시간 그래프', 'evtmap', '구간 위치도');
what = KN.(kind); if any(strcmp(kind, {'side', 'wind', 'perf', 'time', 'evtts', 'evtmap'})), what = sprintf('%s #%d · %s', iff(strcmpi(type, 'to'), '이륙', '착륙'), k, what); end
ftstamp(parent, D, what);
fttips(ancestor(parent, 'figure'));
end

% =============================================================================
% 개요
function info = drawOverview(parent, D, info)
G = D.grid; t = (G.t - G.t(1)) / 60;
ax = mkAxes(parent, 2, 2, {[1 3], 2, 4});
% 비행경로: 비행 구간 색
a = ax(1); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
if isfield(G.v, 'lat') && isfield(G.v, 'lon')
  [PH, PC, PN] = phases();
  ph = G.phase; if isempty(ph), ph = repmat({'unk'}, G.N, 1); end
  for r = runways(D)                                      % 활주로를 먼저 (경로 아래)
    plot(a, [r.lo1 r.lo2], [r.la1 r.la2], '-', 'Color', [0.72 0.73 0.75], 'LineWidth', 7);
    text(r.lo1, r.la1, ['  ' r.label], 'Parent', a, 'FontSize', 9, 'Color', [0.3 0.3 0.3]);
  end
  hs = []; nm = {};
  for q = 1:numel(PH)
    m = strcmp(ph, PH{q}) & isfinite(G.v.lat) & isfinite(G.v.lon);
    if ~any(m), continue; end
    lo = G.v.lon; la = G.v.lat; lo(~m) = NaN; la(~m) = NaN;      % 구간 사이는 끊어 그림
    hs(end + 1) = plot(a, lo, la, '-', 'Color', PC(q, :), 'LineWidth', 2); nm{end + 1} = PN{q}; %#ok<AGROW>
  end
  for j = 1:numel(D.takeoffs), p = D.takeoffs(j).liftoff; if isfinite(p.lat), plot(a, p.lon, p.lat, 'd', 'MarkerSize', 8, 'MarkerFaceColor', [0.91 0.44 0.04], 'Color', 'k'); end, end
  for j = 1:numel(D.landings), p = D.landings(j).touchdown; if isfinite(p.lat), plot(a, p.lon, p.lat, 'x', 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.85 0.19 0.15]); end, end
  la0 = median(G.v.lat(isfinite(G.v.lat)));
  set(a, 'DataAspectRatio', [1 cosd(la0) 1]);
  if ~isempty(hs), legend(a, hs, nm, 'Location', 'southoutside', 'Orientation', 'horizontal', 'FontSize', 9); end
  xlabel(a, '경도 [°]'); ylabel(a, '위도 [°]');
else
  axis(a, 'off'); text(0.5, 0.5, '위도·경도 열이 없습니다', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
end
title(a, sprintf('비행경로 %s (◆ 이륙, × 접지)', tiNo(D)));
% 고도
a = ax(2); hold(a, 'on'); grid(a, 'on'); box(a, 'on'); h = []; nm = {};
for kk = {'alt_msl', 'alt_wgs', 'radalt'}     % 0.77.4: 같은 칸 2번째 선부터 점선 (HTML 과 같은 차례: 실선 · 점선 · 긴 점선 · 일점쇄선)
  if isfield(G.v, kk{1}), [x, u] = fta_si(G, kk{1}); h(end + 1) = plot(a, t, x, dsh(numel(h) + 1), 'LineWidth', 1.6, 'Color', sigc(kk{1}), 'DisplayName', sigName(G, kk{1})); nm{end + 1} = sprintf('%s [%s]', sigName(G, kk{1}), u); end %#ok<AGROW>
end
evLines(a, D, G);
if ~isempty(h), ftlegend(a, h, nm); end
ylabel(a, '고도 [m]'); title(a, '고도 – 시간');
% 속도
a = ax(3); hold(a, 'on'); grid(a, 'on'); box(a, 'on'); h = []; nm = {};
for kk = {'eas', 'cas', 'tas', 'gs'}
  if isfield(G.v, kk{1}), x = fta_si(G, kk{1}); h(end + 1) = plot(a, t, x * 3.6, dsh(numel(h) + 1), 'LineWidth', 1.6, 'Color', sigc(kk{1}), 'DisplayName', sigName(G, kk{1})); nm{end + 1} = sigName(G, kk{1}); end %#ok<AGROW>
end
evLines(a, D, G);
if ~isempty(h), ftlegend(a, h, nm); end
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
ftmarks(a, x, L, C, '--');
end

% =============================================================================
% 측면 프로필 (HTML renderSideProfile 과 같은 정의, v0.50)
%   구간  이륙: 자동이륙 방식 시작 (v0.63; 방식 열·자동이륙 값이 없으면 이륙대기 = 브레이크 해제, 없으면 이륙시작) → 반대쪽 활주로 끝(EOR) + 216 m
%         이륙 평면 경로는 자동이륙 방식 구간만 (활주이동 등은 그리지 않음)
%         착륙: 진입 쪽 EOR − 216 m → 완전 정지 (없으면 착륙활주 끝)
%         활주로가 없거나 그 지점을 못 찾으면 높이 15 m 로 대신
%   높이  RALT (레이더 고도) 와 AGL (WGS84 고도 − 활주로 중앙점 WGS84 고도, fta_agl) 만
function info = drawSide(parent, D, type, k, info)
G = D.grid; c = D.cfg; e = ev(D, type, k);
[F, A, ra, hk, hx, hOf, i0, i1, aName, bName] = sideCtx(D, type, k);
idx = (i0:i1)';
x = F.along(idx);
ax = mkAxes(parent, 2, 1);
% 평면 경로
a = ax(1); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
w = cfgv(c, 'rwyWidth'); if isfield(F, 'width') && F.width > 0, w = F.width; end     % v0.64: 활주로마다 폭
if isfinite(F.len)
  patch([0 F.len F.len 0], [-w -w w w] / 2, [0.78 0.79 0.8], 'Parent', a, 'EdgeColor', [0.5 0.52 0.55]);
  plot(a, [0 F.len], [0 0], 'w--');
end
if strcmp(type, 'ld') && isfinite(F.len)          % v0.63: 접지 목표 상자 (조준점 ± tdBoxAlong, ± tdBoxCross)
  aim = cfgv(c, 'gsAim'); bl = cfgv(c, 'tdBoxAlong'); bc = cfgv(c, 'tdBoxCross');
  if aim > 0 && bl > 0 && bc > 0, patch([aim - bl, aim + bl, aim + bl, aim - bl], [-bc -bc bc bc], [0.2 0.78 0.35], 'FaceAlpha', 0.15, 'EdgeColor', [0.2 0.78 0.35], 'LineStyle', '--', 'Parent', a); end
end
if ~F.noPlan
  pIdx = idx; AT = atoSeg(D, e, type);
  if ~isempty(AT), pIdx = idx(idx >= AT(1) & idx <= AT(2)); end
  plot(a, F.along(pIdx), F.cross(pIdx), 'LineWidth', 2.5, 'Color', [0.1 0.45 0.91]);
  ptMarks(a, e, type, F, [], i0, i1);
  ylim(a, [-40 40]);                               % v0.64: 중심선 편차 축 ± 40 m 고정 (HTML PLAN_Y)
end
ylabel(a, '중심선 편차 [m] (+ 오른쪽)');
title(a, sprintf('%s: 평면 경로 (0 = %s, 진행 방위 %s)', evTitle(D, type, k, ''), F.name, num2strNaN(F.hdg, '%.0f°')));
% 높이: RALT · AGL 만
a = ax(2); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
L = {}; H = []; hn = {};
if ~isempty(ra), H(end + 1) = plot(a, x, ra(idx), 'LineWidth', 2, 'Color', sigc('radalt')); L{end + 1} = 'RALT (레이더 고도)'; hn{end + 1} = 'RALT'; end
if ~isempty(A.h)
  H(end + 1) = plot(a, x, A.h(idx), '--', 'LineWidth', 1.8, 'Color', sigc('agl')); L{end + 1} = sprintf('AGL (WGS84 − 활주로 중앙 %.1f m)', A.elev);
  hn{end + 1} = sprintf('AGL: 활주로 중앙 %.1f m %s', A.elev, iff(strcmp(A.src, '활주로 설정'), '입력', '추정'));
elseif ~isempty(hk)
  H(end + 1) = plot(a, x, hx(idx), '--', 'LineWidth', 1.6, 'Color', [0.85 0.37 0.01]); L{end + 1} = sprintf('%s − 지면 (WGS84 고도 없음)', sigName(G, hk)); hn{end + 1} = L{end};
end
xr = [min(x(isfinite(x))) max(x(isfinite(x)))];
if isfinite(F.len)
  H(end + 1) = plot(a, [0 F.len], [0 0], '-', 'Color', [0.5 0.52 0.55], 'LineWidth', 6); L{end + 1} = sprintf('활주로 (%.0f m)', F.len);
end
if strcmp(type, 'ld') && ~F.noPlan && isfinite(F.len)
  ga = cfgv(c, 'gsAngle'); aim = cfgv(c, 'gsAim'); tg = tand(ga);
  hv = hOf(idx); hmax = max([45; hv(isfinite(hv))]); xa = max(aim - hmax / tg, xr(1));
  H(end + 1) = plot(a, [xa aim], [(aim - xa) * tg, 0], ':', 'Color', [0.63 0.26 0.96], 'LineWidth', 1.5);
  L{end + 1} = sprintf('활공각 %g° (조준점 %g m)', ga, aim);
  info.glideDev = glideDev(F, hOf, e, ga, aim);
end
ptMarks(a, e, type, F, hOf, i0, i1);
xlim(ax(1), [min(xr(1), 0) - 0.03 * diff(xr), xr(2) + 0.03 * diff(xr)]); xlim(a, xlim(ax(1)));
yl = ylim(a); ylim(a, [min(0, yl(1)) yl(2)]);
if isfinite(F.len)                                 % 활주로 양 끝 (EOR)
  for q = 0:1, xe = q * F.len; plot(ax(1), [xe xe], ylim(ax(1)), ':', 'Color', [0.5 0.5 0.5], 'HandleVisibility', 'off'); plot(a, [xe xe], ylim(a), ':', 'Color', [0.5 0.5 0.5], 'HandleVisibility', 'off'); end
end
ftlegend(a, H, L);
xlabel(a, sprintf('진행 거리 [m] (0 = %s, 왼쪽 → 오른쪽으로 진행)', F.name)); ylabel(a, '높이 [m]');
title(a, sprintf('높이 변화 (%s) · %s → %s', strjoin(hn, ' · '), aName, bName));
info.frame = F.check; info.len = F.len; info.hdg = F.hdg; info.width = w; info.planY = ylim(ax(1));
info.range = struct('i0', i0, 'i1', i1, 'from', aName, 'to', bName, 'x0', F.along(i0), 'x1', F.along(i1));
info.rangeMatch = rangeCheck(G, e, type, k, info.range);
info.agl = rmfield(A, 'h');
end

function [F, A, ra, hk, hx, hOf, i0, i1, aName, bName] = sideCtx(D, type, k)
% 이착륙 그림 틀 (HTML profCtxOn): 좌표 F · AGL · 높이 hOf · 그림 구간 [i0, i1] — 측면 그림과 바람 그림이 같이 씀 (v0.66, 검토 F2)
G = D.grid; e = ev(D, type, k);
F = fta_frame(D, type, k, 'draw');                 % v0.67 (검토 F3): 판정 활주로가 없으면 HTML 그림용 활주로 (기록 plotRange.runway)
A = fta_agl(D, type, k);
if isfield(G.v, 'radalt'), ra = fta_si(G, 'radalt'); else, ra = []; end
hk = ''; if isempty(A.h), for kk = {'alt_msl', 'alt_wgs'}, if isfield(G.v, kk{1}), hk = kk{1}; break; end, end, end
if ~isempty(hk)                                    % WGS84 고도가 없을 때만: 고도 − 지면 (이륙·접지 순간 고도 − RA)
  r0 = refIdx(e, type); al = fta_si(G, hk); g0 = al(r0); if ~isempty(ra) && isfinite(ra(r0)), g0 = g0 - ra(r0); end
  hx = al - g0;
elseif ~isempty(A.h), hx = A.h; else, hx = NaN(G.N, 1);
end
hOf = hx; if ~isempty(ra), m = isfinite(ra); hOf(m) = ra(m); end
[i0, i1, aName, bName] = profRange(D, e, type, k, F, hOf);
end

function ok = rangeCheck(G, e, type, k, R)
% v0.65 (안 H): HTML 이 분석 기록에 남긴 그림 구간 plotRange 와 이 그림의 구간을 대조. 다르면 경고, 옛 기록(plotRange 없음)은 [] (대조 안 함)
ok = [];
if ~isfield(e, 'plotRange') || ~isstruct(e.plotRange) || ~isfield(e.plotRange, 't0'), return; end
P = e.plotRange; tol = 1.5 * G.dt; d = [];
t0 = numOr(P.t0); t1 = numOr(P.t1);
if ~strcmp(P.from, R.from), d{end + 1} = sprintf('시작 "%s" ≠ HTML "%s"', R.from, P.from); end
if ~strcmp(P.to, R.to), d{end + 1} = sprintf('끝 "%s" ≠ HTML "%s"', R.to, P.to); end
if ~(abs(G.t(R.i0) - t0) <= tol), d{end + 1} = sprintf('시작 %.2f s ≠ HTML %.2f s', G.t(R.i0), t0); end
if ~(abs(G.t(R.i1) - t1) <= tol), d{end + 1} = sprintf('끝 %.2f s ≠ HTML %.2f s', G.t(R.i1), t1); end
ok = isempty(d);
if ~ok, warning('fta:plotRange', '%s #%d 그림 구간이 HTML 과 다릅니다: %s', iff(strcmp(type, 'to'), '이륙', '착륙'), k, strjoin(d, ' · ')); end
end

function v = numOr(x), if isnumeric(x) && ~isempty(x), v = double(x); else, v = NaN; end, end

function [a, b, aName, bName] = profRange(D, e, type, k, F, hOf)
% HTML profRange 와 같음 (EOR ± 216 m, 없으면 높이 15 m, 300 s 안에서 찾음)
G = D.grid; N = G.N; lim = round(300 / G.dt); EOR = 216; H15 = 15; rwy = isfinite(F.len) && ~F.noPlan;
if strcmp(type, 'to')
  a = e.rollStart.i; aName = '이륙시작';
  if isfield(e, 'takeoffInfo') && isstruct(e.takeoffInfo) && isfield(e.takeoffInfo, 't0') && isnumeric(e.takeoffInfo.t0) && ~isempty(e.takeoffInfo.t0) && isfinite(e.takeoffInfo.t0)
    [~, a] = min(abs(G.t - e.takeoffInfo.t0));
    if isfield(e.takeoffInfo, 'from') && strcmp(e.takeoffInfo.from, '브레이크 해제'), aName = '이륙대기'; end
  end
  AT = atoSeg(D, e, type); if ~isempty(AT), a = AT(1); aName = '자동이륙 시작'; end
  L = e.liftoff.i;
  if rwy
    for i = L:min(N, L + lim), if isfinite(F.along(i)) && F.along(i) >= F.len + EOR, b = i; bName = sprintf('반대쪽 EOR + %d m', EOR); return; end, end
  end
  b = NaN;
  for i = L:min(N, L + lim), if isfinite(hOf(i)) && hOf(i) >= H15, b = i; break; end, end
  if isfinite(b), bName = sprintf('높이 %d m%s', H15, iff(rwy, ' (EOR + 216 m 전에 자료 끝)', ''));
  elseif isfinite(e.complete.i), b = e.complete.i; bName = '이륙완료';
  else, b = L; bName = '이륙';
  end
  return;
end
Td = e.touchdown.i; W = fta_acwind(D, 'ld', k); b = W.i1; bName = W.to;
if strcmp(bName, '완전 정지'), bName = '정지'; end
if rwy
  for i = Td:-1:max(2, Td - lim + 1)
    q = F.along(i); r = F.along(i - 1);
    if isfinite(q) && isfinite(r) && q >= -EOR && r < -EOR, a = i; aName = sprintf('진입 EOR − %d m', EOR); return; end
  end
end
a = NaN;
for i = Td - 1:-1:max(1, Td - lim + 1), if isfinite(hOf(i)) && hOf(i) >= H15, a = i; break; end, end
if isfinite(a), aName = sprintf('높이 %d m (EOR − 216 m 지점 못 찾음)', H15);
elseif isfinite(e.gate.i), a = e.gate.i; aName = '접근 기준높이';
else, a = Td; aName = '접지';
end
end

function s = atoSeg(D, e, type)
% HTML atoSeg 와 같음 (v0.63): 이륙(WOW) 순간 또는 그 앞 120 s 안에서 가장 가까운 자동이륙 방식 연속 구간 [a b]. 없으면 []
s = []; G = D.grid;
if ~strcmp(type, 'to') || ~isfield(G.v, 'mode'), return; end
ato = cfgv(D.cfg, 'atoMode', NaN); if ~isfinite(ato), return; end
m = fta_si(G, 'mode'); is = abs(m(:) - ato) < 1e-9; L = e.liftoff.i;
lo = max(1, min(e.rollStart.i, L) - round(120 / G.dt));
j = L; while j >= lo && ~is(j), j = j - 1; end
if j < lo, return; end
a = j; b = j; while a > 1 && is(a - 1), a = a - 1; end
while b < G.N && is(b + 1), b = b + 1; end
s = [a b];
end

function ptMarks(a, e, type, F, h, i0, i1)
P = pts(e, type);
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.i) || p.i < i0 || p.i > i1, continue; end
  if isempty(h), y = F.cross(p.i); else, y = h(p.i); end
  plot(a, F.along(p.i), y, P{q, 3}, 'MarkerSize', 9, 'MarkerFaceColor', P{q, 4}, 'Color', 'k');
  text(F.along(p.i), y, ['  ' P{q, 2}], 'Parent', a, 'FontSize', 9, 'VerticalAlignment', 'bottom');
end
end

function d = glideDev(F, h, e, ga, aim)
% 접근 기준높이 ~ 접지 사이 활공각 대비 높이 차이 (RMS·최대)
d = struct('rms', NaN, 'max', NaN);
a0 = e.gate.i; a1 = e.touchdown.i;
if ~isfinite(a0) || ~isfinite(a1) || a1 <= a0, return; end
x = F.along(a0:a1); y = h(a0:a1); r = y - (aim - x) * tand(ga); r = r(isfinite(r));
if ~isempty(r), d.rms = sqrt(mean(r .^ 2)); [~, j] = max(abs(r)); d.max = r(j); end
end

% =============================================================================
% 바람 (AC 25-7D 9.5.2.3: 구간 평균 · 돌풍, 10 m 보정 — fta_acwind)
%   v0.50 (HTML 과 같음): 풍속 m/s · 정풍/측풍 두 칸 · 대기속도 ÷ 10 (범례 "대기속도 × 10", km/h)
%   착륙은 RALT ÷ 10 (범례 "RALT × 10", m) 도 · 분석 설정의 바람 제한치(wlHead · wlTail · wlCross, m/s, 0 = 없음) 빨간 선
%   info.wind · info.ac 값은 예전처럼 km/h (분석 기록과 비교)
function info = drawWind(parent, D, type, k, info)
G = D.grid; c = D.cfg; e = ev(D, type, k);
X = fta_evtaxis(D, type, k); i0 = X.i0; i1 = X.i1;   % v0.66 (검토 F2): HTML 처럼 경로 · 높이 그림과 같은 구간, v0.77: 공통 시간축
info.range = struct('i0', i0, 'i1', i1, 'from', X.from, 'to', X.to); info.xaxis = X;
info.rangeMatch = rangeCheck(G, e, type, k, info.range);
W = fta_acwind(D, type, k);
idx = (i0:i1)'; t0 = X.t0; x = G.t(idx) - t0;
ax = mkAxes(parent, 2, 1);
for a = ax, P0 = get(a, 'Position'); set(a, 'Position', [P0(1) P0(2) P0(3) - 0.2 P0(4)]); end      % v0.78: 오른쪽 여백 = 범례
K = 1 / 3.6;                                                 % km/h → m/s
lab = {'정풍 [m/s, 10 m] (+ 앞에서, − = 배풍)', '측풍 [m/s, 10 m] (+ 오른쪽에서)'};
Y = {W.head, W.cross}; M = [W.headMean, W.crossMean];
ak = ''; for q = {'cas', 'eas', 'tas'}, if isfield(G.v, q{1}), ak = q{1}; break; end, end
if ~isempty(ak), air = fta_si(G, ak) * 3.6 / 10; else, air = []; end
if strcmp(type, 'ld') && isfield(G.v, 'radalt'), ral = fta_si(G, 'radalt') / 10; else, ral = []; end
LIM = {cfgv(c, 'wlHead'), 1, '정풍 제한'; -cfgv(c, 'wlTail'), 1, '배풍 제한'; cfgv(c, 'wlCross'), 2, '측풍 제한'; -cfgv(c, 'wlCross'), 2, ''};
info.limits = [];
for q = 1:2
  a = ax(q); hold(a, 'on'); grid(a, 'on'); box(a, 'on'); H = []; L = {};
  if any(isfinite(Y{q}(idx)))
    H(end + 1) = plot(a, x, Y{q}(idx) * K, 'LineWidth', 1.6, 'Color', [0.1 0.45 0.91]); L{end + 1} = srcName(iff(q == 1, W.headSrc, W.crossSrc)); %#ok<AGROW>
  end
  if q == 1 && ~strcmp(W.headSrc, 'tg') && any(isfinite(W.tg(idx)))
    H(end + 1) = plot(a, x, W.tg(idx) * K, ':', 'LineWidth', 1.6, 'Color', [0.09 0.5 0.22]); L{end + 1} = 'TAS − GS (활주)'; %#ok<AGROW>
  end
  if q == 2 && any(isfinite(W.gustSeries))
    H(end + 1) = plot(a, x, W.gustSeries(idx) * K, '--', 'LineWidth', 1.3, 'Color', [0.63 0.26 0.96]); L{end + 1} = sprintf('%g s 가운데 이동평균 (돌풍)', W.gustSec); %#ok<AGROW>
  end
  if ~isempty(air) && any(isfinite(air(idx)))
    H(end + 1) = plot(a, x, air(idx), '-', 'LineWidth', 1.1, 'Color', [0.2 0.2 0.2]); L{end + 1} = sprintf('대기속도 × 10 (%s, km/h)', upper(ak)); %#ok<AGROW>
  end
  if ~isempty(ral) && any(isfinite(ral(idx)))
    H(end + 1) = plot(a, x, ral(idx), '--', 'LineWidth', 1.1, 'Color', [0.09 0.5 0.22]); L{end + 1} = 'RALT × 10 (m)'; %#ok<AGROW>
  end
  plot(a, [x(1) x(end)], [0 0], '-', 'Color', [0.5 0.5 0.5]);
  yl = ylim(a);
  for r = 1:size(LIM, 1)
    v = LIM{r, 1}; if LIM{r, 2} ~= q || ~(abs(v) > 0), continue; end
    yl = [min(yl(1), v - 1), max(yl(2), v + 1)];
    info.limits(end + 1) = v;
  end
  ylim(a, yl);
  for r = 1:size(LIM, 1)
    v = LIM{r, 1}; if LIM{r, 2} ~= q || ~(abs(v) > 0), continue; end
    plot(a, [x(1) x(end)], [v v], '-', 'Color', [1 0.23 0.19], 'LineWidth', 1.6, 'HandleVisibility', 'off');
    nm = LIM{r, 3}; if isempty(nm), nm = '측풍 제한'; end
    text(x(end), v, sprintf('%s %+g m/s ', nm, v), 'Parent', a, 'Color', [1 0.23 0.19], 'FontSize', 9, 'HorizontalAlignment', 'right', 'VerticalAlignment', iff(v > 0, 'bottom', 'top'));
  end
  ftxaxis(a, X, q == 2);
  acBand(a, W, G, t0, M(q) * K, D, 'm/s', X.xr);
  tMarks(a, e, type, t0, X.xr);
  ylabel(a, lab{q});
  if isempty(H)
    text(0.5, 0.5, '바람을 구할 자료가 없습니다 (풍속·풍향 열, 또는 TAS·GS·기수방위)', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
  else
    ap = get(a, 'Position'); ftlegend(a, H, L, 'Out', ap(2) + ap(4));
  end
  info.legend{q} = L;
end
info.limits = sort(info.limits);
info.xrange = X.xr;
title(ax(1), evTitle(D, type, k, sprintf('바람 성분 (m/s, 10 m 보정, 기준 방위 %s). AC 25-7D 평균 측풍 %s, 돌풍 포함 %s', num2strNaN(W.hdg, '%.0f°'), ...
  num2strNaN(W.crossMean * K, '%.1f m/s'), num2strNaN(abs(W.gust) * K, '%.1f m/s'))));
title(ax(2), sprintf('평균 구간 %s → %s (%.1f s)', W.from, W.to, W.t1 - W.t0));
P = pts(e, type); info.wind = struct('point', {}, 'head', {}, 'cross', {});
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.i), continue; end
  info.wind(end + 1) = struct('point', P{q, 2}, 'head', W.head(p.i), 'cross', W.cross(p.i));
end
info.ac = rmfield(W, {'head', 'cross', 'tg', 'gustSeries'});
end

function acBand(a, W, G, t0, m, D, unit, xr)
% AC 25-7D 평균 구간 띠 · 평균 선 (unit = 'm/s' 면 m 은 이미 m/s, xr = 그림 가로 범위면 그 안으로 자름 — HTML 과 같음)
if nargin < 7, unit = ''; end
yl = ylim(a); xa = G.t(W.i0) - t0; xb = G.t(W.i1) - t0;
if nargin >= 8, xa = max(xa, xr(1)); xb = min(xb, xr(2)); if ~(xb > xa), return; end, end
patch([xa xb xb xa], [yl(1) yl(1) yl(2) yl(2)], [0.63 0.26 0.96], 'FaceAlpha', 0.07, 'EdgeColor', 'none', 'Parent', a, 'HandleVisibility', 'off');
if isfinite(m)
  plot(a, [xa xb], [m m], '-', 'Color', [0.48 0.12 0.64], 'LineWidth', 2, 'HandleVisibility', 'off');
  if strcmp(unit, 'm/s'), tx = sprintf('평균 %.1f m/s', m); else, tx = wTxt(D, m, '평균 '); end
  dy = 0.03 * diff(yl);
  text(xb, m + dy, [tx ' '], 'Parent', a, 'Color', [0.48 0.12 0.64], 'FontSize', 9, 'FontWeight', 'bold', 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom', 'BackgroundColor', [1 1 1], 'Margin', 1);
end
ylim(a, yl);
end

function s = srcName(src)
switch src
  case 'meas', s = '풍속·풍향 열 (측정)';
  case 'est', s = '기체 계산 바람';
  case 'tg', s = 'TAS − GS';
  otherwise, s = '';
end
end

% =============================================================================
% 이륙 성능 해석
function info = drawPerfTO(parent, D, k, info)
G = D.grid; e = D.takeoffs(k); c = D.cfg;
R = e.rollStart.i; Lf = e.liftoff.i; C = e.complete.i;
X = fta_evtaxis(D, 'to', k); info.xaxis = X; T0 = X.t0;          % v0.77: 시간 칸은 모두 공통 시간축 (자료는 그 구간보다 넓게 읽어 둠)
i0 = max(1, min(R - nrows(G, 5), X.i0)); i1 = min(G.N, max([Lf + nrows(G, 15), C + nrows(G, 15), X.i1])); idx = (i0:i1)';
t = G.t(idx) - T0;
gs = fta_si(G, 'gs');
[h, hname] = evheight(D, e, 'to');
ax = mkAxes(parent, 2, 3);
% (1) 속도
a = ax(1); hold(a, 'on'); grid(a, 'on'); box(a, 'on'); H = []; L = {};
H(end + 1) = plot(a, t, gs(idx) * 3.6, 'LineWidth', 1.6, 'Color', sigc('gs'), 'DisplayName', 'GS'); L{end + 1} = 'GS';
for kk = {'cas', 'eas'}, if isfield(G.v, kk{1}), x = fta_si(G, kk{1}); H(end + 1) = plot(a, t, x(idx) * 3.6, dsh(numel(H) + 1), 'LineWidth', 1.6, 'Color', sigc(kk{1}), 'DisplayName', upper(kk{1})); L{end + 1} = upper(kk{1}); end, end
Sp = fta_speeds(D, 'to', k);                                  % v0.60: 속도 · 가속도 숫자는 fta_speeds (HTML evSpeeds 와 같은 정의)
rot = struct('i', Sp.iR, 'rate', Sp.rate, 'v', Sp.vr, 't', Sp.tR, 'src', Sp.src);
info.rotation = rot; info.vlof = Sp.vlof; info.v15 = Sp.v15;
ftxaxis(a, X); tMarks(a, e, 'to', T0, X.xr);
if isfinite(rot.v), plot(a, rot.t - T0, rot.v, 'o', 'MarkerFaceColor', 'g', 'Color', 'k'); text(rot.t - T0, rot.v, sprintf('  Vr %.0f%s', rot.v, iff(strcmp(rot.src, 'GS'), ' (GS)', '')), 'Parent', a, 'FontSize', 9); end
text(G.t(Lf) - T0, spd(G, Lf), vLab(G, 'Vlof', Lf), 'Parent', a, 'FontSize', 9);
ftlegend(a, H, L); ylabel(a, '속도 [km/h]'); title(a, '속도 – 시간 (Vr 회전 · Vlof 이륙)');
% (2) 피치
a = ax(2); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
if isfield(G.v, 'pitch')
  q = pitchRate(G);
  h1 = plot(a, t, G.v.pitch(idx), 'LineWidth', 1.6, 'Color', sigc('pitch'), 'DisplayName', '피치각'); h2 = plot(a, t, q(idx), '--', 'LineWidth', 1.1, 'Color', sigc('q'), 'DisplayName', '피치 속도');
  if isfinite(rot.i), plot(a, G.t(rot.i) - T0, G.v.pitch(rot.i), 'o', 'MarkerFaceColor', 'g', 'Color', 'k'); end
  info.pitchLof = G.v.pitch(Lf);
  ftxaxis(a, X); tMarks(a, e, 'to', T0, X.xr);
  ftlegend(a, [h1 h2], {'피치각 [°]', '피치 속도 [°/s]'});   % 범례는 마지막에 (Octave 자동 갱신 오류)
else
  text(0.5, 0.5, '피치각 열이 없습니다', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
end
title(a, sprintf('피치각 – 시간 (회전 %s, 이륙 피치 %s)', num2strNaN(rot.rate, '%.1f °/s'), num2strNaN(getf(info, 'pitchLof'), '%.1f°')));
% (3) 높이–거리
a = ax(3); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
dist = cumGS(gs, G.dt, R, idx);
plot(a, dist, h(idx), 'LineWidth', 1.6);
hh = cfgv(c, 'toHeight'); plot(a, [min(dist) max(dist)], [hh hh], ':', 'Color', [0.4 0.4 0.4]);
dL = dist(Lf - i0 + 1); plot(a, [dL dL], ylim(a), '--', 'Color', [0.91 0.44 0.04]);
info.groundRoll = e.rollGS; info.airDist = e.totalGS - e.rollGS;
text(dL / 2, hh, sprintf('지상 %.0f m', e.rollGS), 'Parent', a, 'HorizontalAlignment', 'center', 'VerticalAlignment', 'bottom', 'FontSize', 9);
if isfinite(info.airDist), text(dL + info.airDist / 2, hh, sprintf('공중 %.0f m', info.airDist), 'Parent', a, 'HorizontalAlignment', 'center', 'VerticalAlignment', 'bottom', 'FontSize', 9); end
xlim(a, [min(0, min(dist)) max(dist)]);
xlabel(a, '이륙시작부터 거리 [m]'); ylabel(a, ['높이 [m] (' hname ')']); title(a, sprintf('높이 – 거리 (%g m 까지 %.0f m)', hh, e.totalGS));
% (4) 가속도–속도
a = ax(4); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
acc = Sp.acc; rr = Sp.accRows;                            % 출발·이륙 순간의 평활 끝 효과 뺀 행 (fta_speeds)
h1 = plot(a, gs(rr) * 3.6, acc(rr), '.', 'MarkerSize', 6);
ok = isfinite(gs(rr)) & isfinite(acc(rr)) & gs(rr) * 3.6 > 10;
if isfinite(Sp.accMean)
  pf = Sp.accFit; xx = [min(gs(rr(ok))) max(gs(rr(ok)))] * 3.6;
  h2 = plot(a, xx, polyval(pf, xx), 'r-', 'LineWidth', 1.6);
  info.accFit = pf; info.accMean = Sp.accMean;
  ftlegend(a, [h1 h2], {'활주 중 (GS > 10 km/h)', sprintf('직선 맞춤: a = %.3f %+.5f·V', pf(2), pf(1))});
end
xlabel(a, '대지속도 [km/h]'); ylabel(a, '가속도 [m/s^2]');
title(a, sprintf('가속도 – 속도 (평균 %s)', num2strNaN(getf(info, 'accMean'), '%.2f m/s^2')));
% (5) 거리–시간
a = ax(5); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
plot(a, t, dist, 'LineWidth', 1.6); ftxaxis(a, X); tMarks(a, e, 'to', T0, X.xr);
ylabel(a, '거리 [m]'); title(a, sprintf('거리 – 시간 (지상활주 %.1f s)', e.rollTime));
% (6) 바람
windPanel(ax(6), D, 'to', k, idx, X);
ftxaxis(ax(2), X);
suptitle_(ax(1), evTitle(D, 'to', k, '이륙 성능 해석'));
end

% =============================================================================
% 착륙 성능 해석
function info = drawPerfLD(parent, D, k, info)
G = D.grid; e = D.landings(k); c = D.cfg;
Td = e.touchdown.i; A = e.gate.i; E = e.rollEnd.i;
i0 = max(1, Td - nrows(G, 40)); if isfinite(A), i0 = max(1, min(i0, A - nrows(G, 10))); end
i1 = min(G.N, max([Td + nrows(G, 5), E]) + nrows(G, 5));
X = fta_evtaxis(D, 'ld', k); info.xaxis = X; T0 = X.t0;          % v0.77: 시간 칸은 모두 공통 시간축
i0 = max(1, min(i0, X.i0)); i1 = min(G.N, max(i1, X.i1)); idx = (i0:i1)';
t = G.t(idx) - T0;
gs = fta_si(G, 'gs');
[h, hname] = evheight(D, e, 'ld');
F = fta_frame(D, 'ld', k);
ax = mkAxes(parent, 2, 3);
% (1) 접근 경로
a = ax(1); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
x = F.along(idx); plot(a, x, h(idx), 'LineWidth', 1.6);
ga = cfgv(c, 'gsAngle'); aim = cfgv(c, 'gsAim');
if ~F.noPlan
  hm = max(h(idx(isfinite(h(idx))))); xa = aim - hm / tand(ga);
  plot(a, [xa aim], [hm 0], ':', 'Color', [0.63 0.26 0.96], 'LineWidth', 1.5);
  info.glideDev = glideDev(F, h, e, ga, aim);
end
ptMarks(a, e, 'ld', F, h, 1, G.N);
xlabel(a, sprintf('진행 거리 [m] (0 = %s)', F.name)); ylabel(a, ['높이 [m] (' hname ')']);
title(a, sprintf('접근 경로 (활공각 %g°, 조준점 %g m)', ga, aim));
% (2) 강하율
a = ax(2); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
sink = -cderiv(nmovmean(h, nrows(G, 0.5)), G.dt);
hs1 = plot(a, t, sink(idx), 'LineWidth', 1.6);
sc = cfgv(c, 'sinkCaution'); sw = fta_sink_limit(c);
hs2 = plot(a, [t(1) t(end)], [sc sc], '--', 'Color', [0.95 0.6 0], 'LineWidth', 1.4); hs3 = plot(a, [t(1) t(end)], [sw sw], '--', 'Color', [0.85 0.19 0.15], 'LineWidth', 1.4);
plot(a, 0, e.sink, 'o', 'MarkerFaceColor', 'r', 'Color', 'k');
text(0, e.sink, sprintf('  접지 %.2f m/s', e.sink), 'Parent', a, 'FontSize', 9);
ftxaxis(a, X); ylim(a, [-1 max(sw * 1.3, e.sink * 1.3)]);
tMarks(a, e, 'ld', T0, X.xr);
ftlegend(a, [hs1 hs2 hs3], {'강하율 (높이 미분, 0.5 s 평활)', sprintf('주의 %.2f', sc), sprintf('부적합 %.2f', sw)});
ylabel(a, '강하율 [m/s]'); title(a, '강하율 – 시간 (플레어)');
info.sinkTd = e.sink;
% (3) 속도
a = ax(3); hold(a, 'on'); grid(a, 'on'); box(a, 'on'); H = []; L = {};
H(end + 1) = plot(a, t, gs(idx) * 3.6, 'LineWidth', 1.6, 'Color', sigc('gs'), 'DisplayName', 'GS'); L{end + 1} = 'GS';
for kk = {'cas', 'eas'}, if isfield(G.v, kk{1}), xx = fta_si(G, kk{1}); H(end + 1) = plot(a, t, xx(idx) * 3.6, dsh(numel(H) + 1), 'LineWidth', 1.6, 'Color', sigc(kk{1}), 'DisplayName', upper(kk{1})); L{end + 1} = upper(kk{1}); end, end
ftxaxis(a, X); tMarks(a, e, 'ld', T0, X.xr);
text(0, spd(G, Td), vLab(G, 'Vtd', Td), 'Parent', a, 'FontSize', 9);
ftlegend(a, H, L); ylabel(a, '속도 [km/h]'); title(a, '속도 – 시간');
% (4) 피치 또는 nz
a = ax(4); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
if isfield(G.v, 'nz')
  plot(a, t, G.v.nz(idx), 'LineWidth', 1.6); ylabel(a, 'nz [g]');
  w = max(1, Td - nrows(G, 0.5)):min(G.N, Td + nrows(G, 1)); info.nzPeak = max(G.v.nz(w));
  nzH = cfgv(c, 'nzHard');                                % 설정의 하드랜딩 의심 기준 (기본 1.7 g)
  title(a, sprintf('수직 하중 – 시간 (접지 최대 %.2f g, %.2g g 이상 하드랜딩 의심)', info.nzPeak, nzH));
  plot(a, [t(1) t(end)], [nzH nzH], '--', 'Color', [0.85 0.19 0.15]);
elseif isfield(G.v, 'pitch')
  plot(a, t, G.v.pitch(idx), 'LineWidth', 1.6); ylabel(a, '피치각 [°]');
  info.pitchTd = G.v.pitch(Td);
  plot(a, 0, info.pitchTd, 'o', 'MarkerFaceColor', 'r', 'Color', 'k');
  title(a, sprintf('피치각 – 시간 (접지 %.1f°)', info.pitchTd));
else
  text(0.5, 0.5, '피치각·nz 열이 없습니다', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
end
ftxaxis(a, X); tMarks(a, e, 'ld', T0, X.xr);
% (5) 감속도–속도
a = ax(5); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
Sp = fta_speeds(D, 'ld', k);                                  % v0.60: 감속도는 fta_speeds
if ~isempty(Sp.decRows)
  rr = Sp.decRows; plot(a, gs(rr) * 3.6, Sp.dec(rr), '.', 'MarkerSize', 6);
  if isfinite(Sp.decMean), info.decMean = Sp.decMean; info.decMax = Sp.decMax; end
  set(a, 'XDir', 'reverse');
end
info.vtd = Sp.vtd;
xlabel(a, '대지속도 [km/h] (오른쪽 → 왼쪽 시간 진행)'); ylabel(a, '감속도 [m/s^2]');
title(a, sprintf('감속도 – 속도 (평균 %s, 최대 %s)', num2strNaN(getf(info, 'decMean'), '%.2f'), num2strNaN(getf(info, 'decMax'), '%.2f m/s^2')));
% (6) 바람
windPanel(ax(6), D, 'ld', k, idx, X);
info.airDist = NaN;
if isfinite(A), info.airDist = fta_gs_distance(gs, G.dt, A, Td, cfgv(c, 'gsBridge')); end
info.landingDist = info.airDist + e.rollGS;
suptitle_(ax(1), evTitle(D, 'ld', k, sprintf('착륙 성능 해석 (기준높이~접지 %s, 착륙활주 %.0f m)', num2strNaN(info.airDist, '%.0f m'), e.rollGS)));
end

function windPanel(a, D, type, k, idx, X)
G = D.grid; W = fta_acwind(D, type, k); t0 = X.t0; x = G.t(idx) - t0;
hold(a, 'on'); grid(a, 'on'); box(a, 'on'); H = []; L = {};
if any(isfinite(W.head(idx))), H(end + 1) = plot(a, x, W.head(idx), 'LineWidth', 1.6, 'Color', sigc('head'), 'DisplayName', '정풍'); L{end + 1} = '정풍'; end
if any(isfinite(W.cross(idx))), H(end + 1) = plot(a, x, W.cross(idx), 'LineWidth', 1.6, 'Color', sigc('cross'), 'DisplayName', '측풍'); L{end + 1} = '측풍 (+ 오른쪽에서)'; end
if any(isfinite(W.gustSeries(idx))), H(end + 1) = plot(a, x, W.gustSeries(idx), '--', 'LineWidth', 1.1, 'Color', [0.63 0.26 0.96]); L{end + 1} = sprintf('측풍 %g s 이동평균', W.gustSec); end
plot(a, [x(1) x(end)], [0 0], '-', 'Color', [0.5 0.5 0.5]);
if isempty(H), text(0.5, 0.5, '바람 자료 없음', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
else
  ftxaxis(a, X); acBand(a, W, G, t0, W.crossMean, D, 'km/h', X.xr);
  ftlegend(a, H, L);
end
ftxaxis(a, X); ylabel(a, '바람 [km/h, 10 m]');
title(a, sprintf('바람 (AC 25-7D 구간: 정풍 %s · 측풍 %s · 돌풍 %s km/h)', num2strNaN(W.headMean, '%.1f'), num2strNaN(W.crossMean, '%.1f'), num2strNaN(W.gust, '%.1f')));
end

% =============================================================================
% 접지점 분산 (HTML tdDispersion 과 같은 정의)
function info = drawDisp(parent, Ds, info)
c = Ds{1}.cfg; aim = cfgv(c, 'gsAim'); bl = cfgv(c, 'tdBoxAlong'); bc = cfgv(c, 'tdBoxCross');
P = zeros(0, 2); lab = {};
for d = 1:numel(Ds)
  D = Ds{d};
  for j = 1:numel(D.landings)
    p = D.landings(j).touchdown;
    if isfinite(p.along) && isfinite(p.cross), P(end + 1, :) = [p.along p.cross]; lab{end + 1} = sprintf('%s #%d', tiNo(D), D.landings(j).k); end %#ok<AGROW>
  end
end
ax = mkAxes(parent, 1, 1); a = ax(1); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
patch([aim - bl, aim + bl, aim + bl, aim - bl], [-bc -bc bc bc], [0.09 0.5 0.22], 'FaceAlpha', 0.08, 'EdgeColor', [0.09 0.5 0.22], 'LineStyle', '--', 'Parent', a);
plot(a, [min(0, aim - 2 * bl), aim + 2 * bl], [0 0], '-', 'Color', [0.55 0.55 0.55]);
info.n = size(P, 1); info.inside = NaN; info.mean = [NaN NaN]; info.sd = [NaN NaN];
if info.n
  in = abs(P(:, 1) - aim) <= bl & abs(P(:, 2)) <= bc;
  plot(a, P(in, 1), P(in, 2), 'x', 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.09 0.5 0.22]);
  plot(a, P(~in, 1), P(~in, 2), 'x', 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.85 0.19 0.15]);
  for q = 1:info.n, text(P(q, 1), P(q, 2), ['  ' lab{q}], 'Parent', a, 'FontSize', 9, 'VerticalAlignment', 'bottom'); end
  info.inside = 100 * mean(in); info.mean = mean(P, 1);
  if info.n > 1, info.sd = std(P, 0, 1); plot(a, info.mean(1), info.mean(2), 'o', 'MarkerSize', 12, 'LineWidth', 2, 'Color', [0.1 0.45 0.91]); end
  if info.n > 2
    th = linspace(0, 2 * pi, 100);
    plot(a, info.mean(1) + 2 * info.sd(1) * cos(th), info.mean(2) + 2 * info.sd(2) * sin(th), '--', 'Color', [0.1 0.45 0.91]);
  end
end
xlabel(a, '활주로 시단부터 거리 [m]'); ylabel(a, '중심선 편차 [m] (오른쪽 +)');
title(a, sprintf('접지점 분산: %d 회, 목표 상자(조준점 %g ± %g m, ± %g m) 안 %s', info.n, aim, bl, bc, num2strNaN(info.inside, '%.0f %%')));
end

% =============================================================================
% 계산 도움

function q = pitchRate(G), q = cderiv(nmovmean(G.v.pitch, nrows(G, 0.3)), G.dt); end

function [v, nm] = spd(G, i)
% HTML asSrc 와 같은 순서: CAS → EAS → (대기속도가 없으면) GS
nm = 'GS';
for k = {'cas', 'eas'}, if isfield(G.v, k{1}), nm = upper(k{1}); break; end, end
x = fta_si(G, lower(nm)); v = x(i) * 3.6;
end
function s = vLab(G, nm, i)
[v, src] = spd(G, i); s = sprintf('  %s %.0f%s', nm, v, iff(strcmp(src, 'GS'), ' (GS)', ''));
end

function d = cumGS(gs, dt, base, idx)
s = gs(idx); ok = isfinite(s);
if sum(ok) >= 2, s = interp1(find(ok), s(ok), (1:numel(s))', 'linear', 'extrap'); end
d = [0; cumsum((s(1:end - 1) + s(2:end)) / 2 * dt)];
d = d - d(base - idx(1) + 1);
end


function [i0, i1] = win(G, e, type)
if strcmp(type, 'to')
  a = e.rollStart.i; b = max([e.liftoff.i, e.complete.i]);
  i0 = max(1, a - nrows(G, 10)); i1 = min(G.N, b + nrows(G, 15));
else
  a = e.touchdown.i - nrows(G, 40); if isfinite(e.gate.i), a = min(a, e.gate.i - nrows(G, 10)); end
  b = e.rollEnd.i; if ~isfinite(b), b = e.touchdown.i + nrows(G, 20); end
  i0 = max(1, a); i1 = min(G.N, b + nrows(G, 10));
end
end

function e = ev(D, type, k)
if strcmp(type, 'to'), L = D.takeoffs; else, L = D.landings; end
if k < 1 || k > numel(L), error('fta:event', '%s #%d 이 없습니다.', iff(strcmp(type, 'to'), '이륙', '착륙'), k); end
e = L(k);
end

function i = refIdx(e, type), if strcmp(type, 'to'), i = e.liftoff.i; else, i = e.touchdown.i; end, end

function P = pts(e, type)
if strcmp(type, 'to')
  S = ftstyle().pt; P = {e.rollStart, '이륙시작', '^', S.rollStart; e.liftoff, '이륙', 'd', S.liftoff; e.complete, '이륙완료', 'p', S.complete};
else
  S = ftstyle().pt; P = {e.gate, '접근 기준높이', 'v', S.gate; e.touchdown, '접지', 'o', S.touchdown; e.rollEnd, '활주 끝', 's', S.rollEnd};
end
end

function tMarks(a, e, type, t0, xr)
% 지점 세로 선 + 이름표 (v0.76: 흰 바탕 · 가까우면 아래 줄, ftmarks). xr = 그림 가로 범위면 그 밖 지점은 뺌 (v0.66, HTML 과 같음)
P = pts(e, type); x = []; L = {}; C = zeros(0, 3);
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.t), continue; end
  if nargin >= 5 && (p.t - t0 < xr(1) || p.t - t0 > xr(2)), continue; end
  x(end + 1) = p.t - t0; L{end + 1} = P{q, 2}; C(end + 1, :) = P{q, 4}; %#ok<AGROW>
end
ftmarks(a, x, L, C, ':');
end

function R = runways(D)
R = struct('la1', {}, 'lo1', {}, 'la2', {}, 'lo2', {}, 'label', {});
if ~isfield(D.cfg, 'runways'), return; end
L = D.cfg.runways; if isstruct(L), L = num2cell(L); end
for q = 1:numel(L)
  r = L{q}; v = cellfun(@(f) fnum(r, f), {'lat1', 'lon1', 'lat2', 'lon2'});
  if all(isfinite(v)), R(end + 1) = struct('la1', v(1), 'lo1', v(2), 'la2', v(3), 'lo2', v(4), 'label', fstr(r, 'name')); end %#ok<AGROW>
end
end

% --- 그림 틀 ------------------------------------------------------------------
function ax = mkAxes(parent, nr, nc, cells)
% parent 안에 축 나눠 만들기 (subplot 대신: uipanel 안에서도 MATLAB·Octave 같게)
if nargin < 4, cells = num2cell(1:nr * nc); end
ax = zeros(1, numel(cells));
mL = 0.07; mR = 0.02; mB = 0.08; mT = 0.09; gx = 0.06; gy = 0.11;          % v0.76: 위 0.06 → 0.09 (맨 위 시험 정보 줄)
w = (1 - mL - mR - gx * (nc - 1)) / nc; h = (1 - mB - mT - gy * (nr - 1)) / nr;
for q = 1:numel(cells)
  s = cells{q}; r = ceil(s / nc); c = s - (r - 1) * nc;           % 여러 칸이면 묶음
  c0 = min(c); c1 = max(c); r0 = min(r); r1 = max(r);
  x = mL + (c0 - 1) * (w + gx); y = 1 - mT - r1 * h - (r1 - 1) * gy;
  ax(q) = axes('Parent', parent, 'Units', 'normalized', 'Position', [x, y, (c1 - c0 + 1) * w + (c1 - c0) * gx, (r1 - r0 + 1) * h + (r1 - r0) * gy], 'FontSize', 10);
end
end

function clearParent(p)
ch = allchild(p);
for q = 1:numel(ch)
  try
    if strcmp(get(ch(q), 'Tag'), 'ftstamp') || (~strcmp(get(ch(q), 'Type'), 'uimenu') && ~strcmp(get(ch(q), 'Type'), 'uitoolbar') && ~strcmp(get(ch(q), 'HandleVisibility'), 'off'))
      delete(ch(q));
    end
  catch
  end
end
end

function suptitle_(a, s)
t = get(a, 'Title'); old = get(t, 'String'); if iscell(old), old = strjoin(old, ' '); end
title(a, {s, old}, 'FontWeight', 'bold');
end

% --- 작은 도움 ----------------------------------------------------------------
function s = evTitle(D, type, k, what)
s = sprintf('%s #%d', iff(strcmp(type, 'to'), '이륙', '착륙'), k);
no = tiNo(D); if ~isempty(no), s = [s ' · ' no]; end
if ~isempty(what), s = [s '  ' what]; end
end
function s = dsh(j)     % 0.77.4: 같은 칸 j 번째 선 모양 = HTML plot.js DASHES (solid · dot · dash · dashdot)
D4 = {'-', ':', '--', '-.'}; s = D4{mod(j - 1, 4) + 1};
end

function c = sigc(k)     % v0.76: 신호별 고정 색 (ftstyle)
S = ftstyle(); if isfield(S.sig, k), c = S.sig.(k); else, c = [0.35 0.35 0.38]; end
end
function s = tiNo(D), s = ''; if isfield(D, 'testInfo') && isstruct(D.testInfo) && isfield(D.testInfo, 'no'), s = D.testInfo.no; end, end
function s = sigName(G, k), s = k; if isfield(G, 'head') && isfield(G.head, k), s = regexprep(G.head.(k), '\[[^\]]*\]$', ''); end, end
function v = getf(s, f), v = NaN; if isfield(s, f), v = s.(f); end, end
function s = num2strNaN(x, f), if isfinite(x), s = sprintf(f, x); else, s = '-'; end, end
function s = clockOf(t, D)
off = 0; if isfield(D.cfg, 'tOffset') && isnumeric(D.cfg.tOffset) && ~isempty(D.cfg.tOffset), off = D.cfg.tOffset; end
s = mod(t + off, 86400); s = sprintf('%02d:%02d:%02.0f', floor(s / 3600), floor(mod(s, 3600) / 60), floor(mod(s, 60)));
end
function [k, c, n] = phases()
k = {'taxi', 'to_roll', 'to_air', 'air', 'appr', 'ld_roll', 'unk'};
n = {'지상', '이륙 지상활주', '이륙 상승', '비행', '최종 접근', '착륙 지상활주', '미상'};
c = [0.6 0.63 0.65; 0.91 0.44 0.04; 0.98 0.67 0; 0.26 0.52 0.96; 0.63 0.26 0.96; 0.85 0.19 0.15; 0.75 0.76 0.78];
end
function s = wTxt(D, v, pre)
% 풍속 글: km/h (분석 기록의 풍속 단위가 m/s 면 m/s 도) — v0.43 부터 kt 는 쓰지 않음
if ~isfinite(v), s = '-'; return; end
u = ''; if isfield(D, 'record') && isstruct(D.record) && isfield(D.record, 'criteria') && isstruct(D.record.criteria) && isfield(D.record.criteria, 'windUnit'), u = D.record.criteria.windUnit; end
if strcmp(u, 'm/s'), s = sprintf('%s%.1f m/s (%.1f km/h)', pre, v / 3.6, v); else, s = sprintf('%s%.1f km/h', pre, v); end
end

% =============================================================================
% 이착륙 시간 그래프 (v0.77, HTML 이착륙 탭 시간 그래프 — plot.js EVT_LAYOUT 와 같은 칸 · 같은 좌/우 축, 원본 단위)
function info = drawEvtTs(parent, D, type, k, info)
G = D.grid; e = ev(D, type, k); X = fta_evtaxis(D, type, k); info.xaxis = X;
idx = (X.i0:X.i1)'; x = G.t(idx) - X.t0;
LAY = {'gs', 1, 'L'; 'eas', 1, 'L'; 'radalt', 2, 'L'; 'alt_msl', 2, 'L'; 'vs', 2, 'R'; 'pitch', 3, 'L'; 'aoa', 3, 'R'; ...
  'wow_n', 4, 'L'; 'wow_l', 4, 'L'; 'wow_r', 4, 'L'; 'brake', 4, 'R'; 'mode', 5, 'L'};
S = struct('key', {}, 'panel', {}, 'side', {}, 'name', {}, 'unit', {}, 'y', {});
for q = 1:size(LAY, 1)
  kk = LAY{q, 1}; if ~isfield(G.v, kk), continue; end
  S(end + 1) = struct('key', kk, 'panel', LAY{q, 2}, 'side', LAY{q, 3}, 'name', sigName(G, kk), 'unit', unitOf(G, kk), 'y', G.v.(kk)(idx)); %#ok<AGROW>
end
F = []; try, F = fta_frame(D, type, k, 'draw'); catch, end %#ok<NOCOM>
if ~isempty(F) && isfinite(F.len) && ~F.noPlan          % HTML: 활주로 + 위경도 → 시단 거리 · 중심선 편차
  S(end + 1) = struct('key', 'along', 'panel', 6, 'side', 'L', 'name', [F.name '에서 거리'], 'unit', 'm', 'y', F.along(idx));
  S(end + 1) = struct('key', 'cross', 'panel', 6, 'side', 'R', 'name', '중심선 편차(우+)', 'unit', 'm', 'y', F.cross(idx));
elseif isfield(G.v, 'gs')                                 % 없으면 GS 적분 이동거리 (이륙시작 / 접지 기준)
  if strcmp(type, 'to'), b = e.rollStart.i; else, b = e.touchdown.i; end, gs = fta_si(G, 'gs'); ii = (min(b, X.i0):max(b, X.i1))';
  d = cumGS(gs, G.dt, b, ii); d = d(idx - ii(1) + 1);
  S(end + 1) = struct('key', 'dist', 'panel', 6, 'side', 'L', 'name', iff(strcmp(type, 'to'), '이륙시작 기준 이동거리', '접지 기준 이동거리'), 'unit', 'm', 'y', d);
end
pn = unique([S.panel]); np = numel(pn); info.panels = pn; info.signals = {S.key};
ax = zeros(1, np); gy = 0.022; h = (1 - 0.1 - 0.075 - gy * (np - 1)) / np;      % 칸 사이를 좁게 (시간축 한 줄을 같이 씀)
for p = 1:np, ax(p) = axes('Parent', parent, 'Units', 'normalized', 'Position', [0.07, 1 - 0.1 - p * h - (p - 1) * gy, 0.71, h], 'FontSize', 10); end   % v0.78: 오른쪽 여백 = 범례 (선을 가리지 않게)
ST = ftstyle(); PAL = lines(8); ci = 0;
for p = 1:np
  a = ax(p); hold(a, 'on'); grid(a, 'on'); box(a, 'on'); LG = {}; pj = 0;     % 0.77.4: 선 모양은 칸 전체 차례 (HTML stackPlot 과 같게)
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
      pj = pj + 1; H(end + 1) = plot(b, x, yv, dsh(pj), 'LineWidth', iff(any(strcmp(ss(j).key, {'wow_n', 'wow_l', 'wow_r', 'brake', 'mode'})), 1.4, ST.lw), ...
        'Color', c, 'DisplayName', ss(j).name); %#ok<AGROW>
      L{end + 1} = sprintf('%s%s', ss(j).name, iff(isempty(ss(j).unit), '', [' [' ss(j).unit ']'])); %#ok<AGROW>
    end
    keys = {ss.key};
    if all(ismember(keys, {'wow_n', 'wow_l', 'wow_r', 'brake'})), ylim(b, [-0.2 1.2]); set(b, 'YTick', [0 1]); end
    if any(strcmp(keys, 'mode')), set(b, 'YTick', tk, 'YTickLabel', tl); ylim(b, [-0.4, max(1, numel(tk) - 1) + 0.4]); end
    u = unique({ss.unit}); if numel(u) == 1 && ~isempty(u{1}), ylabel(b, ['[' u{1} ']']); end      % 신호 이름은 범례에
    if sd == 'R', set(b, 'XLim', X.xr); end
    LG(end + 1, :) = {b, H, L, iff(sd == 'R', 'northeast', 'northwest')}; %#ok<AGROW>
  end
  ftxaxis(a, X, p == np);
  if p < np, set(a, 'XTickLabel', {}); end
  evMarks(a, D, e, type, X, p == 1);
  ap = get(a, 'Position'); yt = ap(2) + ap(4);           % 범례는 마지막에 (Octave 자동 갱신 오류) · 축 오른쪽 바깥에 위에서부터 쌓음
  for q = 1:size(LG, 1), lg = ftlegend(LG{q, 1}, LG{q, 2}, LG{q, 3}, 'Out', yt, 'Gap', 0.06); if ~isempty(lg), lp = get(lg, 'Position'); yt = lp(2) - 0.004; end, end
end
title(ax(1), evTitle(D, type, k, sprintf('시간 그래프 (가로 = %s, 그림 구간 %s → %s)', X.label, X.from, X.to)));
info.wheels = wheelPts(D, e, type);
end

function evMarks(a, D, e, type, X, withLabel)
% HTML eventMarks(이 이착륙): 지점 + 바퀴 떨어짐/접지 (이륙 · 접지 시각과 0.05 s 넘게 다를 때만, 회색)
P = pts(e, type); x = []; L = {}; C = zeros(0, 3);
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.t) || p.t - X.t0 < X.xr(1) || p.t - X.t0 > X.xr(2), continue; end
  x(end + 1) = p.t - X.t0; L{end + 1} = P{q, 2}; C(end + 1, :) = P{q, 4}; %#ok<AGROW>
end
W = wheelPts(D, e, type); if strcmp(type, 'to'), tr = e.liftoff.t; else, tr = e.touchdown.t; end
for q = 1:numel(W)
  if abs(W(q).t - tr) > 0.05 && W(q).t - X.t0 >= X.xr(1) && W(q).t - X.t0 <= X.xr(2)
    x(end + 1) = W(q).t - X.t0; L{end + 1} = W(q).wheel; C(end + 1, :) = [0.56 0.56 0.58]; %#ok<AGROW>
  end
end
if ~withLabel, L = repmat({''}, size(L)); end
ftmarks(a, x, L, C, ':');
end

function W = wheelPts(D, e, type)
% 바퀴별 떨어짐(이륙) / 접지(착륙) 시각 · 위치 — HTML events.js e.wh 와 같은 규칙을 공통 시간축 표본으로
% 이륙: [이륙시작 − 1 s, 이륙 + 2 표본] 에서 지상 → 공중 으로 바뀐 마지막 표본, 착륙: [접지 − (tdRef mainBoth ? bounceWin : 2 표본), 활주 끝 + 1 표본] 에서 처음 지상이 된 표본
G = D.grid; c = D.cfg; gnd = cfgv(c, 'wowGround'); W = struct('key', {}, 'wheel', {}, 't', {}, 'i', {}, 'lat', {}, 'lon', {});
K = {'wow_n', '전륜'; 'wow_l', '좌 주륜'; 'wow_r', '우 주륜'};
for q = 1:3
  if ~isfield(G.v, K{q, 1}), continue; end
  v = G.v.(K{q, 1}); on = abs(v - gnd) < 1e-9; ok = isfinite(v);
  if strcmp(type, 'to')
    w = find(G.t >= e.rollStart.t - 1 & G.t <= e.liftoff.t + 2 * G.dt); w = w(w > 1);
    j = w(on(w - 1) & ~on(w) & ok(w) & ok(w - 1)); if isempty(j), continue; end, j = j(end);
  else
    pre = iff(strcmp(fstr(c, 'tdRef'), 'mainBoth'), cfgv(c, 'bounceWin'), 2 * G.dt);
    tE = e.rollEnd.t; if ~isfinite(tE), tE = e.touchdown.t + 20; end
    w = find(G.t >= e.touchdown.t - pre & G.t <= tE + G.dt); w = w(w > 1);
    j = w(~on(w - 1) & on(w) & ok(w) & ok(w - 1)); if isempty(j), continue; end, j = j(1);
  end
  la = NaN; lo = NaN; if isfield(G.v, 'lat'), la = G.v.lat(j); lo = G.v.lon(j); end
  W(end + 1) = struct('key', K{q, 1}, 'wheel', K{q, 2}, 't', G.t(j), 'i', j, 'lat', la, 'lon', lo); %#ok<AGROW>
end
end

function [r, tk, tl] = modeRank(D, y)
% 조종방식: 값 대신 순번(0, 1, 2 …) + 이름 눈금 (HTML stackPlot rankAx 와 같은 방식)
vs = unique(y(isfinite(y)))'; r = NaN(size(y));      % 이 구간에 나온 방식만 (칸이 낮아 이름이 겹치지 않게)
for q = 1:numel(vs), r(abs(y - vs(q)) < 1e-9) = q - 1; end
tk = 0:numel(vs) - 1; tl = arrayfun(@(v) modeNm(D, v), vs, 'UniformOutput', false);
end

function s = modeNm(D, v)
s = sprintf('방식 %g', v); T = fstr(D.cfg, 'modeTable'); if isempty(T), return; end
for ln = regexp(T, '\n', 'split')
  m = regexp(strtrim(ln{1}), '^(0[xX][0-9a-fA-F]+|-?\d+(\.\d+)?)\s+(.+)$', 'tokens', 'once'); if isempty(m), continue; end
  if strncmpi(m{1}, '0x', 2), n = hex2dec(m{1}(3:end)); else, n = str2double(m{1}); end
  if n == v, s = strtrim(m{end}); return; end
end
end

function u = unitOf(G, k), u = ''; if isfield(G, 'unit') && isfield(G.unit, k), u = G.unit.(k); end, end

% =============================================================================
% 구간 위치도 (v0.77, HTML 이착륙 탭 '구간 위치 (색=비행구간)')
function info = drawEvtMap(parent, D, type, k, info)
G = D.grid; e = ev(D, type, k); X = fta_evtaxis(D, type, k); idx = (X.i0:X.i1)';
a = mkAxes(parent, 1, 1); hold(a, 'on'); grid(a, 'on'); box(a, 'on');
info.wheels = wheelPts(D, e, type);
if ~(isfield(G.v, 'lat') && isfield(G.v, 'lon')) || ~any(isfinite(G.v.lat(idx)))
  axis(a, 'off'); text(0.5, 0.5, '위도·경도 없음', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center'); return;
end
[PH, PC, PN] = phases(); ph = G.phase; if isempty(ph), ph = repmat({'unk'}, G.N, 1); end
lo = G.v.lon(idx); la = G.v.lat(idx); okp = isfinite(lo) & isfinite(la);
LO = lo(okp); LA = la(okp);
if strcmp(type, 'to'), ref = e.liftoff; else, ref = e.touchdown; end
for r = runways(D)                                    % 그 이착륙에 쓴 활주로 (가까운 것) 도 다 보이게
  dd = min(hv(ref.lat, ref.lon, r.la1, r.lo1), hv(ref.lat, ref.lon, r.la2, r.lo2));
  plot(a, [r.lo1 r.lo2], [r.la1 r.la2], '-', 'Color', [0.72 0.73 0.75], 'LineWidth', 7, 'HandleVisibility', 'off');
  text(r.lo1, r.la1, ['  ' r.label], 'Parent', a, 'FontSize', 9, 'Color', [0.3 0.3 0.3]);
  if isfinite(dd) && dd < hv(r.la1, r.lo1, r.la2, r.lo2) + 2000, LO = [LO; r.lo1; r.lo2]; LA = [LA; r.la1; r.la2]; end %#ok<AGROW>
end
H = []; L = {};
for q = 1:numel(PH)
  m = strcmp(ph(idx), PH{q}) & okp; if ~any(m), continue; end
  x = lo; y = la; x(~m) = NaN; y(~m) = NaN;
  H(end + 1) = plot(a, x, y, '-', 'Color', PC(q, :), 'LineWidth', 2.4); L{end + 1} = PN{q}; %#ok<AGROW>
end
P = pts(e, type); SY = iff(strcmp(type, 'to'), {'^', 'd', 'p'}, {'v', 'x', 's'}); n = 0;
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.lat) || p.t < G.t(X.i0) || p.t > G.t(X.i1), continue; end
  H(end + 1) = plot(a, p.lon, p.lat, SY{q}, 'MarkerSize', 10, 'LineWidth', 1.5, 'MarkerFaceColor', P{q, 4}, 'MarkerEdgeColor', iff(strcmp(SY{q}, 'x'), P{q, 4}, [1 1 1])); %#ok<AGROW>
  L{end + 1} = P{q, 2}; n = n + 1; %#ok<AGROW>
end
WS = struct('wow_n', 'o', 'wow_l', '<', 'wow_r', '>'); W = info.wheels; nw = 0;
for q = 1:numel(W)
  if ~isfinite(W(q).lat) || W(q).t < G.t(X.i0) || W(q).t > G.t(X.i1), continue; end
  H(end + 1) = plot(a, W(q).lon, W(q).lat, WS.(W(q).key), 'MarkerSize', 10, 'LineWidth', 2, 'Color', [0.11 0.11 0.12]); %#ok<AGROW>
  L{end + 1} = sprintf('%s %s', W(q).wheel, iff(strcmp(type, 'to'), '떨어짐', '접지')); nw = nw + 1; %#ok<AGROW>
end
info.points = n; info.wheelPts = nw;
lat0 = median(LA); ky = 111320; kx = ky * cosd(lat0); wm = max(45, cfgv(D.cfg, 'rwyWidth'));
pad = @(v, kk) mean([min(v) max(v)]) + [-1 1] * max([(max(v) - min(v)) * 0.58, (wm + 40) / kk, 150 / kk]);
xlim(a, pad(LO, kx)); ylim(a, pad(LA, ky)); set(a, 'DataAspectRatio', [1 cosd(lat0) 1]);
legend(a, H, L, 'Location', 'eastoutside', 'FontSize', 9);
xlabel(a, '경도 [°]'); ylabel(a, '위도 [°]');
title(a, evTitle(D, type, k, sprintf('구간 위치 (색 = 비행 구간, %s → %s)', X.from, X.to)));
end

function d = hv(la1, lo1, la2, lo2)    % 두 점 거리 [m] (HTML core.js hav 와 같음)
r = pi / 180; a = sin((la2 - la1) * r / 2) ^ 2 + cos(la1 * r) * cos(la2 * r) * sin((lo2 - lo1) * r / 2) ^ 2;
d = 2 * 6371008.8 * asin(min(1, sqrt(a)));
end
