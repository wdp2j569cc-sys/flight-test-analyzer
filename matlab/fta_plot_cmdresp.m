function fig = fta_plot_cmdresp(R, varargin)
%FTA_PLOT_CMDRESP  명령 오차 칸 + 허용 띠 · 조종방식 전환 표 (0.94.1, HTML 시간 그래프 오차 칸 · 분석 도구 '조종방식 전환' 과 같은 내용).
%
%   R = fta_cmdresp(D); fta_plot_cmdresp(R, 'D', D)
%   fta_plot_cmdresp(R, 'D', D, 'Png', 'cmd.png', 'Visible', 'off', 'Quiet', true)
%
%   그래프: 오차 신호(응답 − 명령)마다 한 칸. 초록 띠 = 허용 오차 ± (설정 cmdTol*), 점선 세로줄 = 조종방식 전환 시각.
%           가로축 = 기록 처음부터 지난 초. 칸 제목에 공중 RMS · 최대 |오차| · 허용 안 % (fta_cmdresp 통계와 같음)
%   표 (명령 창): 조종방식 전환마다 시각 · 전환 · 공중/지상 · 최대 변화 · 피치/롤 정착 · 판정. 'Quiet', true 면 쓰지 않음
p = struct('Png', '', 'Visible', 'on', 'Quiet', false, 'D', []);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if isempty(R), error('fta:nocmd', '명령 추종 결과가 없습니다 (명령 열 또는 조종방식 열 필요).'); end
D = p.D; M = R.modeTrans;
if ~p.Quiet, printTable(R, D); end
S = ftstyle();
nm = '명령 추종 오차'; if isstruct(D) && isfield(D, 'testInfo') && isfield(D.testInfo, 'no'), nm = [D.testInfo.no ' · ' nm]; end
E = R.errors; n = numel(E);
fig = figure('Name', nm, 'NumberTitle', 'off', 'Color', 'w', 'Visible', p.Visible, 'Position', [80 60 1100 max(320, 190 * n + 80)]);
set(fig, 'DefaultAxesFontSize', S.font, 'DefaultLineLineWidth', S.lw);
x = R.t - R.t(1);
tr = []; if isstruct(M) && ~isempty(M.rows), tr = [M.rows.t0] - R.t(1); end
if n == 0
  ax = axes('Parent', fig); axis(ax, 'off'); text(ax, 0.5, 0.5, '명령과 같은 양의 응답 열이 없어 오차를 그릴 수 없습니다.', 'HorizontalAlignment', 'center');
end
band = [0.204 0.780 0.349];      % HTML 허용 띠 초록 (rgba(52,199,89))
for k = 1:n
  e = E(k); ax = subplot(n, 1, k); hold(ax, 'on'); ftgrid(ax);
  y = e.e(:); yl = [min([y(isfinite(y)); -e.tol; 0]) max([y(isfinite(y)); e.tol; 0])];
  if yl(2) - yl(1) < eps, yl = yl + [-1 1]; end
  yl = yl + [-0.05 0.05] * (yl(2) - yl(1));
  if e.tol > 0
    patch(ax, [x(1) x(end) x(end) x(1)], [-e.tol -e.tol e.tol e.tol], 1 - 0.18 * (1 - band), 'EdgeColor', 'none', 'HandleVisibility', 'off');
    plot(ax, [x(1) x(end)], -e.tol * [1 1], '--', 'Color', band * 0.8, 'LineWidth', S.lwRef, 'HandleVisibility', 'off');
    plot(ax, [x(1) x(end)], e.tol * [1 1], '--', 'Color', band * 0.8, 'LineWidth', S.lwRef, 'HandleVisibility', 'off');
    text(ax, x(end), e.tol, sprintf('허용 ±%s %s ', fnumTxt(e.tol), e.unit), 'HorizontalAlignment', 'right', 'VerticalAlignment', 'bottom', 'FontSize', S.mark, 'Color', [0.35 0.35 0.35], 'Interpreter', 'none');
    yl(2) = max(yl(2), e.tol + 0.18 * (yl(2) - yl(1)));      % 이름표 자리 (띠 위)
  end
  for t = tr, plot(ax, [t t], yl, ':', 'Color', [0.45 0.45 0.45], 'LineWidth', S.lwAux, 'HandleVisibility', 'off'); end
  plot(ax, x, y, '-', 'Color', [0.510 0.231 0.800], 'LineWidth', S.lw);
  ylim(ax, yl); xlim(ax, [x(1) x(end)]);
  u = ''; if ~isempty(e.unit), u = [' [' e.unit ']']; end
  ylabel(ax, [errName(e.cmd) ' 오차' u], 'Interpreter', 'none');
  title(ax, sprintf('%s 오차 (응답 %s − 명령)  공중 RMS %s · 최대 %s%s', errName(e.cmd), e.act, fnumTxt(e.rms), fnumTxt(e.max), iff(isfinite(e.inPct), sprintf(' · 허용 안 %.1f%%', e.inPct), '')), 'FontWeight', 'normal', 'Interpreter', 'none');
  if k == n, xlabel(ax, '시간 [s] (기록 처음부터)'); end
end
if isstruct(D), ftstamp(fig, D, '명령 추종 오차'); end
fttips(fig);
if ~isempty(p.Png), print(fig, p.Png, '-dpng', '-r150'); end
end

% ---------------------------------------------------------------------------
function s = errName(cmd)      % HTML cmdresp.js CMD_ERR 이름
K = {'cmd_alt', '고도'; 'cmd_spd', '속도'; 'cmd_vs', '수직속도'; 'cmd_hdg', '방위'; 'cmd_pitch', '피치'; 'cmd_roll', '롤'; 'cmd_thr', '스로틀'; 'cmd_elev', '승강타'; 'cmd_ail', '도움날개'; 'cmd_rud', '방향타'};
k = find(strcmp(K(:, 1), cmd), 1); if isempty(k), s = cmd; else, s = K{k, 2}; end
end
function printTable(R, D)
M = R.modeTrans;
if ~isstruct(M), fprintf('\n조종방식 열이 없어 전환 표가 없습니다.\n'); return; end
fprintf('\n조종방식 전환 과도응답 (살펴볼 시간 %g s, %g s 보다 짧게 바뀐 값 무시, 기준 = 전환 직전 2초 평균)\n', M.win, M.min);
fprintf(' %3s %10s  %-24s %4s %8s %8s %8s %9s %9s %8s %8s %8s  %s\n', '#', '시각', '전환', '상태', 'Nz [g]', '피치 [°]', '롤 [°]', '고도 [m]', '속도', '방위 [°]', '피치 정착', '롤 정착', '판정');
for k = 1:numel(M.rows)
  r = M.rows(k);
  if isstruct(D), a = enumname(D, 'mode', r.from); b = enumname(D, 'mode', r.to); else, a = sprintf('%g', r.from); b = sprintf('%g', r.to); end
  st = '-'; if isfinite(r.air), st = iff(r.air, '공중', '지상'); end
  vd = r.verdict; if isempty(vd), vd = '기준 없음'; end
  fprintf(' %3d %10s  %-24s %4s %8s %8s %8s %9s %9s %8s %8s %8s  %s\n', k, clockTxt(r.t0), [a ' → ' b], st, sg(r.dNz, 2), sg(r.dPitch, 1), sg(r.dRoll, 1), sg(r.dAlt, 1), sg(r.dSpd, 1), sg(r.dHdg, 1), ...
    setTxt(r.setPitch, r.okPitch), setTxt(r.setRoll, r.okRoll), vd);
end
if ~isempty(M.spdSignal), fprintf(' 속도 변화는 %s 기준입니다.\n', M.spdSignal); end
end

function s = sg(v, d)
if ~isfinite(v), s = '-'; return; end
s = sprintf(['%+.' num2str(d) 'f'], v);
end
function s = setTxt(v, ok)
if ~isfinite(v), s = '-'; return; end
s = sprintf('%.1f', v); if isequal(ok, false), s = [s '*']; end      % * = 창 안에서 정착 못 함
end
function s = fnumTxt(v)
if ~isfinite(v), s = '-'; elseif abs(v) >= 10, s = sprintf('%.0f', v); else, s = sprintf('%.2g', v); end
end
function s = clockTxt(t)
t = mod(t, 86400); s = sprintf('%02d:%02d:%05.2f', floor(t / 3600), floor(mod(t, 3600) / 60), mod(t, 60));
end
