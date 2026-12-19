function info = fg_perf(parent, D, type, k, info)
%FG_PERF  fta_draw_graph 의 그림 '이착륙 성능 해석' — 이륙 drawPerfTO · 착륙 drawPerfLD (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
if strcmpi(type, 'to'), info = drawPerfTO(parent, D, k, info); else, info = drawPerfLD(parent, D, k, info); end
end

function info = drawPerfTO(parent, D, k, info)
% fta_draw_graph 의 그림 '이착륙 성능 해석' (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   이륙 성능 해석
G = D.grid; e = D.takeoffs(k); c = D.cfg;
R = e.rollStart.i; Lf = e.liftoff.i; C = e.complete.i;
X = fta_evtaxis(D, 'to', k); info.xaxis = X; T0 = X.t0;          % v0.77: 시간 칸은 모두 공통 시간축 (자료는 그 구간보다 넓게 읽어 둠)
i0 = max(1, min(R - nrows(G, 5), X.i0)); i1 = min(G.N, max([Lf + nrows(G, 15), C + nrows(G, 15), X.i1])); idx = (i0:i1)';
t = G.t(idx) - T0;
gs = fta_si(G, 'gs');
[h, hname] = evheight(D, e, 'to');
ax = fg_mkAxes(parent, 2, 3);
% (1) 속도
a = ax(1); hold(a, 'on'); ftgrid(a); box(a, 'on'); H = []; L = {};
H(end + 1) = plot(a, t, gs(idx) * 3.6, 'LineWidth', 1.5, 'Color', fg_sigc('gs'), 'DisplayName', 'GS'); L{end + 1} = 'GS';
for kk = {'cas', 'eas'}, if isfield(G.v, kk{1}), x = fta_si(G, kk{1}); H(end + 1) = plot(a, t, x(idx) * 3.6, fg_dsh(numel(H) + 1), 'LineWidth', 1.5, 'Color', fg_sigc(kk{1}), 'DisplayName', upper(kk{1})); L{end + 1} = upper(kk{1}); end, end
Sp = fta_speeds(D, 'to', k);                                  % v0.60: 속도 · 가속도 숫자는 fta_speeds (HTML evSpeeds 와 같은 정의)
rot = struct('i', Sp.iR, 'rate', Sp.rate, 'v', Sp.vr, 't', Sp.tR, 'src', Sp.src);
info.rotation = rot; info.vlof = Sp.vlof; info.v15 = Sp.v15;
ftxaxis(a, X); fg_tMarks(a, e, 'to', T0, X.xr);
if isfinite(rot.v), plot(a, rot.t - T0, rot.v, 'o', 'MarkerFaceColor', 'g', 'Color', 'k'); text(rot.t - T0, rot.v, sprintf('  Vr %.0f%s', rot.v, iff(strcmp(rot.src, 'GS'), ' (GS)', '')), 'Parent', a, 'FontSize', 9, 'VerticalAlignment', 'top'); end   % 0.80: Vr 아래 · Vlof 위 (겹치지 않게)
text(G.t(Lf) - T0, spd(G, Lf), vLab(G, 'Vlof', Lf), 'Parent', a, 'FontSize', 9, 'VerticalAlignment', 'bottom');
ftlegend(a, H, L); ylabel(a, '속도 [km/h]'); title(a, '속도 – 시간 (Vr 회전 · Vlof 이륙)');
% (2) 피치
a = ax(2); hold(a, 'on'); ftgrid(a); box(a, 'on');
if isfield(G.v, 'pitch')
  q = pitchRate(G);
  h1 = plot(a, t, G.v.pitch(idx), 'LineWidth', 1.5, 'Color', fg_sigc('pitch'), 'DisplayName', '피치각'); h2 = plot(a, t, q(idx), '--', 'LineWidth', 1.5, 'Color', fg_sigc('q'), 'DisplayName', '피치 속도');
  if isfinite(rot.i), plot(a, G.t(rot.i) - T0, G.v.pitch(rot.i), 'o', 'MarkerFaceColor', 'g', 'Color', 'k'); end
  info.pitchLof = G.v.pitch(Lf);
  ftxaxis(a, X); fg_tMarks(a, e, 'to', T0, X.xr);
  ftlegend(a, [h1 h2], {'피치각 [°]', '피치 속도 [°/s]'});   % 범례는 마지막에 (Octave 자동 갱신 오류)
else
  text(0.5, 0.5, '피치각 열이 없습니다', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
end
title(a, sprintf('피치각 – 시간 (회전 %s, 이륙 피치 %s)', fg_num2strNaN(rot.rate, '%.1f °/s'), fg_num2strNaN(getf(info, 'pitchLof'), '%.1f°')));
% (3) 높이–거리
a = ax(3); hold(a, 'on'); ftgrid(a); box(a, 'on');
dist = fg_cumGS(gs, G.dt, R, idx);
plot(a, dist, h(idx), 'LineWidth', 1.5);
hh = cfgv(c, 'toHeight'); plot(a, [min(dist) max(dist)], [hh hh], ':', 'Color', [0.4 0.4 0.4]);
dL = dist(Lf - i0 + 1); plot(a, [dL dL], ylim(a), '--', 'Color', [0.91 0.44 0.04]);
info.groundRoll = e.rollGS; info.airDist = e.totalGS - e.rollGS;
text(dL, hh, sprintf('지상 %.0f m ', e.rollGS), 'Parent', a, 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom', 'FontSize', 9);
if isfinite(info.airDist), text(dL, hh, sprintf(' 공중 %.0f m', info.airDist), 'Parent', a, 'HorizontalAlignment', 'left', 'VerticalAlignment', 'bottom', 'FontSize', 9); end
xlim(a, [min(0, min(dist)) max(dist)]);
xlabel(a, '이륙시작부터 거리 [m]'); ylabel(a, ['높이 [m] (' hname ')']); title(a, sprintf('높이 – 거리 (%g m 까지 %.0f m)', hh, e.totalGS));
% (4) 가속도–속도
a = ax(4); hold(a, 'on'); ftgrid(a); box(a, 'on');
acc = Sp.acc; rr = Sp.accRows;                            % 출발·이륙 순간의 평활 끝 효과 뺀 행 (fta_speeds)
h1 = plot(a, gs(rr) * 3.6, acc(rr), '.', 'MarkerSize', 6);
ok = isfinite(gs(rr)) & isfinite(acc(rr)) & gs(rr) * 3.6 > 10;
if isfinite(Sp.accMean)
  pf = Sp.accFit; xx = [min(gs(rr(ok))) max(gs(rr(ok)))] * 3.6;
  h2 = plot(a, xx, polyval(pf, xx), 'r-', 'LineWidth', 1.5);
  info.accFit = pf; info.accMean = Sp.accMean;
  ftlegend(a, [h1 h2], {'활주 중 (GS > 10 km/h)', sprintf('직선 맞춤: a = %.3f %+.5f·V', pf(2), pf(1))});
end
xlabel(a, '대지속도 [km/h]'); ylabel(a, '가속도 [m/s^2]');
title(a, sprintf('가속도 – 속도 (평균 %s)', fg_num2strNaN(getf(info, 'accMean'), '%.2f m/s^2')));
% (5) 거리–시간
a = ax(5); hold(a, 'on'); ftgrid(a); box(a, 'on');
plot(a, t, dist, 'LineWidth', 1.5); ftxaxis(a, X); fg_tMarks(a, e, 'to', T0, X.xr);
ylabel(a, '거리 [m]'); title(a, sprintf('거리 – 시간 (지상활주 %.1f s)', e.rollTime));
% (6) 바람
windPanel(ax(6), D, 'to', k, idx, X);
ftxaxis(ax(2), X);
suptitle_(ax(1), fg_evTitle(D, 'to', k, '이륙 성능 해석'));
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
ax = fg_mkAxes(parent, 2, 3);
% (1) 접근 경로
a = ax(1); hold(a, 'on'); ftgrid(a); box(a, 'on');
x = F.along(idx); plot(a, x, h(idx), 'LineWidth', 1.5);
ga = cfgv(c, 'gsAngle'); aim = cfgv(c, 'gsAim');
if ~F.noPlan
  hm = max(h(idx(isfinite(h(idx))))); xa = aim - hm / tand(ga);
  plot(a, [xa aim], [hm 0], ':', 'Color', [0.63 0.26 0.96], 'LineWidth', 1);
  info.glideDev = fg_glideDev(F, h, e, ga, aim);
end
fg_ptMarks(a, e, 'ld', F, h, 1, G.N);
xlabel(a, sprintf('진행 거리 [m] (0 = %s)', F.name)); ylabel(a, ['높이 [m] (' hname ')']);
title(a, sprintf('접근 경로 (활공각 %g°, 조준점 %g m)', ga, aim));
% (2) 강하율
a = ax(2); hold(a, 'on'); ftgrid(a); box(a, 'on');
sink = -cderiv(nmovmean(h, nrows(G, 0.5)), G.dt);
hs1 = plot(a, t, sink(idx), 'LineWidth', 1.5);
sc = cfgv(c, 'sinkCaution'); sw = fta_sink_limit(c);
hs2 = plot(a, [t(1) t(end)], [sc sc], '--', 'Color', [0.95 0.6 0], 'LineWidth', 1); hs3 = plot(a, [t(1) t(end)], [sw sw], '--', 'Color', [0.85 0.19 0.15], 'LineWidth', 1);
plot(a, 0, e.sink, 'o', 'MarkerFaceColor', 'r', 'Color', 'k');
text(0, e.sink, sprintf('  접지 %.2f m/s', e.sink), 'Parent', a, 'FontSize', 9);
ftxaxis(a, X); ylim(a, [-1 max(sw * 1.3, e.sink * 1.3)]);
yl = ylim(a); ftcrit(a, xlim(a), sc, sw, [1 0.58 0]); ftcrit(a, xlim(a), sw, yl(2), [1 0.23 0.19]); ylim(a, yl);      % 0.80.2 판정 기준 띠: 주의 ~ 부적합 주황, 부적합 넘음 빨강 (HTML 착륙 수직속도 칸과 같음)
fg_tMarks(a, e, 'ld', T0, X.xr);
ftlegend(a, [hs1 hs2 hs3], {'강하율 (높이 미분, 0.5 s 평활)', sprintf('주의 %.2f', sc), sprintf('부적합 %.2f', sw)});
ylabel(a, '강하율 [m/s]'); title(a, '강하율 – 시간 (플레어)');
info.sinkTd = e.sink;
% (3) 속도
a = ax(3); hold(a, 'on'); ftgrid(a); box(a, 'on'); H = []; L = {};
H(end + 1) = plot(a, t, gs(idx) * 3.6, 'LineWidth', 1.5, 'Color', fg_sigc('gs'), 'DisplayName', 'GS'); L{end + 1} = 'GS';
for kk = {'cas', 'eas'}, if isfield(G.v, kk{1}), xx = fta_si(G, kk{1}); H(end + 1) = plot(a, t, xx(idx) * 3.6, fg_dsh(numel(H) + 1), 'LineWidth', 1.5, 'Color', fg_sigc(kk{1}), 'DisplayName', upper(kk{1})); L{end + 1} = upper(kk{1}); end, end
ftxaxis(a, X); fg_tMarks(a, e, 'ld', T0, X.xr);
text(0, spd(G, Td), vLab(G, 'Vtd', Td), 'Parent', a, 'FontSize', 9);
ftlegend(a, H, L); ylabel(a, '속도 [km/h]'); title(a, '속도 – 시간');
% (4) 피치 또는 nz
a = ax(4); hold(a, 'on'); ftgrid(a); box(a, 'on');
if isfield(G.v, 'nz')
  plot(a, t, G.v.nz(idx), 'LineWidth', 1.5); ylabel(a, 'nz [g]');
  w = max(1, Td - nrows(G, 0.5)):min(G.N, Td + nrows(G, 1)); info.nzPeak = max(G.v.nz(w)); info.nzSrc = 'grid';
  if isfield(e, 'nzPeak') && isnumeric(e.nzPeak) && isscalar(e.nzPeak) && isfinite(e.nzPeak)
    info.nzPeak = e.nzPeak; info.nzSrc = 'raw';           % 0.96.2: HTML 이 원본 nz 샘플로 구한 접지 최대값 (격자에 안 잡히는 짧은 충격까지)
  end
  nzH = cfgv(c, 'nzHard');                                % 설정의 하드랜딩 의심 기준 (기본 1.7 g)
  title(a, sprintf('수직 하중 – 시간 (접지 최대 %.2f g, %.2g g 이상 하드랜딩 의심)', info.nzPeak, nzH));
  plot(a, [t(1) t(end)], [nzH nzH], '--', 'Color', [0.85 0.19 0.15]);
elseif isfield(G.v, 'pitch')
  plot(a, t, G.v.pitch(idx), 'LineWidth', 1.5); ylabel(a, '피치각 [°]');
  info.pitchTd = G.v.pitch(Td);
  plot(a, 0, info.pitchTd, 'o', 'MarkerFaceColor', 'r', 'Color', 'k');
  title(a, sprintf('피치각 – 시간 (접지 %.1f°)', info.pitchTd));
else
  text(0.5, 0.5, '피치각·nz 열이 없습니다', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
end
ftxaxis(a, X); fg_tMarks(a, e, 'ld', T0, X.xr);
% (5) 감속도–속도
a = ax(5); hold(a, 'on'); ftgrid(a); box(a, 'on');
Sp = fta_speeds(D, 'ld', k);                                  % v0.60: 감속도는 fta_speeds
if ~isempty(Sp.decRows)
  rr = Sp.decRows; plot(a, gs(rr) * 3.6, Sp.dec(rr), '.', 'MarkerSize', 6);
  if isfinite(Sp.decMean), info.decMean = Sp.decMean; info.decMax = Sp.decMax; end
  set(a, 'XDir', 'reverse');
end
info.vtd = Sp.vtd;
xlabel(a, '대지속도 [km/h] (오른쪽 → 왼쪽 시간 진행)'); ylabel(a, '감속도 [m/s^2]');
title(a, sprintf('감속도 – 속도 (평균 %s, 최대 %s)', fg_num2strNaN(getf(info, 'decMean'), '%.2f'), fg_num2strNaN(getf(info, 'decMax'), '%.2f m/s^2')));
% (6) 바람
windPanel(ax(6), D, 'ld', k, idx, X);
info.airDist = NaN;
if isfinite(A), info.airDist = fta_gs_distance(gs, G.dt, A, Td, cfgv(c, 'gsBridge')); end
info.landingDist = info.airDist + e.rollGS;
suptitle_(ax(1), fg_evTitle(D, 'ld', k, sprintf('착륙 성능 해석 (기준높이~접지 %s, 착륙활주 %.0f m)', fg_num2strNaN(info.airDist, '%.0f m'), e.rollGS)));
end

function windPanel(a, D, type, k, idx, X)
G = D.grid; W = fta_acwind(D, type, k); t0 = X.t0; x = G.t(idx) - t0;
hold(a, 'on'); ftgrid(a); box(a, 'on'); H = []; L = {};
if any(isfinite(W.head(idx))), H(end + 1) = plot(a, x, W.head(idx), 'LineWidth', 1.5, 'Color', fg_sigc('head'), 'DisplayName', '정풍'); L{end + 1} = '정풍'; end
if any(isfinite(W.cross(idx))), H(end + 1) = plot(a, x, W.cross(idx), 'LineWidth', 1.5, 'Color', fg_sigc('cross'), 'DisplayName', '측풍'); L{end + 1} = '측풍 (+ 오른쪽에서)'; end
if any(isfinite(W.gustSeries(idx))), H(end + 1) = plot(a, x, W.gustSeries(idx), '--', 'LineWidth', 1.5, 'Color', [0.63 0.26 0.96]); L{end + 1} = sprintf('측풍 %g s 이동평균', W.gustSec); end
plot(a, [x(1) x(end)], [0 0], '-', 'Color', [0.5 0.5 0.5]);
if isempty(H), text(0.5, 0.5, '바람 자료 없음', 'Parent', a, 'Units', 'normalized', 'HorizontalAlignment', 'center');
else
  ftxaxis(a, X); fg_acBand(a, W, G, t0, W.crossMean, D, 'km/h', X.xr);
  ftlegend(a, H, L);
end
ftxaxis(a, X); ylabel(a, '바람 [km/h, 10 m]');
title(a, sprintf('바람 (AC 25-7D 구간: 정풍 %s · 측풍 %s · 돌풍 %s km/h)', fg_num2strNaN(W.headMean, '%.1f'), fg_num2strNaN(W.crossMean, '%.1f'), fg_num2strNaN(W.gust, '%.1f')));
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

function suptitle_(a, s)
t = get(a, 'Title'); old = get(t, 'String'); if iscell(old), old = strjoin(old, ' '); end
title(a, {s, old}, 'FontWeight', 'bold');
end

function v = getf(s, f), v = NaN; if isfield(s, f), v = s.(f); end, end
