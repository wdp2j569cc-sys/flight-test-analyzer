function fig = fta_plot_fuel(F, varargin)
%FTA_PLOT_FUEL  체계모드별 연료 소모 표 + 그래프 (v0.88, HTML 개요 '체계모드별 연료 소모' 카드와 같은 표).
%
%   F = fta_fuel(D); fta_plot_fuel(F)
%   fta_plot_fuel(F, 'D', D, 'Png', 'fuel.png', 'Visible', 'off', 'Quiet', true)
%
%   표 (명령 창): 구간 · 시간 · 연료 소모 kg · 비율(체계모드 합계 대비) · 평균 kg/h · 평균 L/h.
%                 첫 줄 = 비행 전체 (이착륙 탭 방식 구간), 이어서 체계모드마다 한 줄, 끝에 체계모드 합계 (기록 전체).
%                 'Quiet', true 면 표를 쓰지 않음
%   그래프 2칸: 체계모드별 평균 연료 소모율 [kg/h] (가로 점선 = 비행 전체 평균) · 체계모드별 연료 소모량 [kg] (막대 위 = 비율 %)
%   평균 kg/h = 그 체계모드 구간 전체에서 적분한 소모 kg ÷ 유량 자료가 있는 시간 (fta_fuel 과 같은 정의)
p = struct('Png', '', 'Visible', 'on', 'Quiet', false, 'D', []);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
if isempty(F), error('fta:nofuel', '연료 결과가 없습니다 (연료 유량 열 필요).'); end
R = F.rows; isM = strcmp({R.kind}, 'mode'); M = R(isM); fl = R(strcmp({R.kind}, 'flight'));
kgv = [M.kg]; tot = sum(kgv(isfinite(kgv)));
if ~p.Quiet, printTable(fl, M, tot, F); end
S = ftstyle();
nm = '체계모드별 연료 소모'; if isstruct(p.D) && isfield(p.D, 'testInfo') && isfield(p.D.testInfo, 'no'), nm = [p.D.testInfo.no ' · ' nm]; end
fig = figure('Name', nm, 'NumberTitle', 'off', 'Color', 'w', 'Visible', p.Visible, 'Position', [80 80 1100 520]);
set(fig, 'DefaultAxesFontSize', S.font, 'DefaultLineLineWidth', S.lw);
if isempty(M)
  ax = axes('Parent', fig); axis(ax, 'off'); text(ax, 0.5, 0.5, '체계모드 열이 없어 모드별로 나눌 수 없습니다.', 'HorizontalAlignment', 'center');
else
  names = {M.name}; n = numel(M); C = modeColors([M.value]);
  for s = 1:2
    ax = subplot(1, 2, s); hold(ax, 'on'); ftgrid(ax);
    if s == 1, y = [M.kgh]; else, y = [M.kg]; end
    for k = 1:n, if isfinite(y(k)), patch(ax, k + [-0.3 0.3 0.3 -0.3], [0 0 y(k) y(k)], C(k, :), 'EdgeColor', 'none', 'HandleVisibility', 'off'); end, end      % 막대 (bar 는 Octave 에서 폭이 안 먹음)
    for k = 1:n
      if s == 1, lab = sprintf('%.1f', y(k)); else, lab = sprintf('%.1f (%.1f%%)', y(k), 100 * y(k) / max(tot, eps)); end
      if isfinite(y(k)), text(ax, k, y(k), lab, 'HorizontalAlignment', 'center', 'VerticalAlignment', 'bottom', 'FontSize', S.mark); end
    end
    if s == 1 && ~isempty(fl) && isfinite(fl(1).kgh)
      hl = plot(ax, [0.5 n + 0.5], fl(1).kgh * [1 1], '--', 'Color', [0.3 0.3 0.3], 'LineWidth', S.lwRef);
      set(hl, 'HandleVisibility', 'off');      % 범례 대신 제목에 (그림 아래 · 막대 위가 가리지 않게)
    end
    set(ax, 'XTick', 1:n, 'XTickLabel', names, 'XLim', [0.5 n + 0.5]);
    yl = ylim(ax); ylim(ax, [0 max(yl(2), max([y 0]) * 1.15 + eps)]);
    xlabel(ax, '체계모드');
    if s == 1, ylabel(ax, '평균 연료 소모율 [kg/h]'); tt = '체계모드별 평균 연료 소모율'; if ~isempty(fl) && isfinite(fl(1).kgh), tt = sprintf('%s\n(점선 = 비행 전체 평균 %.1f kg/h)', tt, fl(1).kgh); end; title(ax, tt);
    else, ylabel(ax, '연료 소모량 [kg]'); title(ax, sprintf('체계모드별 연료 소모량\n(체계모드 합계 %.1f kg, 막대 위 = 비율)', tot)); end
  end
end
for a = findobj(fig, 'type', 'axes', '-not', 'tag', 'legend')', P0 = get(a, 'Position'); set(a, 'Position', P0 .* [1 0.93 1 0.9]); end      % 위 도장 자리
if isstruct(p.D), ftstamp(fig, p.D, '체계모드별 연료 소모'); end
fttips(fig);
if ~isempty(p.Png), print(fig, p.Png, '-dpng', '-r150'); end
end

% ---------------------------------------------------------------------------
function printTable(fl, M, tot, F)
fprintf('\n체계모드별 연료 소모 (15 °C 밀도 %.1f kg/m³, %s)\n', F.rho15, iff(strcmp(F.rhoSrc, 'gauge'), '연료량 감소로 구한 값', '설정 값'));
fprintf(' %-16s %10s %10s %8s %10s %10s\n', '구간', '시간', '소모 kg', '비율', '평균 kg/h', '평균 L/h');
for r = fl, fprintf(' %-16s %10s %10.1f %8s %10.1f %10.1f\n', r.name, hmsTxt(r.seconds), r.kg, '-', r.kgh, r.lph); end
for r = M, fprintf(' %-16s %10s %10.1f %7.1f%% %10.1f %10.1f\n', r.name, hmsTxt(r.seconds), r.kg, 100 * r.kg / max(tot, eps), r.kgh, r.lph); end
if ~isempty(M), fprintf(' %-16s %10s %10.1f %7s%%\n', '체계모드 합계', hmsTxt(sum([M.seconds])), tot, '100'); end
fprintf(' 체계모드 줄은 기록 전체(이륙 전 · 착륙 후 지상 포함)라 합계가 비행 전체보다 클 수 있습니다.\n');
end

function s = hmsTxt(t)
if ~isfinite(t), s = '-'; return; end
t = floor(t + 0.5); s = sprintf('%02d:%02d:%02d', floor(t / 3600), floor(mod(t, 3600) / 60), mod(t, 60));
end

function C = modeColors(v)      % HTML sysColor 와 같은 차례: 0 = 회색, 나머지 = 신호 색 차례
P = [0.039 0.392 0.839; 0.537 0.267 0.671; 0.118 0.557 0.243; 0.843 0 0.082; 0.80 0.36 0; 0 0.55 0.6; 0.62 0.45 0; 0.4 0.4 0.4];
C = zeros(numel(v), 3);
for k = 1:numel(v)
  if v(k) == 0, C(k, :) = [0.557 0.557 0.576]; else, C(k, :) = P(mod(k - 1, size(P, 1)) + 1, :); end
end
end
