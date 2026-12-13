function info = fg_evtmap(parent, D, type, k, info)
%FG_EVTMAP  fta_draw_graph 의 그림 '구간 위치도' (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   구간 위치도 (v0.77, HTML 이착륙 탭 '구간 위치 (색=비행구간)')
G = D.grid; e = fg_ev(D, type, k); X = fta_evtaxis(D, type, k); idx = (X.i0:X.i1)';
a = fg_mkAxes(parent, 1, 1); hold(a, 'on'); ftgrid(a); box(a, 'on');
info.wheels = fg_wheelPts(D, e, type);
if ~(isfield(G.v, 'lat') && isfield(G.v, 'lon')) || ~any(isfinite(G.v.lat(idx)))
  axis(a, 'off'); text(0.5, 0.5, '위도·경도 없음', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center'); return;
end
[PH, PC, PN] = fg_phases(); ph = G.phase; if isempty(ph), ph = repmat({'unk'}, G.N, 1); end
lo = G.v.lon(idx); la = G.v.lat(idx); okp = isfinite(lo) & isfinite(la);
LO = lo(okp); LA = la(okp);
if strcmp(type, 'to'), ref = e.liftoff; else, ref = e.touchdown; end
for r = fg_runways(D)                                    % 그 이착륙에 쓴 활주로 (가까운 것) 도 다 보이게
  dd = min(hv(ref.lat, ref.lon, r.la1, r.lo1), hv(ref.lat, ref.lon, r.la2, r.lo2));
  plot(a, [r.lo1 r.lo2], [r.la1 r.la2], '-', 'Color', [0.72 0.73 0.75], 'LineWidth', 7, 'HandleVisibility', 'off');
  text(r.lo1, r.la1, ['  ' r.label], 'Parent', a, 'FontSize', 9, 'Color', [0.3 0.3 0.3]);
  if isfinite(dd) && dd < hv(r.la1, r.lo1, r.la2, r.lo2) + 2000, LO = [LO; r.lo1; r.lo2]; LA = [LA; r.la1; r.la2]; end %#ok<AGROW>
end
H = []; L = {};
for q = 1:numel(PH)
  m = strcmp(ph(idx), PH{q}) & okp; if ~any(m), continue; end
  x = lo; y = la; x(~m) = NaN; y(~m) = NaN;
  H(end + 1) = plot(a, x, y, '-', 'Color', PC(q, :), 'LineWidth', 2.25); L{end + 1} = PN{q}; %#ok<AGROW>
end
P = fg_pts(e, type); SY = iff(strcmp(type, 'to'), {'^', 'd', 'p'}, {'v', 'x', 's'}); n = 0;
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
xlabel(a, '경도 [°]'); ylabel(a, '위도 [°]');
title(a, fg_evTitle(D, type, k, sprintf('구간 위치 (색 = 비행 구간, %s → %s)', X.from, X.to)));
ftlegend(a, H, L);      % 0.80.1 보강: 오른쪽 바깥 고정 → 경로가 지나지 않는 빈 자리 (지도 축은 실제 그림 상자 기준)
end

function d = hv(la1, lo1, la2, lo2)    % 두 점 거리 [m] (HTML core.js hav 와 같음)
r = pi / 180; a = sin((la2 - la1) * r / 2) ^ 2 + cos(la1 * r) * cos(la2 * r) * sin((lo2 - lo1) * r / 2) ^ 2;
d = 2 * 6371008.8 * asin(min(1, sqrt(a)));
end
