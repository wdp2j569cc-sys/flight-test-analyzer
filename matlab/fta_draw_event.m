function fta_draw_event(ax, D, type, k, varargin)
%FTA_DRAW_EVENT  이륙·착륙 하나를 주어진 축에 그리기 (fta_plot_event · fta_app 가 씀).
%
%   fta_draw_event([axGS axH axDV], D, 'to', 1)
%     ax(1)  대지속도 – 시간 (기준 지점부터 초)
%     ax(2)  높이 – 시간 (RALT · AGL = WGS84 − 활주로 중앙점 고도, fta_agl)
%     ax(3)  (있으면) 대지속도 – 거리: 이륙은 이륙시작부터, 착륙은 접지부터 GS 적분 거리
%   가로축 (v0.77): 이착륙 공통 시간축 fta_evtaxis — 그림 구간 · 이륙시작(착륙은 접지) 기준 · 같은 눈금 간격.
%   이름-값: 'Before', 'After' (초, 기준 지점 앞뒤) 를 주면 그 범위로 (주지 않으면 공통 시간축)
p = struct('Before', [], 'After', []);
for q = 1:2:numel(varargin), p.(varargin{q}) = varargin{q + 1}; end
G = D.grid;
for a = ax(:)', cla(a); end
if isempty(G)
  for a = ax(:)', text(0.5, 0.5, '공통 시간축 CSV 가 없어 그래프를 그릴 수 없습니다', 'Parent', a, 'HorizontalAlignment', 'center', 'Units', 'normalized'); end
  return;
end
ST = ftstyle();      % v0.76: 신호 · 지점 색, 글자 크기
if strcmpi(type, 'to')
  e = D.takeoffs(k); P = {e.rollStart, '이륙시작', ST.pt.rollStart; e.liftoff, '이륙', ST.pt.liftoff; e.complete, '이륙 완료', ST.pt.complete}; ref = e.liftoff;
  d0 = e.rollStart.i; d1 = e.complete.i; if ~isfinite(d1), d1 = e.liftoff.i; end
else
  e = D.landings(k); P = {e.gate, '기준 높이', ST.pt.gate; e.touchdown, '접지', ST.pt.touchdown; e.rollEnd, '활주 끝', ST.pt.rollEnd}; ref = e.touchdown;
  d0 = e.touchdown.i; d1 = e.rollEnd.i;
end
X = fta_evtaxis(D, lower(type), k); t0 = X.t0;
if ~isempty(p.Before) && ~isempty(p.After)          % 사용자가 범위를 정하면 그 범위 (눈금 간격 규칙은 같게)
  X.xr = [-p.Before p.After]; [X.step, X.ticks] = fttick(X.xr);
end
w = G.t - t0 >= X.xr(1) - G.dt / 2 & G.t - t0 <= X.xr(2) + G.dt / 2;
x = G.t(w) - t0;
C = ST.sig.gs;

hold(ax(1), 'on'); grid(ax(1), 'on');
plot(ax(1), x, G.v.gs(w), 'LineWidth', ST.lw, 'Color', C, 'DisplayName', '대지속도');
ylabel(ax(1), sprintf('대지속도 [%s]', G.unit.gs));
ftxaxis(ax(1), X);
marks(ax(1), P, t0);

hold(ax(2), 'on'); grid(ax(2), 'on');
A = fta_agl(D, type, k); hl = {}; hh = [];                % v0.50: 높이는 RALT 와 AGL (WGS84 − 활주로 중앙점 고도) 만
if isfield(G.v, 'radalt'), ra = fta_si(G, 'radalt'); hh(end + 1) = plot(ax(2), x, ra(w), 'LineWidth', ST.lw, 'Color', ST.sig.radalt, 'DisplayName', 'RALT'); hl{end + 1} = 'RALT'; end
if ~isempty(A.h), hh(end + 1) = plot(ax(2), x, A.h(w), '--', 'LineWidth', ST.lw, 'Color', ST.sig.agl, 'DisplayName', 'AGL'); hl{end + 1} = sprintf('AGL (중앙 %.1f m)', A.elev); end
ylabel(ax(2), '높이 [m]');
ftxaxis(ax(2), X);
marks(ax(2), P, t0);
if ~isempty(hl), legend(ax(2), hh, hl, 'Location', 'northwest', 'FontSize', ST.legend); end

if numel(ax) >= 3
  a = ax(3); hold(a, 'on'); grid(a, 'on');
  if isfinite(d0) && isfinite(d1) && d1 > d0
    gs = fta_si(G, 'gs'); s = gs(d0:d1); ok = isfinite(s);
    if sum(ok) >= 2
      s = interp1(find(ok), s(ok), (1:numel(s))', 'linear', 'extrap');   % 짧은 공백은 직선으로 (그림용)
      dist = [0; cumsum((s(1:end - 1) + s(2:end)) / 2 * G.dt)];
      plot(a, dist, s * 3.6, 'LineWidth', ST.lw, 'Color', C, 'DisplayName', '대지속도');
      for q = 1:size(P, 1)
        pt = P{q, 1};
        if ~isstruct(pt) || ~isfinite(pt.i) || pt.i < d0 || pt.i > d1, continue; end
        j = pt.i - d0 + 1;
        plot(a, dist(j), s(j) * 3.6, 'o', 'Color', 'k', 'MarkerFaceColor', P{q, 3}, 'MarkerSize', 7);
        text(dist(j), s(j) * 3.6, sprintf('  %s %.0f m', P{q, 2}, dist(j)), 'Parent', a, 'FontSize', ST.mark, 'Color', P{q, 3}, 'VerticalAlignment', 'top');
      end
    end
  end
  xlabel(a, sprintf('%s부터 거리 [m]', iff(strcmpi(type, 'to'), '이륙시작', '접지')));
  ylabel(a, '대지속도 [km/h]');
end
end

function marks(a, P, t0)
% 지점 세로 선 + 이름표 (v0.76: 지점 색 · 흰 바탕 · 가까우면 아래 줄, ftmarks)
x = []; L = {}; C = zeros(0, 3);
for q = 1:size(P, 1)
  pt = P{q, 1};
  if ~isstruct(pt) || ~isfinite(pt.t), continue; end
  x(end + 1) = pt.t - t0; L{end + 1} = P{q, 2}; C(end + 1, :) = P{q, 3}; %#ok<AGROW>
end
ftmarks(a, x, L, C, '--');      % 숨긴 선이어도 cla 가 지움 (다른 이착륙을 고르면 겹치지 않음)
end
