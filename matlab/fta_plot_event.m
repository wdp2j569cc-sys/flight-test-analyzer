function fig = fta_plot_event(D, type, k, varargin)
%FTA_PLOT_EVENT  이륙 또는 착륙 하나의 대지속도·높이 시간 그래프 (주요 지점 표시).
%
%   fta_plot_event(D, 'to', 1)        이륙 #1
%   fta_plot_event(D, 'ld', 1)        착륙 #1
%   fta_plot_event(D, 'ld', 1, 'Before', 30, 'After', 20, 'Png', 'ld1.png')
%
%   D = fta_read(기록, 공통시간축CSV). 가로축 = 기준 지점(이륙 / 접지)부터의 초.
p = struct('Before', 20, 'After', 20, 'Png', '', 'Visible', 'on');
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
G = D.grid;
if isempty(G), error('fta:nogrid', '공통 시간축 CSV 가 필요합니다.'); end
if strcmpi(type, 'to')
  e = D.takeoffs(k); P = {e.rollStart, '이륙시작'; e.liftoff, '이륙'; e.complete, '이륙 완료'}; ref = e.liftoff; ttl = sprintf('이륙 #%d', k);
else
  e = D.landings(k); P = {e.gate, '기준 높이'; e.touchdown, '접지'; e.rollEnd, '활주 끝'}; ref = e.touchdown; ttl = sprintf('착륙 #%d', k);
end
t0 = G.t(ref.i);
w = G.t >= t0 - p.Before & G.t <= t0 + p.After;
x = G.t(w) - t0;
fig = figure('Name', ttl, 'Color', 'w', 'Visible', p.Visible);
ax1 = subplot(2, 1, 1); hold on; grid on;
plot(x, G.v.gs(w), 'LineWidth', 1.2);
ylabel(sprintf('대지속도 [%s]', G.unit.gs)); title(sprintf('%s — %s', ttl, ifempty(D.testInfo, 'no')));
marks(P, t0);
ax2 = subplot(2, 1, 2); hold on; grid on;
if isfield(G.v, 'radalt'), hk = 'radalt'; nm = '레이더 고도'; elseif isfield(G.v, 'alt_msl'), hk = 'alt_msl'; nm = '해발 고도'; else, hk = ''; end
if ~isempty(hk), plot(x, G.v.(hk)(w), 'LineWidth', 1.2); ylabel(sprintf('%s [%s]', nm, G.unit.(hk))); end
xlabel(sprintf('%s 기준 시간 [s]', P{2, 2}));
marks(P, t0);
try, linkaxes([ax1 ax2], 'x'); catch, end %#ok<NOCOM>
if ~isempty(p.Png), print(fig, p.Png, '-dpng', '-r150'); end
end

function marks(P, t0)
yl = ylim;
for q = 1:size(P, 1)
  pt = P{q, 1};
  if ~isstruct(pt) || ~isfinite(pt.t), continue; end
  plot([pt.t - t0, pt.t - t0], yl, 'k--', 'HandleVisibility', 'off');
  text(pt.t - t0, yl(2), [' ' P{q, 2}], 'VerticalAlignment', 'top', 'FontSize', 9);
end
ylim(yl);
end

function v = ifempty(s, f)
if isstruct(s) && isfield(s, f) && ~isempty(s.(f)), v = s.(f); else, v = ''; end
end
