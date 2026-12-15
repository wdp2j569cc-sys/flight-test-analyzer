function info = fg_wind(parent, D, type, k, info)
%FG_WIND  fta_draw_graph 의 그림 '이착륙 바람' (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   바람 (AC 25-7D 9.5.2.3: 구간 평균 · 돌풍, 10 m 보정 — fta_acwind)
%     v0.50 (HTML 과 같음): 정풍/측풍 두 칸 · 0.86.0 풍속 km/h (v0.50~0.85 는 m/s) · 대기속도 ÷ 10 (범례 "대기속도 × 10", km/h)
%     착륙은 RALT ÷ 10 (범례 "RALT × 10", m) 도 · 분석 설정의 바람 제한치(wlHead · wlTail · wlCross, km/h, 0 = 없음) 빨간 선.
%     0.86.1: 제한치 설정도 km/h. 그보다 앞 기록 · 프로필(cfgVer 7 이하 또는 없음)은 m/s 라 × 3.6 (HTML migrateCfg 와 같음)
%     info.wind · info.ac 값은 km/h (분석 기록과 비교), info.limits 는 0.86.0 부터 km/h
G = D.grid; c = D.cfg; e = fg_ev(D, type, k);
X = fta_evtaxis(D, type, k); i0 = X.i0; i1 = X.i1;   % v0.66 (검토 F2): HTML 처럼 경로 · 높이 그림과 같은 구간, v0.77: 공통 시간축
info.range = struct('i0', i0, 'i1', i1, 'from', X.from, 'to', X.to); info.xaxis = X;
info.rangeMatch = fg_rangeCheck(G, e, type, k, info.range);
W = fta_acwind(D, type, k);
idx = (i0:i1)'; t0 = X.t0; x = G.t(idx) - t0;
ax = fg_mkAxes(parent, 2, 1);
for a = ax, P0 = get(a, 'Position'); set(a, 'Position', [P0(1) P0(2) P0(3) - 0.2 P0(4)]); end      % v0.78: 오른쪽 여백 = 범례
K = 1;                                                       % 0.86.0: 그림 km/h 그대로 (예전 1 / 3.6 = m/s)
lab = {'정풍 [km/h, 10 m] (+ 앞에서, − 뒤에서)', '측풍 [km/h, 10 m] (+ 오른쪽에서, − 왼쪽에서)'};
Y = {W.head, W.cross}; M = [W.headMean, W.crossMean];
ak = ''; for q = {'cas', 'eas', 'tas'}, if isfield(G.v, q{1}), ak = q{1}; break; end, end
if ~isempty(ak), air = fta_si(G, ak) * 3.6 / 10; else, air = []; end
if strcmp(type, 'ld') && isfield(G.v, 'radalt'), ral = fta_si(G, 'radalt') / 10; else, ral = []; end
ST = ftstyle(); LIM = {cfgv(c, 'wlHead'), 1, '정풍 제한'; -cfgv(c, 'wlTail'), 1, '배풍 제한'; cfgv(c, 'wlCross'), 2, '측풍 제한'; -cfgv(c, 'wlCross'), 2, ''};
if cfgv(c, 'cfgVer', 0) < 8, for r = 1:size(LIM, 1), LIM{r, 1} = LIM{r, 1} * 3.6; end, end      % 예전 설정 m/s → km/h
info.limits = [];
for q = 1:2
  a = ax(q); hold(a, 'on'); ftgrid(a); box(a, 'on'); H = []; L = {};
  if any(isfinite(Y{q}(idx)))
    H(end + 1) = plot(a, x, Y{q}(idx) * K, 'LineWidth', 1.5, 'Color', [0.1 0.45 0.91]); L{end + 1} = srcName(iff(q == 1, W.headSrc, W.crossSrc)); %#ok<AGROW>
  end
  if q == 1 && ~strcmp(W.headSrc, 'tg') && any(isfinite(W.tg(idx)))
    H(end + 1) = plot(a, x, W.tg(idx) * K, ':', 'LineWidth', 1.5, 'Color', [0.09 0.5 0.22]); L{end + 1} = 'TAS − GS (활주)'; %#ok<AGROW>
  end
  if q == 2 && any(isfinite(W.gustSeries))
    H(end + 1) = plot(a, x, W.gustSeries(idx) * K, '--', 'LineWidth', 1.5, 'Color', [0.63 0.26 0.96]); L{end + 1} = sprintf('%g s 가운데 이동평균 (돌풍)', W.gustSec); %#ok<AGROW>
  end
  if ~isempty(air) && any(isfinite(air(idx)))
    H(end + 1) = plot(a, x, air(idx), '-', 'LineWidth', 1, 'Color', [0.2 0.2 0.2]); L{end + 1} = sprintf('대기속도 × 10 (%s, km/h)', upper(ak)); %#ok<AGROW>
  end
  if ~isempty(ral) && any(isfinite(ral(idx)))
    H(end + 1) = plot(a, x, ral(idx), '--', 'LineWidth', 1, 'Color', [0.09 0.5 0.22]); L{end + 1} = 'RALT × 10 (m)'; %#ok<AGROW>
  end
  plot(a, [x(1) x(end)], [0 0], '-', 'Color', [0.5 0.5 0.5]);
  dm = dmax(Y{q}, idx, K); if q == 1, dm = max(dm, dmax(W.tg, idx, K)); else, dm = max(dm, dmax(W.gustSeries, idx, K)); end
  yl = ylim(a);
  for r = 1:size(LIM, 1)
    v = LIM{r, 1}; if LIM{r, 2} ~= q || ~(abs(v) > 0), continue; end
    yl = [min(yl(1), v - 1), max(yl(2), v + 1)];
    info.limits(end + 1) = v;
  end
  ylim(a, yl);
  for r = 1:size(LIM, 1)
    v = LIM{r, 1}; if LIM{r, 2} ~= q || ~(abs(v) > 0), continue; end
    plot(a, [x(1) x(end)], [v v], '--', 'Color', [1 0.23 0.19], 'LineWidth', ST.lwRef, 'HandleVisibility', 'off');      % 0.80.1 기준선 굵기 · 끊은 선 (HTML 과 같음)
    m = min(max(abs(v) * 1.12, dm), max(abs(yl)));      % 0.80.2: 제한 넘는 쪽 옅은 빨강 띠 — 높이는 바람 자료 최대까지 (×10 줄은 빼고, HTML 과 같음)
    ftcrit(a, [x(1) x(end)], min(v, sign(v) * m), max(v, sign(v) * m), [1 0.23 0.19]);
    nm = LIM{r, 3}; if isempty(nm), nm = '측풍 제한'; end
    text(x(end), v, sprintf('%s %+.1f km/h ', nm, v), 'Parent', a, 'Color', [1 0.23 0.19], 'FontSize', 9, 'HorizontalAlignment', 'right', 'VerticalAlignment', iff(v > 0, 'bottom', 'top'));
  end
  ftxaxis(a, X, q == 2);
  fg_acBand(a, W, G, t0, M(q) * K, D, '=km/h', X.xr);
  fg_tMarks(a, e, type, t0, X.xr);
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
title(ax(1), fg_evTitle(D, type, k, sprintf('바람 성분 (km/h, 10 m 보정, 기준 방위 %s). AC 25-7D 평균 측풍 %s, 돌풍 포함 %s', fg_num2strNaN(W.hdg, '%.0f°'), ...
  fg_num2strNaN(W.crossMean * K, '%.1f km/h'), fg_num2strNaN(abs(W.gust) * K, '%.1f km/h'))));
title(ax(2), sprintf('평균 구간 %s → %s (%.1f s)', W.from, W.to, W.t1 - W.t0));
P = fg_pts(e, type); info.wind = struct('point', {}, 'head', {}, 'cross', {});
for q = 1:size(P, 1)
  p = P{q, 1}; if ~isstruct(p) || ~isfinite(p.i), continue; end
  info.wind(end + 1) = struct('point', P{q, 2}, 'head', W.head(p.i), 'cross', W.cross(p.i));
end
info.ac = rmfield(W, {'head', 'cross', 'tg', 'gustSeries'});
end

function m = dmax(y, idx, K)
% 바람 자료 |값| 최대 (없으면 0)
m = 0; if isempty(y) || numel(y) < max(idx), return; end
w = abs(y(idx) * K); w = w(isfinite(w)); if ~isempty(w), m = max(w); end
end

function s = srcName(src)
switch src
  case 'meas', s = '풍속·풍향 열 (측정)';
  case 'est', s = '기체 계산 바람';
  case 'tg', s = 'TAS − GS';
  otherwise, s = '';
end
end
