function fta_draw_event(ax, D, type, k, varargin)
%FTA_DRAW_EVENT  이륙·착륙 하나를 주어진 축에 그리기 (fta_plot_event · fta_app 가 씀).
%
%   fta_draw_event([axGS axH axDV], D, 'to', 1)
%     ax(1)  대지속도 – 시간 (기준 지점부터 초)
%     ax(2)  높이 – 시간 (RALT · AGL = WGS84 − 활주로 중앙점 고도, fta_agl)
%     ax(3)  (있으면) 대지속도 – 거리: 이륙은 이륙시작부터, 착륙은 접지부터 GS 적분 거리
%   이름-값: 'Before', 20, 'After', 20 (초)
p = struct('Before', 20, 'After', 20);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
G = D.grid;
for a = ax(:)', cla(a); end
if isempty(G)
  for a = ax(:)', text(0.5, 0.5, '공통 시간축 CSV 가 없어 그래프를 그릴 수 없습니다', 'Parent', a, 'HorizontalAlignment', 'center', 'Units', 'normalized'); end
  return;
end
if strcmpi(type, 'to')
  e = D.takeoffs(k); P = {e.rollStart, '이륙시작'; e.liftoff, '이륙'; e.complete, '이륙 완료'}; ref = e.liftoff;
  d0 = e.rollStart.i; d1 = e.complete.i; if ~isfinite(d1), d1 = e.liftoff.i; end
else
  e = D.landings(k); P = {e.gate, '기준 높이'; e.touchdown, '접지'; e.rollEnd, '활주 끝'}; ref = e.touchdown;
  d0 = e.touchdown.i; d1 = e.rollEnd.i;
end
t0 = G.t(ref.i);
w = G.t >= t0 - p.Before & G.t <= t0 + p.After;
x = G.t(w) - t0;
C = [0 0.447 0.741];

hold(ax(1), 'on'); grid(ax(1), 'on');
plot(ax(1), x, G.v.gs(w), 'LineWidth', 1.3, 'Color', C);
ylabel(ax(1), sprintf('대지속도 [%s]', G.unit.gs));
marks(ax(1), P, t0);
xlim(ax(1), [-p.Before p.After]);

hold(ax(2), 'on'); grid(ax(2), 'on');
A = fta_agl(D, type, k); hl = {};                % v0.50: 높이는 RALT 와 AGL (WGS84 − 활주로 중앙점 고도) 만
if isfield(G.v, 'radalt'), ra = fta_si(G, 'radalt'); plot(ax(2), x, ra(w), 'LineWidth', 1.3, 'Color', [0.1 0.45 0.91]); hl{end + 1} = 'RALT'; end
if ~isempty(A.h), plot(ax(2), x, A.h(w), '--', 'LineWidth', 1.3, 'Color', [0.85 0.37 0.01]); hl{end + 1} = sprintf('AGL (중앙 %.1f m)', A.elev); end
ylabel(ax(2), '높이 [m]');
xlabel(ax(2), sprintf('%s 기준 시간 [s]', P{2, 2}));
marks(ax(2), P, t0);
xlim(ax(2), [-p.Before p.After]);
if ~isempty(hl), c2 = get(ax(2), 'Children'); legend(c2(end:-1:end - numel(hl) + 1), hl, 'Location', 'northwest', 'FontSize', 8); end

if numel(ax) >= 3
  a = ax(3); hold(a, 'on'); grid(a, 'on');
  if isfinite(d0) && isfinite(d1) && d1 > d0
    gs = fta_si(G, 'gs'); s = gs(d0:d1); ok = isfinite(s);
    if sum(ok) >= 2
      s = interp1(find(ok), s(ok), (1:numel(s))', 'linear', 'extrap');   % 짧은 공백은 직선으로 (그림용)
      dist = [0; cumsum((s(1:end - 1) + s(2:end)) / 2 * G.dt)];
      plot(a, dist, s * 3.6, 'LineWidth', 1.3, 'Color', C);
      for q = 1:size(P, 1)
        pt = P{q, 1};
        if ~isstruct(pt) || ~isfinite(pt.i) || pt.i < d0 || pt.i > d1, continue; end
        j = pt.i - d0 + 1;
        plot(a, dist(j), s(j) * 3.6, 'ko', 'MarkerFaceColor', 'y');
        text(dist(j), s(j) * 3.6, ['  ' P{q, 2}], 'Parent', a, 'FontSize', 9);
      end
    end
  end
  xlabel(a, sprintf('%s부터 거리 [m]', iff(strcmpi(type, 'to'), '이륙시작', '접지')));
  ylabel(a, '대지속도 [km/h]');
end
end

function marks(a, P, t0)
yl = ylim(a);
for q = 1:size(P, 1)
  pt = P{q, 1};
  if ~isstruct(pt) || ~isfinite(pt.t), continue; end
  plot(a, [pt.t - t0, pt.t - t0], yl, 'k--');   % 숨긴 선으로 하면 cla 가 안 지움 (다른 이착륙을 고르면 겹침)
  text(pt.t - t0, yl(2), [' ' P{q, 2}], 'Parent', a, 'VerticalAlignment', 'top', 'FontSize', 9);
end
ylim(a, yl);
end

function v = iff(c, a, b), if c, v = a; else, v = b; end, end
