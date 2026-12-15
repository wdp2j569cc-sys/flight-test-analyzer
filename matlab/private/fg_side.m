function info = fg_side(parent, D, type, k, info)
%FG_SIDE  fta_draw_graph 의 그림 '측면 프로필' (0.79.2 + MATLAB 구조 — fta_draw_graph.m 에서 떼어 냄 — 내용 그대로).
%   측면 프로필 (HTML renderSideProfile 과 같은 정의, v0.50)
%     구간  이륙: 자동이륙 방식 시작 (v0.63; 방식 열·자동이륙 값이 없으면 이륙대기 = 브레이크 해제, 없으면 이륙시작) → 반대쪽 활주로 끝(EOR) + 216 m
%           이륙 평면 경로는 자동이륙 방식 구간만 (활주이동 등은 그리지 않음)
%           착륙: 진입 쪽 EOR − 216 m → 완전 정지 (없으면 착륙활주 끝)
%           활주로가 없거나 그 지점을 못 찾으면 높이 15 m 로 대신
%     높이  RALT (레이더 고도) 와 AGL (WGS84 고도 − 활주로 중앙점 WGS84 고도, fta_agl) 만
G = D.grid; c = D.cfg; e = fg_ev(D, type, k);
[F, A, ra, hk, hx, hOf, i0, i1, aName, bName] = fg_sideCtx(D, type, k);
idx = (i0:i1)';
x = F.along(idx);
ax = fg_mkAxes(parent, 2, 1);
% 평면 경로
a = ax(1); hold(a, 'on'); ftgrid(a); box(a, 'on');
w = cfgv(c, 'rwyWidth'); if isfield(F, 'width') && F.width > 0, w = F.width; end     % v0.64: 활주로마다 폭
if isfinite(F.len)
  patch([0 F.len F.len 0], [-w -w w w] / 2, [0.78 0.79 0.8], 'Parent', a, 'EdgeColor', [0.5 0.52 0.55]);
  plot(a, [0 F.len], [0 0], 'w--');
end
if strcmp(type, 'ld') && isfinite(F.len)          % v0.63: 접지 목표 상자 (조준점 ± tdBoxAlong, ± tdBoxCross)
  B = ftbox(c); aim = B.aim; bl = B.bl; bc = B.bc;      % v0.82.4: 상자 판단은 ftbox 한 곳 (전에는 조준점도 0 보다 커야 그림)
  if B.on, patch([aim - bl, aim + bl, aim + bl, aim - bl], [-bc -bc bc bc], [0.2 0.78 0.35], 'FaceAlpha', 0.15, 'EdgeColor', [0.2 0.78 0.35], 'LineStyle', '--', 'Parent', a); end
end
if ~F.noPlan
  pIdx = idx; AT = fg_atoSeg(D, e, type, F);
  if ~isempty(AT), pIdx = idx(idx >= AT(1) & idx <= AT(2)); end
  plot(a, F.along(pIdx), F.cross(pIdx), 'LineWidth', 2.25, 'Color', [0.1 0.45 0.91]);
  fg_ptMarks(a, e, type, F, [], i0, i1);
  ylim(a, [-40 40]);                               % v0.64: 중심선 편차 축 ± 40 m 고정 (HTML PLAN_Y)
  set(a, 'YDir', 'reverse');                       % 0.87.0: 위에서 내려다본 그림 (진행 방향 오른쪽 = 아래, HTML 과 같음)
end
ylabel(a, '중심선 편차 [m] (+ = 오른쪽, 아래)');
title(a, sprintf('%s: 평면 경로 (0 = %s, 진행 방위 %s)', fg_evTitle(D, type, k, ''), F.name, fg_num2strNaN(F.hdg, '%.0f°')));
% 높이: RALT · AGL 만
a = ax(2); hold(a, 'on'); ftgrid(a); box(a, 'on');
L = {}; H = []; hn = {};
if ~isempty(ra), H(end + 1) = plot(a, x, ra(idx), 'LineWidth', 1.5, 'Color', fg_sigc('radalt')); L{end + 1} = 'RALT (레이더 고도)'; hn{end + 1} = 'RALT'; end
if ~isempty(A.h)
  H(end + 1) = plot(a, x, A.h(idx), '--', 'LineWidth', 1.5, 'Color', fg_sigc('agl')); L{end + 1} = sprintf('AGL (WGS84 − 활주로 중앙 %.1f m)', A.elev);
  hn{end + 1} = sprintf('AGL: 활주로 중앙 %.1f m %s', A.elev, iff(strcmp(A.src, '활주로 설정'), '입력', '추정'));
elseif ~isempty(hk)
  H(end + 1) = plot(a, x, hx(idx), '--', 'LineWidth', 1.5, 'Color', [0.85 0.37 0.01]); L{end + 1} = sprintf('%s − 지면 (WGS84 고도 없음)', fg_sigName(G, hk)); hn{end + 1} = L{end};
end
xr = [min(x(isfinite(x))) max(x(isfinite(x)))];
if isfinite(F.len)
  H(end + 1) = plot(a, [0 F.len], [0 0], '-', 'Color', [0.5 0.52 0.55], 'LineWidth', 6); L{end + 1} = sprintf('활주로 (%.0f m)', F.len);
end
if strcmp(type, 'ld') && ~F.noPlan && isfinite(F.len)
  ga = cfgv(c, 'gsAngle'); aim = cfgv(c, 'gsAim'); tg = tand(ga);
  hv = hOf(idx); hmax = max([45; hv(isfinite(hv))]); xa = max(aim - hmax / tg, xr(1));
  H(end + 1) = plot(a, [xa aim], [(aim - xa) * tg, 0], ':', 'Color', [0.63 0.26 0.96], 'LineWidth', 1);
  L{end + 1} = sprintf('활공각 %g° (조준점 %g m)', ga, aim);
  info.glideDev = fg_glideDev(F, hOf, e, ga, aim);
end
fg_ptMarks(a, e, type, F, hOf, i0, i1);
xlim(ax(1), [min(xr(1), 0) - 0.03 * diff(xr), xr(2) + 0.03 * diff(xr)]); xlim(a, xlim(ax(1)));
yl = ylim(a); ylim(a, [min(0, yl(1)) yl(2)]);
if isfinite(F.len)                                 % 활주로 양 끝 (EOR)
  for q = 0:1, xe = q * F.len; plot(ax(1), [xe xe], ylim(ax(1)), ':', 'Color', [0.5 0.5 0.5], 'HandleVisibility', 'off'); plot(a, [xe xe], ylim(a), ':', 'Color', [0.5 0.5 0.5], 'HandleVisibility', 'off'); end
end
% 0.85.0 (§34 안 5 · §35 안 D): HTML sideSpecOn 과 같은 기준선 · 높이 기준 (분석 기록 side 와 대조)
h15 = 15; refX = NaN; warnAgl = ~isempty(A.h) && ~strcmp(A.src, '활주로 설정') && isempty(ra);
mu = [0.45 0.47 0.5];
xl = xlim(a); plot(a, xl, [h15 h15], ':', 'Color', mu, 'HandleVisibility', 'off');
text(a, xl(2), h15, sprintf('%g m (50 ft) ', h15), 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom', 'Color', mu, 'FontSize', 9);
if isfinite(F.len)                                 % 그림 구간 기준선: 이륙 EOR + 216 m · 착륙 EOR − 216 m
  if strcmp(type, 'to'), refX = F.len + 216; rl = 'EOR + 216 m'; else, refX = -216; rl = 'EOR − 216 m'; end
  for hx2 = [ax(1) a], yy = ylim(hx2); plot(hx2, [refX refX], yy, '-.', 'Color', mu, 'HandleVisibility', 'off'); end
  yy = ylim(a); text(a, refX, yy(2), [rl ' '], 'HorizontalAlignment', 'right', 'VerticalAlignment', 'top', 'Color', mu, 'FontSize', 9);
end
ftlegend(a, H, L);
xlabel(a, sprintf('진행 거리 [m] (0 = %s, 왼쪽 → 오른쪽으로 진행)', F.name)); ylabel(a, '지면 위 높이 [m]');
tt = sprintf('높이 변화 (%s) · %s → %s', strjoin(hn, ' · '), aName, bName);
note = ''; if warnAgl, note = '⚠ AGL 자료 추정 (RALT 없음): 활주로 설정에 중앙점 WGS84 고도를 넣으세요'; end
if warnAgl, title(a, {tt, note}, 'Color', [0.84 0 0.08]); else, title(a, tt); end
info.frame = F.check; info.len = F.len; info.hdg = F.hdg; info.width = w; info.planY = ylim(ax(1));
info.range = struct('i0', i0, 'i1', i1, 'from', aName, 'to', bName, 'x0', F.along(i0), 'x1', F.along(i1));
info.rangeMatch = fg_rangeCheck(G, e, type, k, info.range);
info.agl = rmfield(A, 'h');
info.side = struct('refX', refX, 'h15', h15, 'warn', warnAgl, 'note', note);
info.sideMatch = fg_sideCheck(e, type, k, info.side);
end
